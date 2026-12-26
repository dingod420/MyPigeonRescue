/**
 * v1.36: Facebook Instant Games bundle checks and a small dependency-free ZIP writer.
 *
 * This file has no imports on purpose: scripts/zip-fb.mjs runs it directly with Node's
 * built-in TypeScript support. Keep the syntax erasable (no enums, no parameter properties).
 */

export const FB_ENTRY_FILE = 'index.html';
export const FB_CONFIG_FILE = 'fbapp-config.json';
export const FB_SDK_SCRIPT_URL = 'https://connect.facebook.net/en_US/fbinstant.8.0.js';

/**
 * Checks a built folder before it is zipped. Returns a list of problems; empty means ready.
 * - index.html and fbapp-config.json must sit at the bundle root.
 * - sw.js means this is the web PWA build, not the Facebook build.
 * - index.html must load the Instant Games SDK 8.0 script from the CDN before the game bundle.
 */
export function validateFbBundle(
  files: readonly string[],
  indexHtml: string,
  configJson: string | null,
): string[] {
  const errors: string[] = [];
  const names = new Set(files.map((name) => name.replace(/\\/g, '/')));
  if (!names.has(FB_ENTRY_FILE)) errors.push('index.html is missing from the bundle root.');
  if ([...names].some((name) => /(^|\/)sw\.js$/.test(name))) {
    errors.push('sw.js found: this is the web PWA build, not the Facebook build. Run "npm run build:fb" first.');
  }
  if (!names.has(FB_CONFIG_FILE)) {
    errors.push('fbapp-config.json is missing from the bundle root.');
  } else if (configJson === null || configJson.trim() === '') {
    errors.push('fbapp-config.json is empty.');
  } else {
    try {
      const parsed = JSON.parse(configJson) as { instant_games?: Record<string, unknown> } | null;
      const games = parsed && typeof parsed === 'object' ? parsed.instant_games : undefined;
      if (!games || typeof games !== 'object' || Array.isArray(games)) {
        errors.push('fbapp-config.json needs an "instant_games" object.');
      } else {
        const menu = games.navigation_menu_version;
        if (typeof menu !== 'string' || menu.trim() === '') {
          errors.push('fbapp-config.json needs instant_games.navigation_menu_version.');
        }
        const orientation = games.orientation;
        if (orientation !== undefined && orientation !== 'PORTRAIT' && orientation !== 'LANDSCAPE') {
          errors.push('fbapp-config.json orientation must be PORTRAIT or LANDSCAPE.');
        }
      }
    } catch {
      errors.push('fbapp-config.json is not valid JSON.');
    }
  }
  const sdkAt = indexHtml.indexOf(FB_SDK_SCRIPT_URL);
  if (sdkAt < 0) {
    errors.push('index.html does not load the Instant Games SDK 8.0 script: this is not a Facebook build.');
  } else {
    const appAt = indexHtml.indexOf('type="module"');
    if (appAt >= 0 && sdkAt > appAt) {
      errors.push('The Instant Games SDK script must load before the game bundle.');
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------------------------
// ZIP writer (store or deflate, no data descriptors, UTF-8 names)
// ---------------------------------------------------------------------------------------------

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

export interface ZipEntryInfo {
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

export interface ZipOptions {
  /** Optional compressor (the Node script passes zlib deflateRawSync). Falls back to stored when not smaller. */
  compress?: (data: Uint8Array) => Uint8Array;
  date?: Date;
  /** Unix mode bits for every file in the archive (default 0o644, a regular non-executable file). */
  unixMode?: number;
}

const ZIP_LIMIT = 0xffffffff;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

function checkEntryName(name: string): string {
  const clean = name.replace(/\\/g, '/');
  if (!clean || clean.startsWith('/') || clean === '..' || clean.includes('../') || clean.endsWith('/')) {
    throw new Error(`Invalid zip entry name: ${name}`);
  }
  return clean;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const time = ((date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2)) & 0xffff;
  const dateBits = (((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate()) & 0xffff;
  return { time, date: dateBits };
}

export function createZip(entries: readonly ZipEntryInput[], options: ZipOptions = {}): Uint8Array {
  if (entries.length > 0xffff) throw new Error('Too many files for a ZIP archive.');
  const stamp = dosDateTime(options.date ?? new Date());
  const seen = new Set<string>();
  const records = entries.map((entry) => {
    const name = checkEntryName(entry.name);
    if (seen.has(name)) throw new Error(`Duplicate zip entry: ${name}`);
    seen.add(name);
    const raw = entry.data;
    if (raw.length > ZIP_LIMIT) throw new Error(`File is too large for a ZIP archive: ${name}`);
    let method = 0;
    let body = raw;
    if (options.compress) {
      const packed = options.compress(raw);
      if (packed.length < raw.length) {
        method = 8;
        body = packed;
      }
    }
    return { nameBytes: textEncoder.encode(name), raw, body, method, crc: crc32(raw), offset: 0 };
  });
  let localSize = 0;
  let centralSize = 0;
  for (const record of records) {
    record.offset = localSize;
    localSize += 30 + record.nameBytes.length + record.body.length;
    centralSize += 46 + record.nameBytes.length;
  }
  const total = localSize + centralSize + 22;
  if (total > ZIP_LIMIT) throw new Error('Bundle is too large for a ZIP archive.');
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let pos = 0;
  for (const record of records) {
    view.setUint32(pos, 0x04034b50, true);
    pos += 4;
    view.setUint16(pos, 20, true);
    pos += 2;
    view.setUint16(pos, 0x0800, true); // UTF-8 file names
    pos += 2;
    view.setUint16(pos, record.method, true);
    pos += 2;
    view.setUint16(pos, stamp.time, true);
    pos += 2;
    view.setUint16(pos, stamp.date, true);
    pos += 2;
    view.setUint32(pos, record.crc, true);
    pos += 4;
    view.setUint32(pos, record.body.length, true);
    pos += 4;
    view.setUint32(pos, record.raw.length, true);
    pos += 4;
    view.setUint16(pos, record.nameBytes.length, true);
    pos += 2;
    view.setUint16(pos, 0, true); // extra length
    pos += 2;
    out.set(record.nameBytes, pos);
    pos += record.nameBytes.length;
    out.set(record.body, pos);
    pos += record.body.length;
  }
  const centralStart = pos;
  for (const record of records) {
    view.setUint32(pos, 0x02014b50, true);
    pos += 4;
    view.setUint16(pos, 0x0314, true); // made by: UNIX, spec 2.0
    pos += 2;
    view.setUint16(pos, 20, true); // needed to extract
    pos += 2;
    view.setUint16(pos, 0x0800, true);
    pos += 2;
    view.setUint16(pos, record.method, true);
    pos += 2;
    view.setUint16(pos, stamp.time, true);
    pos += 2;
    view.setUint16(pos, stamp.date, true);
    pos += 2;
    view.setUint32(pos, record.crc, true);
    pos += 4;
    view.setUint32(pos, record.body.length, true);
    pos += 4;
    view.setUint32(pos, record.raw.length, true);
    pos += 4;
    view.setUint16(pos, record.nameBytes.length, true);
    pos += 2;
    view.setUint16(pos, 0, true); // extra
    pos += 2;
    view.setUint16(pos, 0, true); // comment
    pos += 2;
    view.setUint16(pos, 0, true); // disk number
    pos += 2;
    view.setUint16(pos, 0, true); // internal attributes
    pos += 2;
    // v1.39: regular file (S_IFREG) with 0644 by default. Zero here makes unzip on Linux create mode-000 files,
    // which breaks cPanel / HostGator extraction and local checks.
    view.setUint32(pos, ((0o100000 | (options.unixMode ?? 0o644)) << 16) >>> 0, true); // external attributes
    pos += 4;
    view.setUint32(pos, record.offset, true);
    pos += 4;
    out.set(record.nameBytes, pos);
    pos += record.nameBytes.length;
  }
  const centralEnd = pos;
  view.setUint32(pos, 0x06054b50, true);
  pos += 4;
  view.setUint16(pos, 0, true); // disk number
  pos += 2;
  view.setUint16(pos, 0, true); // central directory disk
  pos += 2;
  view.setUint16(pos, records.length, true);
  pos += 2;
  view.setUint16(pos, records.length, true);
  pos += 2;
  view.setUint32(pos, centralEnd - centralStart, true);
  pos += 4;
  view.setUint32(pos, centralStart, true);
  pos += 4;
  view.setUint16(pos, 0, true); // comment length
  pos += 2;
  if (pos !== total) throw new Error('ZIP size mismatch.');
  return out;
}

/** Reads the central directory of a ZIP made by createZip. */
export function readZipEntries(zip: Uint8Array): ZipEntryInfo[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  const lowest = Math.max(0, zip.length - 22 - 0xffff);
  for (let i = zip.length - 22; i >= lowest; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP end-of-central-directory record not found.');
  const count = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipEntryInfo[] = [];
  let pos = centralOffset;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) throw new Error('Bad ZIP central directory entry.');
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(zip.subarray(pos + 46, pos + 46 + nameLength));
    entries.push({ name, method, crc32: crc, compressedSize, uncompressedSize, localOffset });
    pos += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Reads one stored (uncompressed) entry. Returns null for deflated or missing entries. */
export function readStoredZipEntry(zip: Uint8Array, name: string): Uint8Array | null {
  const info = readZipEntries(zip).find((entry) => entry.name === name);
  if (!info || info.method !== 0) return null;
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  if (view.getUint32(info.localOffset, true) !== 0x04034b50) throw new Error('Bad ZIP local header.');
  const nameLength = view.getUint16(info.localOffset + 26, true);
  const extraLength = view.getUint16(info.localOffset + 28, true);
  const start = info.localOffset + 30 + nameLength + extraLength;
  return zip.subarray(start, start + info.compressedSize);
}
