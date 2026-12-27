import { describe, expect, it } from 'vitest';
import { PRIVACY_POLICY_URL, aboutSectionHtml, visibleSupportGroups } from '../src/data/about';
import {
  FB_CONFIG_FILE,
  FB_ENTRY_FILE,
  FB_SDK_SCRIPT_URL,
  createZip,
  crc32,
  readStoredZipEntry,
  readZipEntries,
  validateFbBundle,
} from '../src/platform/fbBundle';

const validHtml = `<!doctype html><html><head><script src="${FB_SDK_SCRIPT_URL}"></script><script type="module" crossorigin src="./assets/index-abc.js"></script></head><body></body></html>`;
const validConfig = '{"instant_games":{"navigation_menu_version":"NAV_BAR","orientation":"PORTRAIT"}}';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string; execPath: string } }).process;

describe('Facebook build validation', () => {
  it('accepts the real fbapp-config.json together with a Facebook index.html', async () => {
    const fs = await nodeImport('node:fs');
    const path = await nodeImport('node:path');
    const configText = fs.readFileSync(path.join(nodeProc.cwd(), 'public', FB_CONFIG_FILE), 'utf8');
    const parsed = JSON.parse(configText);
    expect(parsed.instant_games.navigation_menu_version).toBe('NAV_BAR');
    expect(parsed.instant_games.orientation).toBe('PORTRAIT');
    expect(validateFbBundle([FB_ENTRY_FILE, FB_CONFIG_FILE, 'assets/index-abc.js'], validHtml, configText)).toEqual([]);
  });

  it('reports a web PWA build and missing bundle files', () => {
    const errors = validateFbBundle(['assets/index.js', 'assets/sw.js'], '<html></html>', null);
    const text = errors.join('\n');
    expect(text).toMatch(/index\.html/);
    expect(text).toMatch(/sw\.js/);
    expect(text).toMatch(/fbapp-config\.json/);
    expect(text).toMatch(/SDK 8\.0/);
  });

  it('rejects a root sw.js even without a nested one', () => {
    const errors = validateFbBundle([FB_ENTRY_FILE, FB_CONFIG_FILE, 'sw.js'], validHtml, validConfig);
    expect(errors.join('\n')).toMatch(/web PWA build/);
  });

  it('rejects a bundle whose SDK script loads after the game bundle', () => {
    const late = `<!doctype html><script type="module" src="./assets/index.js"></script><script src="${FB_SDK_SCRIPT_URL}"></script>`;
    expect(validateFbBundle([FB_ENTRY_FILE, FB_CONFIG_FILE], late, validConfig).join('\n')).toMatch(/before the game bundle/);
  });

  it('checks fbapp-config.json contents', () => {
    const files = [FB_ENTRY_FILE, FB_CONFIG_FILE];
    expect(validateFbBundle(files, validHtml, 'not json').join('\n')).toMatch(/not valid JSON/);
    expect(validateFbBundle(files, validHtml, '{}').join('\n')).toMatch(/instant_games/);
    expect(validateFbBundle(files, validHtml, '{"instant_games":{}}').join('\n')).toMatch(/navigation_menu_version/);
    expect(validateFbBundle(files, validHtml, '{"instant_games":{"navigation_menu_version":"NAV_BAR","orientation":"SIDEWAYS"}}').join('\n')).toMatch(/PORTRAIT or LANDSCAPE/);
    expect(validateFbBundle(files, validHtml, '').join('\n')).toMatch(/empty/);
    expect(validateFbBundle(files, validHtml, '{"instant_games":{"navigation_menu_version":"NAV_BAR"}}')).toEqual([]);
  });
});

describe('Facebook About page', () => {
  it('has no anchor tags and no donation or support copy on the fb build', () => {
    const html = aboutSectionHtml('fb', { version: '1.0.0' });
    expect(visibleSupportGroups('fb')).toEqual([]);
    expect(html).not.toMatch(/<a\b/i);
    expect(html).not.toMatch(/pigeonrescue\.org|donate|palomacy|support real pigeons/i);
    // v1.59: the creator byline is plain text; there is still no PigeonLife.org support card or link.
    expect(html).toContain('By PigeonLife.org');
    expect(html).not.toMatch(/support pigeonlife|href="[^"]*pigeonlife/i);
    expect(html).toContain(`Privacy Policy: ${PRIVACY_POLICY_URL}`);
    expect(html).not.toContain('href=');
    expect(html).toMatch(/About My Pigeon Rescue/);
    // Web build still shows the enabled support link.
    expect(aboutSectionHtml('web', { version: '1.0.0' })).toMatch(/pigeonrescue\.org\/donate\//);
  });
});

