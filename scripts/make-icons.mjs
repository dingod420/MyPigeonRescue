// Generates the PWA PNG icons procedurally (no external image libraries needed).
// Usage: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../public/icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function hex(c) {
  const v = parseInt(c.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function makeCanvas(size) {
  const buf = Buffer.alloc(size * size * 4);
  return {
    size,
    buf,
    blend(x, y, color, alpha) {
      if (alpha <= 0) return;
      const i = (y * size + x) * 4;
      const [r, g, b] = color;
      const a = Math.min(1, alpha);
      const da = buf[i + 3] / 255;
      const outA = a + da * (1 - a);
      if (outA <= 0) return;
      buf[i] = Math.round((r * a + buf[i] * da * (1 - a)) / outA);
      buf[i + 1] = Math.round((g * a + buf[i + 1] * da * (1 - a)) / outA);
      buf[i + 2] = Math.round((b * a + buf[i + 2] * da * (1 - a)) / outA);
      buf[i + 3] = Math.round(outA * 255);
    },
  };
}

// Signed-distance-ish coverage using supersampling.
function paintShape(cv, color, alpha, inside, sdfScale = 1) {
  const { size } = cv;
  const SS = 3;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = ((px + (sx + 0.5) / SS) / size) * 2 - 1;
          const v = ((py + (sy + 0.5) / SS) / size) * 2 - 1;
          if (inside(u, v)) hits++;
        }
      }
      if (hits > 0) cv.blend(px, py, color, alpha * (hits / (SS * SS)));
    }
  }
}

