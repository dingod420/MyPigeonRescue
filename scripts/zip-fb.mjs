#!/usr/bin/env node
/**
 * v1.36: Package the Facebook Instant Games build.
 *
 * Usage: node scripts/zip-fb.mjs [--src dist] [--out fb-bundle/my-pigeon-rescue-instant-games.zip]
 *
 * - Zips the CONTENTS of the build folder, so index.html and fbapp-config.json sit at the ZIP root.
 * - Refuses the web PWA build (sw.js), a missing fbapp-config.json and a missing SDK script.
 * - Uses Node's zlib for compression; the ZIP layout itself comes from src/platform/fbBundle.ts.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import {
  FB_CONFIG_FILE,
  FB_ENTRY_FILE,
  createZip,
  readZipEntries,
  validateFbBundle,
} from '../src/platform/fbBundle.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return resolve(process.cwd(), process.argv[index + 1]);
  return fallback;
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) out.push(...walk(full));
    else if (info.isFile()) out.push(full);
  }
  return out;
}

function fail(message) {
  console.error(`zip-fb: ${message}`);
  process.exit(1);
}

const srcDir = arg('src', join(root, 'dist'));
const outFile = arg('out', join(root, 'fb-bundle', 'my-pigeon-rescue-instant-games.zip'));

if (!existsSync(srcDir)) fail(`build folder not found: ${srcDir}. Run "npm run build:fb" first.`);

// v1.37: keep web-only files out of the Facebook ZIP. privacy.html and terms.html are the public web
// legal pages (the Facebook build shows the policy address as plain text in About and has no outside links),
// and manifest.webmanifest belongs to the web PWA (the Facebook build has no manifest link).
const WEB_ONLY_FILES = new Set(['privacy.html', 'terms.html', 'manifest.webmanifest']);
const files = walk(srcDir)
  .map((full) => ({
    full,
    name: relative(srcDir, full).split(sep).join('/'),
  }))
  .filter((file) => !WEB_ONLY_FILES.has(file.name));
const indexFile = files.find((file) => file.name === FB_ENTRY_FILE);
const configFile = files.find((file) => file.name === FB_CONFIG_FILE);
const indexHtml = indexFile ? readFileSync(indexFile.full, 'utf8') : '';
const configJson = configFile ? readFileSync(configFile.full, 'utf8') : null;

const errors = validateFbBundle(
  files.map((file) => file.name),
  indexHtml,
  configJson,
);
if (errors.length > 0) {
  for (const error of errors) console.error(`zip-fb: ${error}`);
  process.exit(1);
}

const entries = files.map((file) => ({
  name: file.name,
  data: new Uint8Array(readFileSync(file.full)),
}));
const zip = createZip(entries, {
  compress: (data) => new Uint8Array(deflateRawSync(data, { level: 9 })),
});

const listed = readZipEntries(zip).map((entry) => entry.name);
if (!listed.includes(FB_ENTRY_FILE) || !listed.includes(FB_CONFIG_FILE)) {
  fail('zip check failed: index.html or fbapp-config.json is not at the ZIP root.');
}

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, zip);

const rawBytes = entries.reduce((sum, entry) => sum + entry.data.length, 0);
console.log(`zip-fb: bundled ${entries.length} files (${(rawBytes / 1024).toFixed(0)} KB raw, ${(zip.length / 1024).toFixed(0)} KB zipped)`);
console.log('zip-fb: root has index.html and fbapp-config.json; SDK 8.0 script present; no sw.js');
console.log(`zip-fb: wrote ${outFile}`);
