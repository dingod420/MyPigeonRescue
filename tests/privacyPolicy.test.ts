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
    expect(html).toContain('Last updated: December 27, 2026');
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
      'copies shared on game portals (itch.io, Newgrounds, Game Jolt, Mayavoo, Coolmath Games and Kongregate)',
      'The web version is hosted by Freebuff.',
      'We do not sell, rent or share personal information.',
      'id="data-deletion"',
      'children under 13',
      'Changes to this policy',
      'github.com/dingod420/MyPigeonRescue/issues',
    ]) {
      expect(html).toContain(text);
    }
    // No promises of features that are still parked, no trackers, and no Facebook Instant Games leftovers.
    expect(html).not.toMatch(/cloud save is live|login is available|we collect your email|we sell your/i);
    expect(html).not.toMatch(/google-analytics|googletagmanager|facebook pixel|fbq\(/i);
    expect(html).not.toMatch(/Facebook Instant Games|player-data storage|Meta Privacy Policy/i);
  });

  it('uses the live URL and links it on the web and portal builds', async () => {
    const html = await readProjectFile('public', 'privacy.html');
    expect(PRIVACY_POLICY_URL).toBe('https://my-pigeon-rescue-bdy930.freebuff.site/privacy');
    expect(html).toContain(GAME_URL);
    for (const target of ['web', 'portal'] as const) {
      const built = aboutSectionHtml(target, { version: '1.0.0' });
      expect(built).toContain(`href="${PRIVACY_POLICY_URL}"`);
      expect(built).toContain('rel="noopener noreferrer">📄 Privacy Policy</a>');
    }
    const stripped = aboutSectionHtml('stripped', { version: '1.0.0' });
    expect(stripped).not.toContain('<a ');
    expect(stripped).not.toContain('href=');
    expect(stripped).not.toContain(PRIVACY_POLICY_URL);
  });
});
