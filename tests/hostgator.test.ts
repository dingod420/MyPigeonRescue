import { describe, expect, it } from 'vitest';
import { privacyPolicyHref } from '../src/data/about';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

describe('HostGator copy (subdomain root)', () => {
  it('sets the privacy link to /privacy with .env.hostgator', async () => {
    const env = await readProjectFile('.env.hostgator');
    expect(env).toMatch(/^VITE_PRIVACY_URL=\/privacy\s*$/m);
    expect(env).not.toMatch(/VITE_TARGET/);
    const pkg = JSON.parse(await readProjectFile('package.json'));
    expect(pkg.scripts['build:hostgator']).toBe('tsc --noEmit && vite build --mode hostgator');
    expect(pkg.scripts['package:hostgator']).toBe('npm run build:hostgator && node scripts/package-hostgator.mjs');
  });

  it('ships an .htaccess that serves privacy.html at /privacy and terms.html at /terms', async () => {
    const ht = await readProjectFile('hostgator', '.htaccess');
    expect(ht).toMatch(/RewriteEngine\s+On/);
    expect(ht).toMatch(/RewriteRule\s+\^privacy\/\?\$\s+privacy\.html\s+\[L\]/);
    expect(ht).toMatch(/RewriteRule\s+\^terms\/\?\$\s+terms\.html\s+\[L\]/);
    expect(ht).toContain('application/manifest+json');
    expect(ht).toMatch(/<IfModule mod_rewrite\.c>/);
    expect(ht).toContain('no-cache');
  });

  it('keeps a root-relative privacy link on the web build only', () => {
    expect(privacyPolicyHref('web', '/privacy')).toBe('/privacy');
    expect(privacyPolicyHref('portal', '/privacy')).toBe('');
    expect(privacyPolicyHref('stripped', '/privacy')).toBe('');
  });
});
