import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/data/breeds.ts', import.meta.url), 'utf8');
const start = src.indexOf('export const MORPHS');
const end = src.indexOf('/** v1.4: super-rare wild morphs');
const body = src.slice(start, end);
const re = /\n  ([a-z_]+): \{\n([\s\S]*?)\n  \},/g;
let m; const list = [];
const str = (b, k) => { const r = b.match(new RegExp(k + ": '((?:[^'\\\\]|\\\\.)*)'")); return r ? r[1].replace(/\\'/g, "'") : ''; };
while ((m = re.exec(body))) {
  const b = m[2];
  const w = b.match(/weight: \[(\d+), (\d+)\]/);
  const base = b.match(/base: '(#[0-9a-fA-F]{6})'/);
  const wing = b.match(/wing: '(#[0-9a-fA-F]{6})'/);
  const bar = b.match(/bar: '(#[0-9a-fA-F]{6})'/);
  const neck = b.match(/neck: '(#[0-9a-fA-F]{6})'/);
  const accent = b.match(/accent: '(#[0-9a-fA-F]{6})'/);
  const fancy = /fancy: true/.test(b);
  const addon = (b.match(/breedAddon: '([a-z]+)'/) || [])[1] || '';
  const feature = (b.match(/feature: '([a-z_]+)'/) || [])[1] || '';
  const origin = (b.match(/originClass: '([a-z]+)'/) || [])[1] || '';
  const rarity = (b.match(/rarity: '([a-z]+)'/) || [])[1] || 'common';
  list.push({ id: m[1], name: str(b, 'name'), blurb: str(b, 'blurb'), fancy, addon, feature, origin, rarity, base: base[1], wing: wing[1], bar: bar[1], neck: neck[1], accent: accent[1], weight: [Number(w[1]), Number(w[2])] });
}
// PDF-only copy edits (the game keeps its own wording).
const PDF_COPY = { spread_black: { blurb: 'Sleek charcoal coat with vivid emerald-violet neck shimmer. Rare wild city morph.' } };
for (const b of list) if (PDF_COPY[b.id]) Object.assign(b, PDF_COPY[b.id]);
fs.writeFileSync(new URL('breeds-data.js', import.meta.url), 'window.BREEDS = ' + JSON.stringify(list, null, 1) + ';\n');
console.log('breeds:', list.length, list.map(b => b.id).join(','));