const circle = (cx, cy, r) => (u, v) => (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
const ellipse = (cx, cy, rx, ry) => (u, v) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1;
const roundRect = (x0, y0, x1, y1, r) => (u, v) => {
  const cx = Math.max(x0 + r, Math.min(x1 - r, u));
  const cy = Math.max(y0 + r, Math.min(y1 - r, v));
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
};

function drawIcon(size, maskable) {
  const cv = makeCanvas(size);
  const S = maskable ? 0.8 : 0.88; // pigeon scale
  const T = maskable ? 0.0 : 0.0;
  const u = (uu) => uu * S;
  const v = (vv) => vv * S + (maskable ? 0.02 : 0.03);

  const coral = hex('#ff8066');
  const coralDeep = hex('#f0624a');
  const cream = hex('#fff7ea');
  const ink = hex('#3e2f2a');
  const slate = hex('#8ca0b8');
  const slateLight = hex('#a9b9cd');
  const teal = hex('#63c7b2');
  const pink = hex('#f6b6a8');
  const cere = hex('#fff6ef');
  const sun = hex('#ffd166');
  const white = [255, 255, 255];
  const dark = hex('#33323c');

  // Background
  if (maskable) {
    paintShape(cv, coral, 1, () => true);
    // subtle warm glow ring
    paintShape(cv, [255, 168, 120], 0.55, circle(0, 0, 0.78));
    paintShape(cv, coral, 1, circle(0, 0, 0.6));
  } else {
    paintShape(cv, coral, 1, roundRect(-1, -1, 1, 1, 0.24));
    paintShape(cv, [255, 168, 120], 0.6, roundRect(-1, -1, 1, 1, 0.24));
    paintShape(cv, coral, 1, roundRect(-0.96, -0.96, 0.96, 0.96, 0.22));
    // cream badge circle
    paintShape(cv, coralDeep, 1, circle(0, 0.02, 0.74));
    paintShape(cv, cream, 1, circle(0, 0.02, 0.68));
  }

  // Sun sparkle + floating hearts
  paintShape(cv, sun, 1, circle(0.48, -0.52, 0.085));
  paintShape(cv, sun, 1, circle(-0.46, -0.44, 0.06));
  paintShape(cv, hex('#ff6f8f'), 1, circle(-0.56, -0.36, 0.075));
  paintShape(cv, hex('#ff6f8f'), 1, circle(-0.43, -0.39, 0.075));
  paintShape(cv, hex('#ff6f8f'), 1, ellipse(-0.495, -0.32, 0.1, 0.085));

  // Outline helper: draw slightly bigger ink shapes first.
  const inkBody = (du, dv) => ellipse(u(0.02 + du), v(0.24 + dv), 0.44 * S, 0.4 * S);
  const inkHead = (du, dv) => circle(u(-0.14 + du), v(-0.3 + dv), 0.305 * S);

  // silhouettes (ink)
  paintShape(cv, ink, 1, ellipse(u(0.02), v(0.24), 0.485 * S, 0.445 * S));
  paintShape(cv, ink, 1, circle(u(-0.14), v(-0.3), 0.35 * S));
  paintShape(cv, ink, 1, ellipse(u(0.25), v(-0.27), 0.19 * S, 0.115 * S));
  // feet
  paintShape(cv, ink, 1, roundRect(u(-0.14) - 0.06 * S, v(0.62) - 0.1 * S, u(-0.14) + 0.06 * S, v(0.62) + 0.1 * S, 0.05 * S));
  paintShape(cv, ink, 1, roundRect(u(0.1) - 0.06 * S, v(0.62) - 0.1 * S, u(0.1) + 0.06 * S, v(0.62) + 0.1 * S, 0.05 * S));
  void inkBody; void inkHead;

  // feet fill
  paintShape(cv, hex('#e88d84'), 1, roundRect(u(-0.14) - 0.032 * S, v(0.64) - 0.1 * S, u(-0.14) + 0.032 * S, v(0.64) + 0.1 * S, 0.03 * S));
  paintShape(cv, hex('#e88d84'), 1, roundRect(u(0.1) - 0.032 * S, v(0.64) - 0.1 * S, u(0.1) + 0.032 * S, v(0.64) + 0.1 * S, 0.03 * S));
  // tail feathers
  paintShape(cv, ink, 1, ellipse(u(0.42), v(0.4), 0.2 * S, 0.12 * S));
  paintShape(cv, hex('#6f8299'), 1, ellipse(u(0.42), v(0.4), 0.17 * S, 0.09 * S));

  // body + wing
  paintShape(cv, slate, 1, ellipse(u(0.02), v(0.24), 0.44 * S, 0.4 * S));
  paintShape(cv, slateLight, 1, ellipse(u(-0.12), v(0.26), 0.27 * S, 0.29 * S));
  // wing bar stripes
  paintShape(cv, hex('#5d6f86'), 0.85, ellipse(u(-0.16), v(0.28), 0.18 * S, 0.045 * S));
  paintShape(cv, hex('#5d6f86'), 0.85, ellipse(u(-0.1), v(0.42), 0.15 * S, 0.04 * S));
  // head
  paintShape(cv, slate, 1, circle(u(-0.14), v(-0.3), 0.305 * S));
  paintShape(cv, teal, 0.72, circle(u(-0.19), v(-0.33), 0.16 * S));
  // beak (upper + lower hint)
  paintShape(cv, ink, 1, ellipse(u(0.25), v(-0.27), 0.185 * S, 0.11 * S));
  paintShape(cv, pink, 1, ellipse(u(0.25), v(-0.27), 0.16 * S, 0.085 * S));
  // cere
  paintShape(cv, cere, 1, ellipse(u(0.15), v(-0.35), 0.105 * S, 0.07 * S));
  // eye
  paintShape(cv, ink, 1, circle(u(-0.03), v(-0.35), 0.105 * S));
  paintShape(cv, white, 1, circle(u(-0.03), v(-0.35), 0.08 * S));
  paintShape(cv, dark, 1, circle(u(-0.01), v(-0.345), 0.05 * S));
  paintShape(cv, white, 1, circle(u(0.005), v(-0.36), 0.018 * S));
  // cheek blush
  paintShape(cv, hex('#ffb3aa'), 0.7, ellipse(u(0.08), v(-0.2), 0.075 * S, 0.045 * S));

  // Cream border for standard icon
  if (!maskable) {
    // nothing extra: rounded square already clips
  }
  return cv.buf;
}

function writeIcon(name, size, maskable) {
  const rgba = drawIcon(size, maskable);
  writeFileSync(resolve(outDir, name), encodePng(size, size, rgba));
  console.log(`wrote ${name} (${size}x${size})`);
}

writeIcon('icon-192.png', 192, false);
writeIcon('icon-512.png', 512, false);
writeIcon('icon-maskable-512.png', 512, true);
