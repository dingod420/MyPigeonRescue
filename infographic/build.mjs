// Build the interactive PDF and per-page preview images:
//   PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/ms-playwright" node infographic/build.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const outPdf = path.join(root, 'My-Pigeon-Rescue-Overview.pdf');
const prevDir = path.join(dir, 'previews');
fs.mkdirSync(prevDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
await page.goto(pathToFileURL(path.join(dir, 'index.html')).href, { waitUntil: 'load' });
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((img) => img.complete ? Promise.resolve() : new Promise((res) => { img.onload = img.onerror = res; })));
});
await page.waitForTimeout(500);

const info = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll('.page').forEach((el) => {
    const r = el.getBoundingClientRect();
    const foot = el.querySelector('.foot');
    const fr = foot ? foot.getBoundingClientRect() : null;
    let contentBottom = 0;
    for (const ch of el.children) {
      if (ch.classList.contains('foot') || ch.classList.contains('blob') || ch.classList.contains('cover-band')) continue;
      const cr = ch.getBoundingClientRect();
      if (cr.height > 0) contentBottom = Math.max(contentBottom, cr.bottom - r.top);
    }
    out.push({
      free: fr ? Math.round(fr.top - r.top - contentBottom) : null,
      id: el.id,
      h: Math.round(r.height),
      scrollH: el.scrollHeight,
      clientH: el.clientHeight,
      overflow: el.scrollHeight - el.clientHeight,
      footBottom: fr ? Math.round(fr.bottom - r.top) : null,
      breeds: el.querySelectorAll('.breed').length,
      svgs: el.querySelectorAll('.breed svg').length,
    });
  });
  return { pages: out, emojiOk: document.fonts.check('16px "Noto Color Emoji"'), fredoka: document.fonts.check('16px Fredoka'), nunito: document.fonts.check('16px Nunito'), title: document.title };
});
console.log('fonts:', info.emojiOk, info.fredoka, info.nunito, '| page count:', info.pages.length);
for (const p of info.pages) {
  const flag = p.overflow > 1 || (p.footBottom !== null && p.footBottom > p.h - 4) ? '  <<< OVERFLOW' : '';
  console.log(`${p.id} free=${p.free ?? '-'}px${p.breeds ? ' breeds=' + p.breeds + ' svgs=' + p.svgs : ''}${flag}`);
}
console.log('errors:', errors.length ? errors.slice(0, 5) : 'none');

// per-page previews as element screenshots (scrolls each page into view)
const ids = await page.evaluate(() => Array.from(document.querySelectorAll('.page')).map((el) => el.id));
for (const id of ids) {
  const el = page.locator('#' + id);
  await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: path.join(prevDir, id + '.png'), scale: 'css' });
}

await page.emulateMedia({ media: 'print' });
await page.pdf({
  path: outPdf,
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: 0, right: 0, bottom: 0, left: 0 },
  outline: true,
  tagged: true,
});
await browser.close();

const pdf = fs.readFileSync(outPdf);
const pdfText = pdf.toString('latin1');
const pageCount = (pdfText.match(/\/Type\s*\/Page[^s]/g) || []).length;
const linkAnnots = (pdfText.match(/\/Subtype\s*\/Link/g) || []).length;
const uris = [...new Set((pdfText.match(/\/URI\s*\(([^)]+)\)/g) || []).map((s) => s.replace(/^\/URI\s*\(|\)$/g, '')))];
console.log(`PDF: ${outPdf} · ${(pdf.length / 1024 / 1024).toFixed(2)} MB · pages≈${pageCount} · link annots≈${linkAnnots}`);
console.log('external links:', uris.join(' | ').slice(0, 500));
console.log('pdf title meta:', /<title>([^<]+)<\/title>/.exec(pdfText)?.[1] ?? '(none)');
