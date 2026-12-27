import { describe, expect, it } from 'vitest';
import { APP_BYLINE, APP_TITLE, CREATOR_TAG } from '../src/data/branding';
import { aboutSectionHtml } from '../src/data/about';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

describe('v1.59 byline: My Pigeon Rescue · By PigeonLife.org', () => {
  it('sets the title and creator byline constants', () => {
    expect(APP_TITLE).toBe('My Pigeon Rescue');
    expect(APP_BYLINE).toBe('By PigeonLife.org');
    expect(CREATOR_TAG).toBe(APP_BYLINE);
  });

  it('shows the byline in the About section on both builds as plain text, with no PigeonLife.org link', () => {
    for (const target of ['web', 'fb'] as const) {
      const html = aboutSectionHtml(target, { version: '1.0.0' });
      expect(html).toContain('<p class="about-byline">By PigeonLife.org</p>');
      expect(html).not.toContain('Support PigeonLife.org');
      expect(html).not.toMatch(/href="[^"]*pigeonlife/i);
    }
  });

  it('puts the byline in the page title, preloader, manifest and privacy page', async () => {
    const index = await readProjectFile('index.html');
    expect(index).toContain('<title>My Pigeon Rescue — By PigeonLife.org</title>');
    expect(index).toContain('<meta name="author" content="PigeonLife.org" />');
    expect(index).toContain('<p class="pl-byline">By PigeonLife.org</p>');
    expect(index).toContain('aria-label="My Pigeon Rescue"');

    const manifest = JSON.parse(await readProjectFile('public', 'manifest.webmanifest'));
    expect(manifest.name).toBe('My Pigeon Rescue — By PigeonLife.org');
    expect(manifest.short_name).toBe('Pigeon Rescue');
    expect(manifest.description).toContain('by PigeonLife.org');

    const privacy = await readProjectFile('public', 'privacy.html');
    expect(privacy).toContain('<title>Privacy Policy — My Pigeon Rescue · By PigeonLife.org</title>');
    expect(privacy).toContain('🐦 My Pigeon Rescue · By PigeonLife.org');
    expect(privacy).toContain('My Pigeon Rescue · By PigeonLife.org · A cozy 3D pigeon rescue game');
    expect(privacy).toContain('an independent, free game by PigeonLife.org');
  });

  it('names PigeonLife.org in the README, licence, docs and overview cover', async () => {
    const readme = await readProjectFile('README.md');
    expect(readme).toMatch(/^# My Pigeon Rescue\n\n\*\*By PigeonLife\.org\*\*/);
    expect(readme).toContain('MIT © 2026 PigeonLife.org.');
    const license = await readProjectFile('LICENSE');
    expect(license).toContain('Copyright (c) 2026 PigeonLife.org');
    const listing = await readProjectFile('docs', 'FACEBOOK_APP_LISTING.md');
    expect(listing.split('\n')[0]).toContain('My Pigeon Rescue · By PigeonLife.org');
    const overview = await readProjectFile('infographic', 'index.html');
    expect(overview).toContain('<div class="cover-byline">By PigeonLife.org</div>');
    expect(overview).toContain('My Pigeon Rescue · By PigeonLife.org · Overview · Dec 2026');
    expect(overview).not.toContain('<span class="mid">My Pigeon Rescue · Overview · Dec 2026</span>');
  });
});
