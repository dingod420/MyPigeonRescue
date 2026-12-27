import { describe, expect, it } from 'vitest';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

const GAME_URL = 'https://my-pigeon-rescue-bdy930.freebuff.site';
const ONE_MB = 1_000_000;

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

async function pngInfo(...parts: string[]): Promise<{ width: number; height: number; bytes: number }> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  const file = path.join(nodeProc.cwd(), ...parts);
  const buf = fs.readFileSync(file);
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: fs.statSync(file).size };
}

describe('v1.61 Facebook submission prep: Terms page and store assets', () => {
  it('adds a standalone Terms of Service page with no scripts, no outside assets and the live links', async () => {
    const html = await readProjectFile('public', 'terms.html');
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<title>Terms of Service — My Pigeon Rescue · By PigeonLife.org</title>');
    expect(html).toContain('lang="en"');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('Last updated: December 27, 2026');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/<(iframe|img|video|audio|object|embed|link)\b/i);
    expect(html).not.toMatch(/@import|url\(\s*['"]?https?:/i);
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toContain('/');
    expect(hrefs).toContain('/privacy');
    expect(hrefs).toContain('https://github.com/dingod420/MyPigeonRescue/issues');
    for (const href of hrefs) expect(href).toMatch(/^(https:\/\/|\/)/);
    expect(html).not.toMatch(/google-analytics|googletagmanager|facebook pixel|fbq\(/i);
  });

  it('states the game, save, free-play, ownership, warranty and contact facts plainly', async () => {
    const html = await readProjectFile('public', 'terms.html');
    for (const text of [
      'My Pigeon Rescue is an independent game by PigeonLife.org',
      GAME_URL,
      'Facebook Instant Games',
      'not a substitute for real care',
      'licensed avian veterinarian or wildlife rehabilitator',
      'Settings → Reset all progress',
      'The game is free. It has no ads, no real-money purchases, no subscriptions and no paid items.',
      'Palomacy',
      'The game does not collect or handle funds',
      'MIT License',
      'The web version is hosted by Freebuff.',
      'provided “as is” and “as available”',
      'github.com/dingod420/MyPigeonRescue/issues',
      'Changes to the game and these terms',
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(/cloud save is live|login is available|we sell your|guaranteed/i);
  });

  it('links the two legal pages to each other', async () => {
    const privacy = await readProjectFile('public', 'privacy.html');
    const terms = await readProjectFile('public', 'terms.html');
    expect(privacy).toContain('<a href="/terms">Terms of Service</a>');
    expect(terms).toContain('<a href="/privacy">Privacy Policy</a>');
  });

  it('ships the four Instant Games images at Meta sizes, under 1 MB each', async () => {
    const icon = await pngInfo('store-assets', 'icon-800.png');
    expect([icon.width, icon.height]).toEqual([800, 800]);
    const icon1024 = await pngInfo('store-assets', 'icon-1024.png');
    expect([icon1024.width, icon1024.height]).toEqual([1024, 1024]);
    const landscape = await pngInfo('store-assets', 'cover-landscape-1200x630.png');
    expect([landscape.width, landscape.height]).toEqual([1200, 630]);
    const square = await pngInfo('store-assets', 'cover-square-1080x1080.png');
    expect([square.width, square.height]).toEqual([1080, 1080]);
    const banner = await pngInfo('store-assets', 'banner-1200x400.png');
    expect([banner.width, banner.height]).toEqual([1200, 400]);
    for (const image of [icon, landscape, square, banner]) expect(image.bytes).toBeLessThan(ONE_MB);
  });

  it('keeps the legal pages out of the Facebook bundle and updates the listing docs to v1.61', async () => {
    const zipFb = await readProjectFile('scripts', 'zip-fb.mjs');
    expect(zipFb).toContain("new Set(['privacy.html', 'terms.html', 'manifest.webmanifest'])");
    const vite = await readProjectFile('vite.config.ts');
    expect(vite).toContain('navigateFallbackDenylist: [/^\\/privacy/, /^\\/terms/]');
    const pkg = await readProjectFile('scripts', 'package-hostgator.mjs');
    expect(pkg).toContain("'terms.html'");
    expect(pkg).toContain('^terms\\/\\?\\$\\s+terms\\.html');

    const listing = await readProjectFile('docs', 'FACEBOOK_APP_LISTING.md');
    expect(listing).toContain(`${GAME_URL}/terms`);
    expect(listing).toContain('store-assets/icon-800.png');
    expect(listing).toContain('store-assets/cover-landscape-1200x630.png');
    expect(listing).toContain('store-assets/cover-square-1080x1080.png');
    expect(listing).toContain('store-assets/banner-1200x400.png');
    expect(listing).toMatch(/- \[x\] \*\*Terms of Service page/);
    expect(listing).toMatch(/- \[ \] \*\*Phone screenshots/);
    expect(listing).toMatch(/- \[ \] \*\*Gameplay video/);

    const overview = await readProjectFile('infographic', 'index.html');
    expect(overview).toContain('(v1.61, December 2026)');
    expect(overview).toContain('(634 tests, all passing)');
    const readme = await readProjectFile('README.md');
    expect(readme).toContain('build v1.61');
    expect(readme).toContain(`${GAME_URL}/terms`);
  });
});
