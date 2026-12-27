import { describe, expect, it } from 'vitest';
import { PRIVACY_POLICY_URL, aboutSectionHtml } from '../src/data/about';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

const GAME_URL = 'https://my-pigeon-rescue-bdy930.freebuff.site';

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

describe('public privacy policy page (v1.37)', () => {
  it('is a standalone page with no scripts and no outside assets', async () => {
    const html = await readProjectFile('public', 'privacy.html');
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<title>Privacy Policy — My Pigeon Rescue · By PigeonLife.org</title>');
    expect(html).toContain('lang="en"');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('Last updated: December 25, 2026');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/<(iframe|img|video|audio|object|embed|link)\b/i);
    expect(html).not.toMatch(/@import|url\(\s*['"]?https?:/i);
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    for (const href of hrefs) expect(href).toMatch(/^(https:\/\/|\/)/);
    expect(hrefs).toContain('/');
  });

  it('states the save, no-tracking, hosting, deletion and contact facts plainly', async () => {
    const html = await readProjectFile('public', 'privacy.html');
    for (const text of [
      'The game itself has no accounts, no ads, no analytics and no tracking',
      'The game itself uses no cookies',
      'aggregated traffic counts',
      'local storage on your own device',
      'Settings → Reset all progress',
      'Facebook Instant Games',
      'player-data storage',
      'does not ask for your name, profile picture, email, friends list',
      'The web version is hosted by Freebuff.',
      'We do not sell, rent or share personal information.',
      'id="data-deletion"',
      'children under 13',
      'Changes to this policy',
      'github.com/dingod420/MyPigeonRescue/issues',
      'https://www.facebook.com/privacy/policy/',
    ]) {
      expect(html).toContain(text);
    }
    // No promises of features that are still parked, and no trackers.
    expect(html).not.toMatch(/cloud save is live|login is available|we collect your email|we sell your/i);
    expect(html).not.toMatch(/google-analytics|googletagmanager|facebook pixel|fbq\(/i);
  });

  it('uses the live URL, links it on the web build and shows it as plain text on the fb build', async () => {
    const html = await readProjectFile('public', 'privacy.html');
    expect(PRIVACY_POLICY_URL).toBe('https://my-pigeon-rescue-bdy930.freebuff.site/privacy');
    expect(html).toContain(GAME_URL);
    const web = aboutSectionHtml('web', { version: '1.0.0' });
    expect(web).toContain(`href="${PRIVACY_POLICY_URL}"`);
    expect(web).toContain('rel="noopener noreferrer">📄 Privacy Policy</a>');
    const fb = aboutSectionHtml('fb', { version: '1.0.0' });
    expect(fb).toContain(`Privacy Policy: ${PRIVACY_POLICY_URL}`);
    expect(fb).not.toContain('<a ');
    expect(fb).not.toContain('href=');
  });
});

describe('Facebook listing copy (v1.37)', () => {
  it('uses the live links and has no unfilled placeholders', async () => {
    const doc = await readProjectFile('docs', 'FACEBOOK_APP_LISTING.md');
    expect(doc).toContain(GAME_URL);
    expect(doc).toContain(PRIVACY_POLICY_URL);
    expect(doc).toContain(`${PRIVACY_POLICY_URL}#data-deletion`);
    expect(doc).toContain('https://github.com/dingod420/MyPigeonRescue/issues');
    expect(doc).not.toContain('[YOUR GAME LINK]');
    expect(doc).not.toMatch(/\[[A-Z][A-Z ]+\]/);
  });

  it('keeps the Instant Games description free of links and other platforms', async () => {
    const doc = await readProjectFile('docs', 'FACEBOOK_APP_LISTING.md');
    const start = doc.indexOf('**Instant Games description');
    const block = doc.slice(start).match(/```\n([\s\S]*?)\n```/);
    const text = block ? block[1] : '';
    expect(text.length).toBeGreaterThan(500);
    expect(text).not.toMatch(/https?:\/\/|www\.|\.com|\.site/i);
    expect(text).not.toMatch(/\b(facebook|browser|website|web version|phone|offline|install|app store|android|ios)\b/i);
    expect(text).not.toMatch(/[^\x20-\x7E\n]/); // plain ASCII: no emoji or symbols
  });

  it('matches every stated character count to its copy block', async () => {
    const doc = await readProjectFile('docs', 'FACEBOOK_APP_LISTING.md');
    const lines = doc.split('\n');
    const checked: Array<{ heading: string; stated: number; limit: number | null; actual: number }> = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/\((\d[\d,]*) characters?(?:, limit ([\d,]+))?\)/);
      if (!m) continue;
      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith('```')) j++;
      if (j >= lines.length) continue;
      const block: string[] = [];
      for (j = j + 1; j < lines.length && !lines[j].startsWith('```'); j++) block.push(lines[j]);
      checked.push({
        heading: lines[i],
        stated: Number(m[1].replace(/,/g, '')),
        limit: m[2] ? Number(m[2].replace(/,/g, '')) : null,
        actual: block.join('\n').length,
      });
    }
    expect(checked.map((c) => c.heading)).toEqual([
      '**Tagline (29 characters)**',
      '**Short description (125 characters)**',
      '**Instant Games description (969 characters, limit 995)**',
      '## 2. Long description (web listing and Page About) (2,070 characters)',
      '## 3. Short "About" blurb (136 characters)',
    ]);
    for (const c of checked) {
      expect(c.stated, c.heading).toBe(c.actual);
      if (c.limit !== null) expect(c.actual, c.heading).toBeLessThanOrEqual(c.limit);
    }
    // Meta's text asset limits: tagline max 40, short description max 130, long description max 995.
    expect(checked[0].actual).toBeLessThanOrEqual(40);
    expect(checked[1].actual).toBeLessThanOrEqual(130);
    expect(checked[2].actual).toBeLessThanOrEqual(995);
  });
});