describe('ZIP writer', () => {
  const encoder = new TextEncoder();
  const date = new Date(Date.UTC(2026, 11, 25, 12, 30, 10));

  it('stores files at the root-relative paths and reads them back', () => {
    const files = [
      { name: 'index.html', data: encoder.encode('<html>hi</html>') },
      { name: 'fbapp-config.json', data: encoder.encode(validConfig) },
      { name: 'assets/index-abc.js', data: encoder.encode('let a = 1;') },
    ];
    const zip = createZip(files, { date });
    const entries = readZipEntries(zip);
    expect(entries.map((entry) => entry.name)).toEqual(['index.html', 'fbapp-config.json', 'assets/index-abc.js']);
    for (const entry of entries) {
      expect(entry.method).toBe(0);
      expect(entry.uncompressedSize).toBe(entry.compressedSize);
      expect(entry.localOffset).toBeGreaterThanOrEqual(0);
    }
    const index = readStoredZipEntry(zip, 'index.html');
    expect(index).not.toBeNull();
    expect(new TextDecoder().decode(index ?? new Uint8Array())).toBe('<html>hi</html>');
    expect(entries[0].crc32).toBe(crc32(files[0].data));
    expect(readStoredZipEntry(zip, 'missing.txt')).toBeNull();
    // Fixed timestamp: 12:30:10 UTC on 2026-12-25.
    expect(new DataView(zip.buffer).getUint16(10, true)).toBe((12 << 11) | (30 << 5) | 5);
    expect(new DataView(zip.buffer).getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 25);
    // v1.39: central directory external attributes mark a regular file with mode 0644, so unzip does not create mode-000 files.
    const cd = zip.findIndex((_, i) => zip[i] === 0x50 && zip[i + 1] === 0x4b && zip[i + 2] === 0x01 && zip[i + 3] === 0x02);
    expect(cd).toBeGreaterThan(0);
    expect(new DataView(zip.buffer).getUint32(cd + 38, true)).toBe(0x81a40000);
  });

  it('uses the compressor only when it makes a file smaller', () => {
    const big = encoder.encode('a'.repeat(5000));
    const small = encoder.encode('b');
    const compress = (data: Uint8Array): Uint8Array => (data.length > 100 ? new Uint8Array([1, 2, 3, 4]) : new Uint8Array([9, 9, 9]));
    const zip = createZip(
      [
        { name: 'big.txt', data: big },
        { name: 'small.txt', data: small },
      ],
      { compress, date },
    );
    const entries = readZipEntries(zip);
    expect(entries[0]).toMatchObject({ name: 'big.txt', method: 8, compressedSize: 4, uncompressedSize: 5000 });
    expect(entries[0].crc32).toBe(crc32(big));
    expect(entries[1]).toMatchObject({ name: 'small.txt', method: 0, compressedSize: 1, uncompressedSize: 1 });
    // Deflated entries are not returned by the stored-entry reader.
    expect(readStoredZipEntry(zip, 'big.txt')).toBeNull();
  });

  it('rejects unsafe or duplicate names', () => {
    const data = encoder.encode('x');
    expect(() => createZip([{ name: '../evil.txt', data }])).toThrow(/Invalid zip entry name/);
    expect(() => createZip([{ name: '/root.txt', data }])).toThrow(/Invalid zip entry name/);
    expect(() => createZip([{ name: 'dir/', data }])).toThrow(/Invalid zip entry name/);
    expect(() => createZip([{ name: '', data }])).toThrow(/Invalid zip entry name/);
    expect(() => createZip([{ name: 'a.txt', data }, { name: 'a.txt', data }])).toThrow(/Duplicate zip entry/);
    // Backslashes are normalised to forward slashes.
    const zip = createZip([{ name: 'assets\\a.js', data }]);
    expect(readZipEntries(zip)[0].name).toBe('assets/a.js');
  });
});

describe('zip-fb script', () => {
  it('packages an fb build with root entries and refuses a web build', async () => {
    const fs = await nodeImport('node:fs');
    const os = await nodeImport('node:os');
    const path = await nodeImport('node:path');
    const cp = await nodeImport('node:child_process');
    const root = nodeProc.cwd();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mpr-zip-'));
    try {
      const src = path.join(tmp, 'dist');
      fs.mkdirSync(path.join(src, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(src, FB_ENTRY_FILE), validHtml);
      fs.writeFileSync(path.join(src, FB_CONFIG_FILE), fs.readFileSync(path.join(root, 'public', FB_CONFIG_FILE)));
      fs.writeFileSync(path.join(src, 'assets', 'index-abc.js'), 'export const ready = true;\n'.repeat(60));
      // v1.37: the web-only files are copied into dist by Vite, and the ZIP script leaves them out.
      fs.writeFileSync(path.join(src, 'privacy.html'), '<!doctype html><title>Privacy Policy</title>');
      fs.writeFileSync(path.join(src, 'terms.html'), '<!doctype html><title>Terms of Service</title>');
      fs.writeFileSync(path.join(src, 'manifest.webmanifest'), '{"name":"My Pigeon Rescue"}');
      const out = path.join(tmp, 'bundle', 'game.zip');
      const script = path.join(root, 'scripts', 'zip-fb.mjs');

      cp.execFileSync(nodeProc.execPath, [script, '--src', src, '--out', out], { stdio: 'pipe' });
      const zip = new Uint8Array(fs.readFileSync(out));
      const names = readZipEntries(zip).map((entry: { name: string }) => entry.name);
      expect(names).toEqual(['assets/index-abc.js', 'fbapp-config.json', 'index.html']);
      expect(names).not.toContain('privacy.html');
      expect(names).not.toContain('terms.html');
      expect(names).not.toContain('manifest.webmanifest');
      // The real script compresses text files with deflate.
      expect(readZipEntries(zip)[0].method).toBe(8);

      // A web PWA build (with sw.js) is refused and no new archive is written.
      fs.writeFileSync(path.join(src, 'sw.js'), 'self.addEventListener("fetch", () => {});');
      fs.rmSync(out);
      let failed = false;
      try {
        cp.execFileSync(nodeProc.execPath, [script, '--src', src, '--out', out], { stdio: 'pipe' });
      } catch {
        failed = true;
      }
      expect(failed).toBe(true);
      expect(fs.existsSync(out)).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
