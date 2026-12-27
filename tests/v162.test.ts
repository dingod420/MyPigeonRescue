import { describe, expect, it } from 'vitest';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

async function projectFileExists(...parts: string[]): Promise<boolean> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.existsSync(path.join(nodeProc.cwd(), ...parts));
}

async function listSourceFiles(dir = 'src'): Promise<string[]> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  const base = path.join(nodeProc.cwd(), dir);
  const out: string[] = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await listSourceFiles(rel)));
    else out.push(rel);
  }
  return out;
}

describe('v1.62 multi-platform HTML5 builds (no Facebook Instant Games)', () => {
  it('removes every Facebook Instant Games file, env and script', async () => {
    for (const parts of [
      ['public', 'fbapp-config.json'],
      ['src', 'platform', 'fbInstant.ts'],
      ['src', 'platform', 'fbBundle.ts'],
      ['scripts', 'zip-fb.mjs'],
      ['.env.fb'],
      ['fb-bundle'],
      ['tests', 'fbInstant.test.ts'],
      ['tests', 'fbBundle.test.ts'],
      ['docs', 'FACEBOOK_APP_LISTING.md'],
    ]) {
      expect(await projectFileExists(...parts), parts.join('/')).toBe(false);
    }
    const pkg = JSON.parse(await readProjectFile('package.json'));
    expect(pkg.scripts['build:fb']).toBeUndefined();
    expect(pkg.scripts['package:fb']).toBeUndefined();
    expect(pkg.scripts['build:web']).toBe('tsc --noEmit && vite build --mode web');
    expect(pkg.scripts['build:portal']).toBe('tsc --noEmit && vite build --mode portal');
    expect(pkg.scripts['build:stripped']).toBe('tsc --noEmit && vite build --mode stripped');
    expect(pkg.scripts['package:builds']).toBe('node scripts/package-builds.mjs');
    expect(pkg.scripts.build).toBe('tsc --noEmit && vite build --mode web');
  });

  it('has no fbInstant or Facebook Instant Games code in src, index.html or scripts', async () => {
    const files = [...(await listSourceFiles('src')), 'index.html', 'scripts/package-hostgator.mjs', 'vite.config.ts'];
    for (const file of files) {
      const text = await readProjectFile(...file.split('/'));
      expect(text, file).not.toMatch(/FBInstant|fbInstant|fbapp-config|VITE_TARGET\s*=\s*["']?fb\b|package:fb|build:fb|fb-bundle|mpr_fb_mock/i);
    }
  });

  it('drives the three builds from .env.web, .env.portal and .env.stripped', async () => {
    const web = await readProjectFile('.env.web');
    const portal = await readProjectFile('.env.portal');
    const stripped = await readProjectFile('.env.stripped');
    expect(web).toMatch(/^VITE_TARGET=web$/m);
    expect(web).toMatch(/^VITE_PWA=1$/m);
    expect(portal).toMatch(/^VITE_TARGET=portal$/m);
    expect(portal).toMatch(/^VITE_PWA=0$/m);
    expect(stripped).toMatch(/^VITE_TARGET=stripped$/m);
    expect(stripped).toMatch(/^VITE_PWA=0$/m);
  });

  it('vite.config.ts uses relative base, no source maps and swaps modules for portal and stripped', async () => {
    const cfg = await readProjectFile('vite.config.ts');
    expect(cfg).toContain("base: './'");
    expect(cfg).toMatch(/sourcemap:\s*false/);
    expect(cfg).toContain('resolveBuildTarget');
    expect(cfg).toContain('resolvePwaFlag');
    expect(cfg).toContain('aboutStripped.ts');
    expect(cfg).toContain('brandingStripped.ts');
    expect(cfg).toContain('cloudSaveStub.ts');
    expect(cfg).toContain('textInputsStripped.ts');
    expect(cfg).toContain('customMusicStub.ts');
    expect(cfg).toContain('embed-root');
    expect(cfg).toMatch(/if \(pwa\) \{/);
    expect(cfg).toContain('navigateFallbackDenylist: [/^\\/privacy/, /^\\/terms/]');
  });

  it('sets topmargin/leftmargin on body and embed-root CSS with 100dvh fallback and safe-area inset', async () => {
    const html = await readProjectFile('index.html');
    expect(html).toMatch(/<body\b[^>]*\btopmargin="0"[^>]*\bleftmargin="0"/);
    const css = await readProjectFile('src', 'styles.css');
    expect(css).toContain('html.embed-root');
    expect(css).toContain('height: 100%;');
    expect(css).toContain('height: 100dvh;');
    expect(css).toContain('padding-bottom: env(safe-area-inset-bottom, 0px);');
    expect(css).toMatch(/html\.embed-root[^{]*\{[^}]*margin:\s*0;[^}]*padding:\s*0;[^}]*overflow:\s*hidden;/);
  });

  it('ships Cloudflare _headers with no COEP/COOP and _redirects for SPA fallback and legal pages', async () => {
    const headers = await readProjectFile('public', '_headers');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Referrer-Policy:');
    expect(headers).not.toMatch(/Cross-Origin-(?:Embedder|Opener)-Policy|Content-Security-Policy/i);
    const rules = headers.split('\n').filter((l) => l.trim() && !l.trimStart().startsWith('#') && !/^\s/.test(l));
    expect(rules.length).toBeLessThan(100);
    for (const line of headers.split('\n')) expect(line.length).toBeLessThan(2000);

    const redirects = await readProjectFile('public', '_redirects');
    expect(redirects).toMatch(/^\/privacy \/privacy\.html 200$/m);
    expect(redirects).toMatch(/^\/terms \/terms\.html 200$/m);
    expect(redirects).toMatch(/^\/\* \/index\.html 200$/m);
  });

  it('ships package-builds.mjs with releases outputs and every preflight assertion', async () => {
    const script = await readProjectFile('scripts', 'package-builds.mjs');
    for (const token of [
      'my-pigeon-rescue-web-dist',
      'my-pigeon-rescue-portal.zip',
      'my-pigeon-rescue-stripped.zip',
      'MAX_FILES = 1000',
      'MAX_PATH = 240',
      'MAX_TOTAL = 50 * MiB',
      'WARN_FILE = 25 * MiB',
      'topmargin',
      'leftmargin',
      'pigeonlife',
      'pigeonrescue',
      'ngdingo',
      '@gmail',
      'freebuff',
      `type\\s*=\\s*["']?text`,
      'synthesised',
      'enquiries',
      'grey',
      'wrongDiagnosisHealth',
      'wrongDiagnosisHappiness',
      'index.html',
    ]) {
      expect(script, token).toContain(token);
    }
    expect(script).toContain("spawnSync(NPM, ['test']");
    expect(script).toMatch(/readZipEntries/);
  });

  it('package-hostgator.mjs leaves the Cloudflare files out of the HostGator ZIP', async () => {
    const script = await readProjectFile('scripts', 'package-hostgator.mjs');
    expect(script).toMatch(/_headers/);
    expect(script).toMatch(/_redirects/);
    const hostgatorReadme = await readProjectFile('hostgator', 'README.md');
    expect(hostgatorReadme).toMatch(/_headers/);
    expect(hostgatorReadme).not.toMatch(/package:fb|Facebook/);
  });

  it('documents the build modes in README and has no stale Facebook build copy in docs or overview', async () => {
    const readme = await readProjectFile('README.md');
    expect(readme).toContain('npm run build:web');
    expect(readme).toContain('npm run build:portal');
    expect(readme).toContain('npm run build:stripped');
    expect(readme).toContain('npm run package:builds');
    expect(readme).toContain('releases/my-pigeon-rescue-web-dist/');
    expect(readme).toContain('releases/my-pigeon-rescue-portal.zip');
    expect(readme).toContain('releases/my-pigeon-rescue-stripped.zip');
    expect(readme).not.toMatch(/package:fb|fbapp-config|fb-bundle|FACEBOOK_APP_LISTING|Facebook Instant Games build/);
    expect(readme).toContain('build v1.62');

    const overview = await readProjectFile('infographic', 'index.html');
    expect(overview).not.toMatch(/Facebook Instant Games|Facebook build|Meta/);
    const checklist = await readProjectFile('docs', 'PLAYTEST_CHECKLIST.md');
    expect(checklist).not.toMatch(/package:fb|Facebook build|Real Facebook host|mock Facebook/i);
    expect(checklist).not.toMatch(/\bgrey\b/i);
    const features = await readProjectFile('docs', 'FEATURES_AND_HOW_TO_PLAY.md');
    expect(features).not.toMatch(/\bgrey\b/i);
    expect(features).not.toMatch(/Facebook login and cloud save/);
  });

  it('privacy and terms pages describe portals and keep no Facebook Instant Games copy', async () => {
    for (const page of ['privacy.html', 'terms.html']) {
      const html = await readProjectFile('public', page);
      expect(html, page).not.toMatch(/Instant Games|FBInstant|fbapp-config|Meta's Instant Games|player data/i);
      expect(html).toContain('Last updated: December 27, 2026');
    }
    const privacy = await readProjectFile('public', 'privacy.html');
    expect(privacy).toMatch(/itch\.io|Newgrounds|Game Jolt/);
    expect(privacy).toContain('Palomacy');
    expect(privacy).toContain('PigeonLife.org');
  });
});
