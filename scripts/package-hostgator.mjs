#!/usr/bin/env node
/**
 * v1.39: Package the HostGator (self-hosted) web build.
 *
 * Usage: npm run package:hostgator
 *        (or: node scripts/package-hostgator.mjs [--src dist] [--out hostgator/My-Pigeon-Rescue-hostgator.zip])
 *
 * - Run `npm run build:hostgator` first: that build links the Privacy Policy button to /privacy
 *   (.env.hostgator sets VITE_PRIVACY_URL=/privacy).
 * - This script patches the copied dist/privacy.html so it names PigeonLife.org / HostGator as the
 *   host of this copy. Every swap is guarded, so a wording change stops the build instead of
 *   shipping stale text. The source page (public/privacy.html) and the Freebuff build stay unchanged.
 * - Zips the CONTENTS of the build folder plus hostgator/.htaccess, so index.html sits at the ZIP root.
 *   Extract the ZIP straight into the subdomain document root (for example /public_html/play).
 * - Refuses the default Freebuff web build, a portal or stripped build, missing web files and a bad .htaccess.
 * - Leaves out the Cloudflare Pages files (_headers, _redirects), which are not used on HostGator.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { createZip } from '../src/platform/zip.ts';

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
  console.error(`package-hostgator: ${message}`);
  process.exit(1);
}

const srcDir = arg('src', join(root, 'dist'));
const outFile = arg('out', join(root, 'hostgator', 'My-Pigeon-Rescue-hostgator.zip'));
const htaccessFile = join(root, 'hostgator', '.htaccess');

if (!existsSync(srcDir)) fail(`build folder not found: ${srcDir}. Run "npm run build:hostgator" first.`);

for (const name of ['index.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'sw.js']) {
  if (!existsSync(join(srcDir, name))) fail(`missing ${name} in ${srcDir}. Run "npm run build:hostgator" first.`);
}
if (!existsSync(htaccessFile)) fail(`missing ${htaccessFile}.`);

const htaccess = readFileSync(htaccessFile, 'utf8');
if (!/RewriteEngine\s+On/.test(htaccess) || !/RewriteRule\s+\^privacy\/\?\$\s+privacy\.html\s+\[L\]/.test(htaccess)) {
  fail('hostgator/.htaccess has no /privacy -> privacy.html rewrite rule.');
}
if (!/RewriteRule\s+\^terms\/\?\$\s+terms\.html\s+\[L\]/.test(htaccess)) {
  fail('hostgator/.htaccess has no /terms -> terms.html rewrite rule.');
}

// The Privacy Policy button must point at /privacy on the same host, not at the Freebuff address.
const mainJs = walk(join(srcDir, 'assets')).filter((f) => /\/index-.*\.js$/.test(f.replaceAll(sep, '/')));
if (mainJs.length !== 1) fail(`expected one assets/index-*.js bundle, found ${mainJs.length}. Run "npm run build:hostgator" first.`);
const js = readFileSync(mainJs[0], 'utf8');
if (!/["']\/privacy["']/.test(js)) {
  fail('the game bundle does not link /privacy. Run "npm run build:hostgator", not "npm run build".');
}

// Patch the copied privacy page for the self-hosted host (idempotent: skip if already patched).
const privacyFile = join(srcDir, 'privacy.html');
let privacy = readFileSync(privacyFile, 'utf8');
if (!privacy.includes('self-hosted web version')) {
  const swaps = [
    [
      '<p class="updated">Last updated: December 27, 2026</p>',
      '<p class="updated">Last updated: December 28, 2026</p>',
    ],
    [
      '<li>the web version at <strong>https://my-pigeon-rescue-bdy930.freebuff.site</strong>, which runs in a browser or as an installed app;</li>',
      '<li>this self-hosted web version (the play.pigeonlife.org copy of the same game; the Freebuff copy is at <strong>https://my-pigeon-rescue-bdy930.freebuff.site</strong>), which runs in a browser or as an installed app;</li>',
    ],
    [
      '<p>The web version is hosted by Freebuff. Like most web hosts, Freebuff and its network provider may process',
      "<p>This copy of the web version is hosted on PigeonLife.org's shared hosting (HostGator). The Freebuff copy is hosted by Freebuff. Like most web hosts, these hosts and their network providers may process",
    ],
  ];
  for (const [from, to] of swaps) {
    if (!privacy.includes(from)) fail(`privacy.html text not found (source changed?): ${from.slice(0, 70)}`);
    privacy = privacy.replace(from, to);
  }
  writeFileSync(privacyFile, privacy);
}
if (!privacy.includes('Last updated: December 28, 2026')) fail('privacy.html was not patched for the HostGator copy.');

const SKIP = new Set(['_headers', '_redirects']);
const entries = [
  ...walk(srcDir)
    .map((full) => ({ full, name: relative(srcDir, full).split(sep).join('/') }))
    .filter((f) => !SKIP.has(f.name))
    .map((f) => ({ name: f.name, data: new Uint8Array(readFileSync(f.full)) })),
  { name: '.htaccess', data: new TextEncoder().encode(htaccess) },
].sort((a, b) => a.name.localeCompare(b.name));

const zip = createZip(entries, {
  compress: (data) => new Uint8Array(deflateRawSync(data, { level: 9 })),
  date: new Date(),
});

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, zip);
console.log(
  `package-hostgator: wrote ${relative(root, outFile)} (${entries.length} files, ${(zip.length / 1048576).toFixed(2)} MB)`,
);
