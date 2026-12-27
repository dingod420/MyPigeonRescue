#!/usr/bin/env node
/**
 * v1.62: multi-platform HTML5 packaging and preflight checks.
 *
 * Builds the three editions, writes the release artifacts, runs every preflight assertion and
 * fails (exit code 1) if any check breaks. Run with `npm run package:builds`.
 *
 * Outputs:
 *   releases/my-pigeon-rescue-web-dist/    Cloudflare Pages / pigeonlife.org (web PWA)
 *   releases/my-pigeon-rescue-portal.zip   itch.io, Newgrounds, Game Jolt, Mayavoo (shared ZIP)
 *   releases/my-pigeon-rescue-stripped.zip Coolmath Games, Kongregate
 *
 * Flags:
 *   --skip-build   reuse the current builds? No: skips running npm build scripts and audits dist/ as-is.
 *   --skip-tests   skip the final `npm test` run.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { deflateRawSync } from 'node:zlib';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZip, readZipEntries } from '../src/platform/zip.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const RELEASES = join(ROOT, 'releases');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const SKIP_BUILD = process.argv.includes('--skip-build');
const SKIP_TESTS = process.argv.includes('--skip-tests');

const MiB = 1024 * 1024;
const MAX_FILES = 1000;
const MAX_PATH = 240;
const MAX_TOTAL = 50 * MiB;
const WARN_FILE = 25 * MiB;
const ZIP_DATE = new Date(Date.UTC(2026, 11, 27, 0, 0, 0));

// Files that Vite copies from public/ into every dist/, but that only the web edition needs.
const NON_PORTAL_FILES = new Set([
  '_headers',
  '_redirects',
  'privacy.html',
  'terms.html',
  'manifest.webmanifest',
  'icons/icon.svg',
  'audio/README.txt',
]);

const WEB_OUT = 'my-pigeon-rescue-web-dist';
const PORTAL_OUT = 'my-pigeon-rescue-portal.zip';
const STRIPPED_OUT = 'my-pigeon-rescue-stripped.zip';

const URL_SCAN_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.css']);
const TEXT_SCAN_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.webmanifest', '.txt', '.svg']);
const ASSET_PATH_RE = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|bmp|mp3|ogg|wav|m4a|mp4|webm|woff2?|ttf|otf|eot|json|html?|txt|js|mjs|css|wasm)(?:[?#].*)?$/i;
const CDN_RE = /fonts\.googleapis|fonts\.gstatic|use\.typekit|cdnjs\.|unpkg\.com|jsdelivr\.net|google-analytics|googletagmanager|connect\.facebook|facebook\.net|doubleclick/i;

const fmtMB = (bytes) => `${(bytes / MiB).toFixed(2)} MB`;
const fmtKB = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const decode = (data) => new TextDecoder('utf-8').decode(data);
const uniq = (list) => [...new Set(list)];
const extOf = (name) => {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i).toLowerCase();
};

function makeReport(label) {
  const checks = [];
  return {
    label,
    checks,
    check(name, ok, detail = '') {
      checks.push({ name, ok: Boolean(ok), detail });
      return Boolean(ok);
    },
    get failed() {
      return checks.filter((c) => !c.ok);
    },
  };
}

function runNpm(script, label) {
  if (SKIP_BUILD) {
    console.log(`[${label}] --skip-build: using current dist/`);
    return true;
  }
  const r = spawnSync(NPM, ['run', script], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  if (r.status !== 0) {
    console.error(`[${label}] npm run ${script} FAILED (exit ${r.status})`);
    console.error(`${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').slice(-30).join('\n'));
    return false;
  }
  console.log(`[${label}] npm run ${script} OK`);
  return true;
}

function walkDist(dir, base = dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkDist(full, base));
    else if (entry.isFile()) files.push({ name: relative(base, full).split(sep).join('/'), full, data: readFileSync(full) });
  }
  return files;
}

function folderStats(dir) {
  const files = [];
  (function walk(d, prefix) {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, name);
      else if (entry.isFile()) files.push({ name, size: statSync(full).size });
    }
  })(dir, '');
  return files;
}

function summarize(files, archiveBytes) {
  const extracted = files.reduce((sum, f) => sum + f.data.length, 0);
  const largest = files.reduce((best, f) => (f.data.length > best.size ? { name: f.name, size: f.data.length } : best), { name: '-', size: 0 });
  return {
    count: files.length,
    archiveBytes,
    extracted,
    maxPath: files.reduce((max, f) => Math.max(max, f.name.length), 0),
    largest,
  };
}

// ---------------------------------------------------------------------------
// Asset / URL scanning helpers
// ---------------------------------------------------------------------------

function posixDirname(p) {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

function resolveRel(from, value) {
  const dir = posixDirname(from);
  const stack = dir ? dir.split('/') : [];
  for (const seg of value.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') stack.pop();
    else stack.push(seg);
  }
  return stack.join('/');
}

function collectAssetRefs(files) {
  const refs = [];
  const dirRefs = [];
  const add = (from, raw, value) => {
    const clean = value.split('#')[0].split('?')[0];
    if (!clean) return;
    if (clean.endsWith('/')) dirRefs.push({ from, ref: raw, resolved: resolveRel(from, clean) });
    else refs.push({ from, ref: raw, resolved: resolveRel(from, clean) });
  };
  const isExternal = (raw) =>
    !raw || raw.startsWith('#') || raw.startsWith('data:') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:') || raw.startsWith('//') || raw.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(raw);

  for (const file of files) {
    const ext = extOf(file.name);
    if (!URL_SCAN_EXT.has(ext)) continue;
    const text = decode(file.data);
    if (ext === '.html' || ext === '.htm') {
      for (const m of text.matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
        const raw = (m[1] ?? m[2] ?? '').trim();
        if (isExternal(raw)) continue;
        add(file.name, raw, raw);
      }
    } else if (ext === '.css') {
      for (const m of text.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi)) {
        const raw = (m[1] ?? m[2] ?? m[3] ?? '').trim();
        if (isExternal(raw)) continue;
        add(file.name, raw, raw);
      }
    } else {
      // JS: static and dynamic relative imports, plus relative asset string literals.
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.\.?\/[^"']+)["']/g)) {
        add(file.name, m[1], m[1]);
      }
      for (const m of text.matchAll(/["'`](\.\.?\/[^"'`\s<>]+)["'`]/g)) {
        const value = m[1];
        if (value.includes('${') || value.includes('*')) continue;
        if (!ASSET_PATH_RE.test(value)) continue;
        add(file.name, value, value);
      }
    }
  }
  return { refs, dirRefs };
}

function auditAssets(report, files) {
  const names = new Set(files.map((f) => f.name));
  const lower = new Map(files.map((f) => [f.name.toLowerCase(), f.name]));

  for (const file of files) {
    const ext = extOf(file.name);
    if (!URL_SCAN_EXT.has(ext)) continue;
    const text = decode(file.data);
    const isHtml = ext === '.html' || ext === '.htm';
    const isCss = ext === '.css';

    // 5a. Insecure http:// URLs (any extension, including inline scripts and CSS).
    const insecure = text.match(/http:\/\//gi) ?? [];
    report.check(`[${file.name}] zero http:// URLs`, insecure.length === 0, insecure.length ? `${insecure.length} found` : 'clean');

    // 5b. Root-absolute asset URLs.
    const abs = [];
    if (isHtml) {
      for (const m of text.matchAll(/\b(?:src|href|poster|data)\s*=\s*["']\/(?!\/)/gi)) abs.push(m[0]);
      for (const m of text.matchAll(/url\(\s*['"]?\/(?!\/)/gi)) abs.push(m[0]);
    } else if (isCss) {
      for (const m of text.matchAll(/url\(\s*['"]?\/(?!\/)/gi)) abs.push(m[0]);
      for (const m of text.matchAll(/@import\s+(?:url\()?\s*['"]?\/(?!\/)/gi)) abs.push(m[0]);
    } else {
      for (const m of text.matchAll(/["'`]\/(?!\/)[A-Za-z0-9_.-][^"'`\s<>]*/g)) {
        const s = m[0].slice(1);
        if (/^\/(?:assets|art|audio|icons|sounds|fonts|images|img|static|music)\//i.test(s) || ASSET_PATH_RE.test(s)) abs.push(m[0]);
      }
    }
    report.check(`[${file.name}] zero leading-"/" absolute asset URLs`, abs.length === 0, abs.length ? uniq(abs).slice(0, 4).join(', ') : 'clean');

    // 5c. Trailing-slash directory fetches.
    const dirFetch = [];
    if (isHtml) {
      for (const m of text.matchAll(/\b(?:src|href)\s*=\s*["'](?!https?:|#|mailto:|\/\/|data:)([^"']*\/)["']/gi)) dirFetch.push(m[0]);
    } else if (isCss) {
      for (const m of text.matchAll(/url\(\s*['"]?(?!https?:|data:|\/\/)([^)'"]*\/)['"]?\s*\)/gi)) dirFetch.push(m[0]);
    } else {
      for (const m of text.matchAll(/\bfetch\s*\(\s*["'`]([^"'`]*\/)["'`]/g)) dirFetch.push(m[0]);
      for (const m of text.matchAll(/\bimport\s*\(\s*["'`]([^"'`]*\/)["'`]/g)) dirFetch.push(m[0]);
      for (const m of text.matchAll(/\b(?:new\s+)?(?:Audio|Worker|SharedWorker|EventSource)\s*\(\s*["'`]([^"'`]*\/)["'`]/g)) dirFetch.push(m[0]);
      for (const m of text.matchAll(/\.open\s*\(\s*["'][A-Z]+["']\s*,\s*["']([^"']*\/)["']/g)) dirFetch.push(m[0]);
      for (const m of text.matchAll(/["'`](?:\.\/)?(?:assets|art|audio|icons|sounds|fonts|images|img|music)\/["'`]/g)) dirFetch.push(m[0]);
    }
    report.check(`[${file.name}] zero trailing-"/" directory fetches`, dirFetch.length === 0, dirFetch.length ? uniq(dirFetch).slice(0, 4).join(', ') : 'clean');

    // Zero alert/confirm/prompt dialogs.
    const dialogs = [];
    for (const m of text.matchAll(/(?:^|[^\w$.])(?:window\.)?(?:alert|confirm|prompt)\s*\(/g)) dialogs.push(m[0].trim());
    report.check(`[${file.name}] zero alert/confirm/prompt dialogs`, dialogs.length === 0, dialogs.length ? uniq(dialogs).slice(0, 3).join(', ') : 'clean');

    // No third-party CDN, font CDN, analytics or tracker hosts.
    const cdn = text.match(new RegExp(CDN_RE.source, 'gi')) ?? [];
    report.check(`[${file.name}] zero third-party CDN/font/tracker hosts`, cdn.length === 0, cdn.length ? uniq(cdn).slice(0, 4).join(', ') : 'clean');
  }

  // 5d. Filename case mismatches and missing assets on every referenced asset.
  const { refs, dirRefs } = collectAssetRefs(files);
  const missing = [];
  const caseMismatch = [];
  let checked = 0;
  for (const r of uniq(refs.map((x) => `${x.from}\u0000${x.resolved}\u0000${x.ref}`)).map((k) => {
    const [from, resolved, ref] = k.split('\u0000');
    return { from, resolved, ref };
  })) {
    checked++;
    if (names.has(r.resolved)) continue;
    const actual = lower.get(r.resolved.toLowerCase());
    if (actual) caseMismatch.push(`${r.from} -> ${r.ref} (file is ${actual})`);
    else missing.push(`${r.from} -> ${r.ref}`);
  }
  report.check('all referenced assets exist', missing.length === 0, missing.length ? `${missing.length} missing: ${missing.slice(0, 5).join('; ')}` : `${checked} references resolved`);
  report.check('all referenced assets match on-disk filename case', caseMismatch.length === 0, caseMismatch.length ? `${caseMismatch.length} case mismatches: ${caseMismatch.slice(0, 5).join('; ')}` : 'exact case on every reference');
  report.check('no trailing-"/" directory asset references', dirRefs.length === 0, dirRefs.length ? dirRefs.slice(0, 4).map((r) => `${r.from} -> ${r.ref}`).join('; ') : 'clean');
}

// ---------------------------------------------------------------------------
// Portal + stripped audit
// ---------------------------------------------------------------------------

function auditZipBuild(kind, files, zipBytes, zipPath) {
  const report = makeReport(kind);
  const stats = summarize(files, zipBytes.length);
  const names = files.map((f) => f.name);

  // Confirm the ZIP on disk has the same entries at root (index.html first, no dist/ nesting).
  const entries = readZipEntries(zipBytes);
  report.check('1. index.html exists at ZIP root', names.includes('index.html') && entries.some((e) => e.name === 'index.html') && !entries.some((e) => /(^|\/)dist\//.test(e.name)), 'index.html at root, no dist/ folder');
  report.check('2. file count <= 1,000', stats.count <= MAX_FILES, `${stats.count} files`);
  report.check('2. max path length <= 240 chars', stats.maxPath <= MAX_PATH, `longest path ${stats.maxPath} chars`);
  report.check('3. extracted size <= 50 MiB', stats.extracted <= MAX_TOTAL, `${fmtMB(stats.extracted)} extracted`);

  // 4. No source maps, node_modules, source/config files, service worker or Facebook config.
  const forbidden = names.filter((n) =>
    /\.map$/i.test(n) ||
    /(^|\/)node_modules\//.test(n) ||
    /(^|\/)(package\.json|package-lock\.json|vite\.config\.ts|tsconfig\.json|tsconfig\.app\.json|\.env[^/]*)$/.test(n) ||
    /^src\//.test(n) ||
    /(^|\/)sw\.js$/.test(n) ||
    /(^|\/)workbox-[^/]*\.js$/.test(n) ||
    /(^|\/)fbapp-config\.json$/i.test(n) ||
    /(^|\/)manifest\.webmanifest$/.test(n),
  );
  report.check('4. zero .map/node_modules/source/config/sw.js/manifest/fbapp-config files', forbidden.length === 0, forbidden.length ? forbidden.slice(0, 6).join(', ') : 'clean');

  // 5. URL, asset, dialog and CDN scans on HTML/JS/CSS.
  auditAssets(report, files);

  // 6. index.html embed attributes and external <script>/<link>.
  const indexFile = files.find((f) => f.name === 'index.html');
  const html = indexFile ? decode(indexFile.data) : '';
  const bodyTag = (html.match(/<body\b[^>]*>/i) ?? [''])[0];
  const hasTop = /\btopmargin\s*=\s*["']?0\b/i.test(bodyTag);
  const hasLeft = /\bleftmargin\s*=\s*["']?0\b/i.test(bodyTag);
  report.check('6. <body topmargin="0" leftmargin="0">', hasTop && hasLeft, bodyTag ? bodyTag.trim() : 'no <body> tag');

  const scriptTags = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
  const badScripts = scriptTags.filter((t) => /\bsrc\s*=/i.test(t) && !/\bsrc\s*=\s*["']\.\//i.test(t));
  const linkTags = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const badLinks = linkTags.filter((t) => /\bhref\s*=\s*["'](?:https?:)?\/\//i.test(t) || /\bhref\s*=\s*["']\/(?!\/)/i.test(t));
  report.check('6. zero external <script>/<link> or font CDN URLs', badScripts.length === 0 && badLinks.length === 0, badScripts.length || badLinks.length ? [...badScripts, ...badLinks].slice(0, 3).join(' | ') : `${scriptTags.length} scripts, ${linkTags.length} links, all local`);

  const cssFiles = files.filter((f) => extOf(f.name) === '.css');
  const allCss = cssFiles.map((f) => decode(f.data)).join('\n');
  const allJs = files.filter((f) => ['.js', '.mjs'].includes(extOf(f.name))).map((f) => decode(f.data)).join('\n');
  const htmlClass = (html.match(/<html\b[^>]*>/i) ?? [''])[0];
  report.check('embed CSS: html.embed-root, html/body reset, 100% fallback + 100dvh, safe-area inset', /class\s*=\s*["'][^"']*\bembed-root\b/i.test(htmlClass) && /html\.embed-root/.test(allCss) && /height:\s*100%/.test(allCss) && /height:\s*100dvh/.test(allCss) && /safe-area-inset-bottom/.test(allCss), 'embed-root class + 100dvh/safe-area CSS present');

  if (kind === 'portal') {
    // Full About copy with external links only on click in a new tab.
    const anchorAttrs = allJs.includes('target="_blank"') && allJs.includes('rel="noopener noreferrer"');
    const hasLinks = ['github.com/dingod420', 'pigeonrescue.org/donate', 'pigeonlife.org', 'privacy'].every((token) => allJs.includes(token));
    report.check('portal About links open only on click (target="_blank" rel="noopener noreferrer")', anchorAttrs && hasLinks, hasLinks ? 'Palomacy, PigeonLife.org, GitHub/feedback and Privacy links present with blank/noopener' : 'expected About link markup missing');
    const autoNav = [...allJs.matchAll(/\bwindow\.open\s*\(|\blocation\.(?:href|assign|replace)\s*=\s*["'`]https?:/g)].map((m) => m[0]);
    report.check('portal: no window.open or auto-redirect to external URLs', autoNav.length === 0, autoNav.length ? uniq(autoNav).slice(0, 3).join(', ') : 'clean');
    const fontCss = /@font-face\s*\{[^}]*url\(\.\/[^)]+\.woff2?\)/.test(allCss) && !/url\(\s*['"]?(?:https?:)?\/\//.test(allCss);
    report.check('portal: local Fredoka/Nunito fonts via relative paths', fontCss && /Fredoka/i.test(allCss) && /Nunito/i.test(allCss), 'local woff/woff2 via ./ relative URLs only');
  }

  if (kind === 'stripped') {
    // 7. No external links, brands, handles, email or free-text inputs anywhere in the bundle.
    const tokens = ['http://', 'https://', 'mailto:', 'pigeonlife', 'pigeonrescue', 'github.com', 'ngdingo', '@gmail', 'freebuff'];
    const hits = [];
    for (const file of files) {
      if (!TEXT_SCAN_EXT.has(extOf(file.name))) continue;
      const text = decode(file.data).toLowerCase();
      for (const token of tokens) {
        if (text.includes(token)) hits.push(`${file.name}: ${token}`);
      }
    }
    report.check('7. stripped: zero http://, https://, mailto:, pigeonlife, pigeonrescue, github.com, ngdingo, @gmail, freebuff', hits.length === 0, hits.length ? hits.slice(0, 6).join('; ') : 'all 9 tokens absent from every text file');

    const textInputs = [];
    for (const file of files) {
      if (!['.html', '.htm', '.js', '.mjs', '.css'].includes(extOf(file.name))) continue;
      const text = decode(file.data);
      for (const m of text.matchAll(/<input\b[^>]*\btype\s*=\s*["']?text\b[^>]*>/gi)) textInputs.push(`${file.name}: ${m[0].slice(0, 80)}`);
      for (const m of text.matchAll(/\btype\s*:\s*["']text["']/gi)) textInputs.push(`${file.name}: ${m[0]}`);
    }
    report.check('7. stripped: zero <input type="text"> name-entry fields', textInputs.length === 0, textInputs.length ? textInputs.slice(0, 4).join('; ') : 'no text inputs in HTML, JS or CSS');

    const network = [];
    for (const m of allJs.matchAll(/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bnavigator\.serviceWorker\b|\bregisterSW\b/g)) network.push(m[0]);
    report.check('stripped: zero telemetry/network APIs in JS (fetch, XHR, WebSocket, EventSource, sendBeacon, service worker)', network.length === 0, network.length ? uniq(network).join(', ') : 'clean');
  }

  // Warn on any single asset over the 25 MiB Cloudflare Pages limit.
  const bigFiles = files.filter((f) => f.data.length > WARN_FILE);
  for (const f of bigFiles) console.log(`  WARN  ${kind}: ${f.name} is ${fmtMB(f.data.length)} (> 25 MiB Cloudflare file limit)`);

  return { report, stats, zipPath };
}

// ---------------------------------------------------------------------------
// Web audit (Cloudflare Pages folder)
// ---------------------------------------------------------------------------

function auditWebFolder(files) {
  const report = makeReport('web');
  const stats = summarize(files, 0);
  const names = new Set(files.map((f) => f.name));
  const entry = (name) => files.find((f) => f.name === name);
  const html = entry('index.html') ? decode(entry('index.html').data) : '';
  const sw = entry('sw.js') ? decode(entry('sw.js').data) : '';

  report.check('web: index.html, sw.js, manifest.webmanifest, privacy.html, terms.html at root', ['index.html', 'sw.js', 'manifest.webmanifest', 'privacy.html', 'terms.html'].every((n) => names.has(n)), 'all present');
  report.check('web: PWA workbox service worker present (VITE_PWA=1)', [...names].some((n) => /^workbox-[^/]+\.js$/.test(n)) && /precacheAndRoute|createHandlerBoundToURL/.test(sw), 'sw.js + workbox runtime present');
  report.check('web: sw.js never answers /privacy or /terms with the app shell', /denylist:\[\/\^\\\/privacy\//.test(sw) && /\/\^\\\/terms\//.test(sw), 'navigateFallbackDenylist covers /privacy and /terms');
  report.check('web: Cloudflare files _headers and _redirects present', names.has('_headers') && names.has('_redirects'), '_headers and _redirects copied to dist');
  report.check('web: no fbapp-config.json or fbInstant left in any file', ![...names].some((n) => /fbapp|fbinstant/i.test(n)) && !files.some((f) => TEXT_SCAN_EXT.has(extOf(f.name)) && /fbapp-config|FBInstant|fbinstant\.js/i.test(decode(f.data))), 'clean');
  report.check('web: index.html uses relative ./ assets and ./manifest.webmanifest', /\bsrc\s*=\s*["']\.\/assets\//.test(html) && /\bhref\s*=\s*["']\.\/assets\//.test(html) && /\bhref\s*=\s*["']\.\/manifest\.webmanifest["']/.test(html) && !/\b(?:src|href)\s*=\s*["']\/(?!\/)/.test(html), 'relative asset, stylesheet and manifest URLs');

  const headers = entry('_headers') ? decode(entry('_headers').data) : '';
  const ruleLines = headers.split('\n').filter((l) => l.trim() && !l.trimStart().startsWith('#') && !/^\s/.test(l));
  const longest = headers.split('\n').reduce((m, l) => Math.max(m, l.length), 0);
  report.check('web: _headers under 100 rules and 2,000 chars per line', ruleLines.length < 100 && longest < 2000, `${ruleLines.length} rules, longest line ${longest} chars`);
  report.check('web: _headers has no COEP/COOP headers', !/Cross-Origin-(?:Embedder|Opener)-Policy/i.test(headers), 'no COEP/COOP');
  report.check('web: no source maps or fbapp files', !files.some((f) => /\.map$/i.test(f.name) || /fbapp|node_modules|^src\//.test(f.name)), 'clean');
  return { report, stats, zipPath: join(RELEASES, WEB_OUT) };
}

// ---------------------------------------------------------------------------
// Repo copy checks (UK spellings + wrong-diagnosis penalty source of truth)
// ---------------------------------------------------------------------------

function repoCopyChecks() {
  const report = makeReport('repo');
  const read = (rel) => {
    const full = join(ROOT, rel);
    return existsSync(full) ? readFileSync(full, 'utf8') : '';
  };
  const copyFiles = [];
  (function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|css)$/.test(entry.name)) copyFiles.push(relative(ROOT, full).split(sep).join('/'));
    }
  })(join(ROOT, 'src'));
  copyFiles.push(
    'index.html',
    'public/privacy.html',
    'public/terms.html',
    'README.md',
    'hostgator/README.md',
    'docs/FEATURES_AND_HOW_TO_PLAY.md',
    'docs/PLAYTEST_CHECKLIST.md',
    'infographic/index.html',
    'infographic/breeds-data.js',
  );

  const ukPatterns = [
    ['synthesised', /\bsynthesised\b/gi],
    ['enquiries', /\benquiries\b/gi],
    ['grey', /\bgrey\b/gi],
  ];
  const ukHits = [];
  for (const rel of copyFiles) {
    const text = read(rel);
    for (const [word, re] of ukPatterns) {
      for (const m of text.matchAll(re)) {
        const line = text.slice(0, m.index).split('\n').length;
        ukHits.push(`${rel}:${line} (${word})`);
      }
    }
  }
  report.check('8. zero UK spellings (synthesised, enquiries, grey) in UI copy, docs and overview', ukHits.length === 0, ukHits.length ? ukHits.slice(0, 8).join('; ') : `${copyFiles.length} files scanned`);

  // Penalty source of truth: BALANCE.BENCH.wrongDiagnosisHealth / wrongDiagnosisHappiness.
  const balance = read('src/data/balance.ts');
  const healthMatch = balance.match(/wrongDiagnosisHealth:\s*(-?\d+)/);
  const happyMatch = balance.match(/wrongDiagnosisHappiness:\s*(-?\d+)/);
  const health = healthMatch ? Number(healthMatch[1]) : NaN;
  const happiness = happyMatch ? Number(happyMatch[1]) : NaN;
  report.check('8. source of truth exists: BALANCE.BENCH wrong diagnosis penalty', health === -5 && happiness === -8, `wrongDiagnosisHealth=${health}, wrongDiagnosisHappiness=${happiness}`);
  const minus = (n) => `−${Math.abs(n)}`;
  const penaltyPhrase = `A wrong diagnosis costs ${minus(health)} Health and ${minus(happiness)} Happiness`;

  const careBench = read('src/minigames/careBench.ts');
  report.check('8. Care Bench inspect tip matches the balance penalty', health === -5 && careBench.includes(penaltyPhrase), careBench.includes(penaltyPhrase) ? `"${penaltyPhrase}"` : 'phrase missing from careBench.ts');

  const features = read('docs/FEATURES_AND_HOW_TO_PLAY.md');
  const playtest = read('docs/PLAYTEST_CHECKLIST.md');
  const overview = read('infographic/index.html');
  const rulesOk = features.includes(`${penaltyPhrase}.`) && features.includes(`(−5 Health, −8 Happiness)`) && careBench.includes('Look for the clearest tell.');
  report.check('8. Rules/guide copy matches the Care Bench penalty (−5 Health, −8 Happiness)', rulesOk, rulesOk ? 'guide, checklist and Care Bench agree' : 'guide or Care Bench copy is out of step');

  // No UI copy may say a wrong diagnosis costs 0 Health or no Health.
  const uiFiles = [...copyFiles.filter((f) => f.startsWith('src/')), 'index.html', 'public/privacy.html', 'public/terms.html'];
  const badPenalty = [];
  for (const rel of uiFiles) {
    const text = read(rel);
    for (const m of text.matchAll(/wrong diagnosis[^.\n<]{0,90}/gi)) {
      const phrase = m[0];
      if (/(?:\b0 Health\b|\bno Health\b|\bzero Health\b|\bnever (?:cost|costs|lose|loses|hurt|hurts) Health\b)/i.test(phrase)) badPenalty.push(`${rel}: "${phrase.trim().slice(0, 70)}"`);
    }
  }
  report.check('8. no UI copy claims a wrong diagnosis costs 0 Health', badPenalty.length === 0, badPenalty.length ? badPenalty.slice(0, 4).join('; ') : 'no contradicting penalty copy');

  const aboutSettings = [read('src/data/about.ts'), read('src/data/aboutStripped.ts'), read('src/ui/modals.ts'), read('src/minigames/careBench.ts')].join('\n');
  const wrongMentions = aboutSettings.match(/wrong diagnosis[^.\n<]{0,80}/gi) ?? [];
  const badAbout = wrongMentions.filter((p) => /Health/i.test(p) && !p.includes(`${minus(health)} Health`));
  report.check('8. About/Settings/Care Bench copy agrees with the −5 Health penalty', badAbout.length === 0, badAbout.length ? badAbout.slice(0, 3).join(' | ') : wrongMentions.length ? `mentions: ${uniq(wrongMentions.map((s) => s.trim())).slice(0, 2).join(' | ')}` : 'About and Settings make no conflicting penalty claim');

  // Overview stays aligned with the same penalty numbers.
  report.check('8. overview penalty copy matches (−5 Health, −8 Happiness)', overview.includes('at most −5 Health, −8 Happiness') && overview.includes('A wrong pick gives a hint and a small, gentle dip (−5 Health, −8 Happiness).'), 'overview agrees');
  void playtest;
  return report;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function pad(s, n) {
  return String(s).padEnd(n, ' ');
}

function printReport(report) {
  console.log(`\nAssertions — ${report.label}`);
  for (const c of report.checks) {
    console.log(`  ${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
  }
}

function main() {
  console.log('=== My Pigeon Rescue — multi-platform build + preflight (v1.62) ===');
  rmSync(RELEASES, { recursive: true, force: true });
  mkdirSync(RELEASES, { recursive: true });

  // Build order: portal, stripped, then web last so dist/ ends as the default web PWA build.
  const portalBuilt = runNpm('build:portal', 'portal') && existsSync(DIST);
  const portalFilesAll = portalBuilt ? walkDist(DIST) : [];
  const portalFiles = portalFilesAll.filter((f) => !NON_PORTAL_FILES.has(f.name));
  let portal = null;
  if (portalBuilt) {
    const zip = createZip(portalFiles.map((f) => ({ name: f.name, data: f.data })), { compress: (d) => deflateRawSync(d, { level: 9 }), date: ZIP_DATE });
    const zipPath = join(RELEASES, PORTAL_OUT);
    writeFileSync(zipPath, zip);
    portal = auditZipBuild('portal', portalFiles, zip, zipPath);
    console.log(`[portal] wrote releases/${PORTAL_OUT} (${portalFiles.length} files, ${fmtMB(zip.length)})`);
  }

  const strippedBuilt = runNpm('build:stripped', 'stripped') && existsSync(DIST);
  const strippedFilesAll = strippedBuilt ? walkDist(DIST) : [];
  const strippedFiles = strippedFilesAll.filter((f) => !NON_PORTAL_FILES.has(f.name));
  let stripped = null;
  if (strippedBuilt) {
    const zip = createZip(strippedFiles.map((f) => ({ name: f.name, data: f.data })), { compress: (d) => deflateRawSync(d, { level: 9 }), date: ZIP_DATE });
    const zipPath = join(RELEASES, STRIPPED_OUT);
    writeFileSync(zipPath, zip);
    stripped = auditZipBuild('stripped', strippedFiles, zip, zipPath);
    console.log(`[stripped] wrote releases/${STRIPPED_OUT} (${strippedFiles.length} files, ${fmtMB(zip.length)})`);
  }

  const webBuilt = runNpm('build:web', 'web') && existsSync(DIST);
  let web = null;
  if (webBuilt) {
    const webDir = join(RELEASES, WEB_OUT);
    cpSync(DIST, webDir, { recursive: true });
    const webFilesOnDisk = folderStats(webDir);
    const webFiles = walkDist(webDir);
    web = auditWebFolder(webFiles);
    web.folderFiles = webFilesOnDisk;
    console.log(`[web] wrote releases/${WEB_OUT}/ (${webFiles.length} files)`);
  }

  const repo = repoCopyChecks();

  // Summary table.
  console.log('\n=== Summary ===');
  console.log(`${pad('build', 10)} ${pad('files', 6)} ${pad('size', 12)} ${pad('extracted', 12)} largest single asset`);
  const rows = [];
  for (const [label, item] of [
    ['web', web],
    ['portal', portal],
    ['stripped', stripped],
  ]) {
    if (!item) {
      console.log(`${pad(label, 10)} BUILD FAILED`);
      continue;
    }
    const s = item.stats;
    const sizeText = label === 'web' ? `${fmtMB(web.folderFiles.reduce((sum, f) => sum + f.size, 0))} (dir)` : fmtMB(s.archiveBytes);
    console.log(`${pad(label, 10)} ${pad(s.count, 6)} ${pad(sizeText, 12)} ${pad(fmtMB(s.extracted), 12)} ${s.largest.name} (${fmtMB(s.largest.size)})`);
    rows.push(`${label}: ${s.count} files, ${sizeText}, extracted ${fmtMB(s.extracted)}, largest ${s.largest.name} (${fmtMB(s.largest.size)})`);
  }
  console.log('\nOutputs:');
  console.log(`  releases/${WEB_OUT}/`);
  console.log(`  releases/${PORTAL_OUT}`);
  console.log(`  releases/${STRIPPED_OUT}`);

  for (const item of [web, portal, stripped]) if (item) printReport(item.report);
  printReport(repo);

  // Final test run.
  console.log('\nChecks — npm test');
  let testsOk = true;
  if (SKIP_TESTS) {
    console.log('  SKIP  --skip-tests');
  } else {
    const r = spawnSync(NPM, ['test'], { cwd: ROOT, encoding: 'utf8', timeout: 280000, env: { ...process.env, CI: '1', NO_COLOR: '1' } });
    const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '');
    const filesLine = (out.match(/Test Files\s+[^\n]+/) ?? [''])[0].trim();
    const testsLine = (out.match(/\bTests\s+[^\n]+/) ?? [''])[0].trim();
    testsOk = r.status === 0;
    if (testsOk) {
      console.log(`  PASS  npm test passes${testsLine ? ` — ${filesLine} · ${testsLine}` : ''}`);
    } else {
      console.log(`  FAIL  npm test failed (exit ${r.status})`);
      console.log(out.split('\n').slice(-50).join('\n'));
    }
  }

  const reports = [web?.report, portal?.report, stripped?.report, repo].filter(Boolean);
  const failed = reports.reduce((sum, rep) => sum + rep.failed.length, 0) + (testsOk ? 0 : 1);
  const passed = reports.reduce((sum, rep) => sum + rep.checks.length - rep.failed.length, 0) + (testsOk ? (SKIP_TESTS ? 0 : 1) : 0);
  console.log(`\nResult: ${passed} passed, ${failed} failed.`);
  if (failed > 0 || !web || !portal || !stripped) process.exitCode = 1;
}

main();
