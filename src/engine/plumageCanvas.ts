import * as THREE from 'three';
import { MORPHS } from '../data/breeds';
import type { MorphId } from '../state/types';

// Procedural 256x256 plumage painter. One shared texture per morph + variant keeps GPU memory small.
// Painted at spawn: base coat, wing bars / checker / T-pattern / pied / grizzle / fancy masks,
// iridescent neck sheen stripes, eye iris ring and beak cere details.

function rngFromSeed(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintPlumageCanvas(morph: MorphId, variant = 0): HTMLCanvasElement {
  const def = MORPHS[morph] ?? MORPHS.blue_bar;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rng = rngFromSeed(1000 + variant * 97 + morph.length * 13);

  // Base coat with a soft top-lit gradient.
  const baseGrad = ctx.createLinearGradient(0, 0, 0, 256);
  baseGrad.addColorStop(0, def.base);
  baseGrad.addColorStop(0.55, def.wing);
  baseGrad.addColorStop(1, def.base);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 256, 256);

  // Soft feather scallops on the body.
  ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const r = 6 + rng() * 9;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(30,30,45,0.10)';
    ctx.beginPath();
    ctx.arc(x, y, r, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // Wing / back panel (central rounded area of the sphere UV).
  ctx.save();
  roundRect(ctx, 24, 82, 208, 138, 40);
  ctx.clip();
  ctx.fillStyle = def.wing;
  ctx.fillRect(16, 76, 224, 150);

  const bar = def.bar;
  switch (morph) {
    case 'blue_bar':
    case 'red_bar':
    case 'ash_red':
    case 'lavender_bar': {
      ctx.fillStyle = bar;
      roundRect(ctx, 22, 128, 212, 17, 8);
      ctx.fill();
      roundRect(ctx, 30, 164, 196, 15, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(24, 127, 206, 3);
      ctx.fillRect(32, 163, 190, 3);
      if (morph === 'ash_red') {
        ctx.fillStyle = 'rgba(190,155,220,0.18)';
        ctx.fillRect(16, 190, 224, 22);
      }
      if (morph === 'red_bar') {
        ctx.fillStyle = 'rgba(255,220,200,0.16)';
        for (let i = 0; i < 18; i++) ctx.fillRect(30 + i * 11, 106 + (i % 2) * 6, 5, 12);
      }
      break;
    }
    case 'checker':
    case 'bronze_check': {
      const size = 19;
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 13; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? bar : 'rgba(240,244,250,0.86)';
          ctx.fillRect(14 + col * size, 84 + row * size, size, size);
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.fillRect(16, 84, 224, 5);
      break;
    }
    case 't_pattern': {
      ctx.fillStyle = bar;
      roundRect(ctx, 22, 124, 212, 16, 7);
      ctx.fill();
      roundRect(ctx, 30, 160, 196, 18, 8);
      ctx.fill();
      // T vertical stem
      roundRect(ctx, 108, 84, 40, 136, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(114, 92, 4, 116);
      break;
    }
    case 'grizzle': {
      for (let i = 0; i < 520; i++) {
        const x = 20 + rng() * 216;
        const y = 82 + rng() * 138;
        ctx.fillStyle = rng() > 0.5 ? 'rgba(45,53,67,0.6)' : 'rgba(248,246,238,0.65)';
        ctx.beginPath();
        ctx.ellipse(x, y, 2 + rng() * 2.2, 1.4 + rng() * 2, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      roundRect(ctx, 36, 100, 180, 12, 6);
      ctx.fill();
      break;
    }
    case 'pied': {
      ctx.fillStyle = '#f2ece2';
      const blobs: Array<[number, number, number]> = [
        [66, 120, 38], [192, 110, 34], [128, 168, 42], [44, 184, 28], [226, 172, 26], [144, 96, 28],
      ];
      for (const [bx, by, br] of blobs) {
        ctx.beginPath();
        ctx.ellipse(bx, by + variant * 2, br * 1.15, br * 0.85, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = bar;
      roundRect(ctx, 82, 138, 62, 12, 6);
      ctx.fill();
      roundRect(ctx, 116, 112, 68, 11, 5);
      ctx.fill();
      break;
    }
    case 'solid_white': {
      ctx.fillStyle = 'rgba(221,213,200,0.55)';
      for (let i = 0; i < 52; i++) {
        ctx.beginPath();
        ctx.arc(30 + rng() * 196, 92 + rng() * 122, 8 + rng() * 8, 0.15, Math.PI * 0.85);
        ctx.strokeStyle = 'rgba(210,201,188,0.6)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      roundRect(ctx, 50, 100, 156, 18, 9);
      ctx.fill();
      break;
    }
    case 'fantail': {
      ctx.fillStyle = '#fbf8f2';
      ctx.fillRect(16, 76, 224, 150);
      for (let i = 0; i < 10; i++) {
        ctx.strokeStyle = 'rgba(190,180,170,0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(30 + i * 22, 92, 28, 0.2, Math.PI * 0.9);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(214,197,186,0.45)';
      roundRect(ctx, 58, 148, 140, 22, 11);
      ctx.fill();
      break;
    }
    case 'jacobin': {
      ctx.fillStyle = '#fdfbf6';
      ctx.fillRect(16, 76, 224, 150);
      ctx.fillStyle = 'rgba(193,184,211,0.55)';
      roundRect(ctx, 38, 92, 180, 20, 10);
      ctx.fill();
      roundRect(ctx, 62, 150, 132, 16, 8);
      ctx.fill();
      break;
    }
    case 'frillback': {
      for (let i = 0; i < 42; i++) {
        ctx.strokeStyle = i % 3 === 0 ? '#d6b37f' : '#fff8ea';
        ctx.lineWidth = 5;
        ctx.beginPath();
        const cx = 28 + (i % 9) * 25;
        const cy = 92 + Math.floor(i / 9) * 30;
        ctx.arc(cx, cy, 17, 0.1 + rng() * 0.4, Math.PI * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(176,140,95,0.35)';
      roundRect(ctx, 40, 162, 176, 14, 7);
      ctx.fill();
      break;
    }
    case 'lahore': {
      ctx.fillStyle = '#fbf5ea';
      ctx.fillRect(16, 76, 224, 150);
      ctx.fillStyle = bar;
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 2; r++) {
          roundRect(ctx, 34 + c * 48, 118 + r * 34, 38, 20, 7);
          ctx.fill();
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(24, 106, 208, 5);
      break;
    }
    case 'archangel': {
      ctx.fillStyle = '#aa9a75';
      ctx.fillRect(16, 76, 224, 150);
      ctx.fillStyle = '#393840';
      for (let r = 0; r < 3; r++) {
        roundRect(ctx, 28, 118 + r * 28, 200, 13, 6);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(214,177,94,0.75)';
      for (let i = 0; i < 8; i++) {
        roundRect(ctx, 36 + i * 24, 96, 16, 8, 4);
        ctx.fill();
      }
      break;
    }
    case 'king': {
      ctx.fillStyle = '#f1eff2';
      ctx.fillRect(16, 76, 224, 150);
      ctx.fillStyle = bar;
      roundRect(ctx, 24, 122, 208, 22, 10);
      ctx.fill();
      roundRect(ctx, 28, 168, 200, 18, 9);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(26, 121, 204, 4);
      ctx.fillRect(30, 167, 196, 4);
      break;
    }
    case 'oriental_frill': {
      for (let i = 0; i < 36; i++) {
        ctx.strokeStyle = i % 3 === 0 ? '#d9c8b4' : '#fffaf2';
        ctx.lineWidth = 5;
        ctx.beginPath();
        const cx = 28 + (i % 9) * 25;
        const cy = 96 + Math.floor(i / 9) * 36;
        ctx.arc(cx, cy, 19, 0.1 + rng() * 0.4, Math.PI * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(190,177,210,0.4)';
      roundRect(ctx, 40, 100, 176, 18, 9);
      ctx.fill();
      break;
    }
    default:
      break;
  }

  // Feather quill shadows inside wing panel.
  ctx.strokeStyle = 'rgba(40,35,45,0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(46 + i * 40, 86);
    ctx.quadraticCurveTo(60 + i * 40, 150, 38 + i * 44, 216);
    ctx.stroke();
  }
  ctx.restore();

  // Wing panel rim highlight / soft ink edge.
  ctx.strokeStyle = 'rgba(51,38,31,0.28)';
  ctx.lineWidth = 3;
  roundRect(ctx, 24, 82, 208, 138, 40);
  ctx.stroke();

  // Iridescent neck sheen stripes across the top (neck/upper back area on the sphere UV).
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(128, 34, 92, 42, 0, 0, Math.PI * 2);
  ctx.clip();
  const sheenColors = morph === 'solid_white' ? ['rgba(150,220,200,0.28)', 'rgba(200,170,230,0.2)'] : ['rgba(52,190,158,0.72)', 'rgba(150,104,220,0.56)'];
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = sheenColors[i % 2];
    ctx.globalAlpha = 0.55 + (i % 2) * 0.2;
    ctx.beginPath();
    const sx = 44 + i * 30 + variant * 2;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx + 16, 0);
    ctx.lineTo(sx + 30, 78);
    ctx.lineTo(sx + 14, 78);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // bright sheen glint
  ctx.fillStyle = 'rgba(255,255,255,0.26)';
  ctx.beginPath();
  ctx.ellipse(108, 24, 26, 7, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Soft belly light wash at the bottom.
  const belly = ctx.createLinearGradient(0, 206, 0, 256);
  belly.addColorStop(0, 'rgba(255,255,255,0)');
  belly.addColorStop(1, 'rgba(255,250,240,0.38)');
  ctx.fillStyle = belly;
  ctx.fillRect(0, 206, 256, 50);

  return canvas;
}

function paintNeckCanvas(morph: MorphId): HTMLCanvasElement {
  const def = MORPHS[morph] ?? MORPHS.blue_bar;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const base = ctx.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, def.base);
  base.addColorStop(0.5, def.wing);
  base.addColorStop(1, def.base);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  // Iridescent sheen stripes (green + purple) typical of pigeon neck feathers.
  const green = def.id === 'solid_white' ? 'rgba(140,220,198,0.45)' : 'rgba(48,188,154,0.88)';
  const purple = def.id === 'solid_white' ? 'rgba(203,172,232,0.4)' : 'rgba(142,103,215,0.76)';
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 8; col++) {
      const x = col * 34 + (row % 2) * 17;
      const y = 22 + row * 46;
      ctx.fillStyle = (row + col) % 2 === 0 ? green : purple;
      ctx.globalAlpha = 0.74;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 22, y - 15 + (col % 2) * 4, x + 32, y + 4);
      ctx.quadraticCurveTo(x + 22, y + 26, x + 2, y + 34);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // top/bottom base fade so the collar blends into the adult body
  const fadeTop = ctx.createLinearGradient(0, 0, 0, 44);
  fadeTop.addColorStop(0, def.base);
  fadeTop.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fadeTop;
  ctx.fillRect(0, 0, 256, 44);
  return canvas;
}

function paintEyeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f7f2e8';
  ctx.fillRect(0, 0, 64, 64);
  // Pupil
  ctx.fillStyle = '#1f1c24';
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.fill();
  // Iris ring (warm orange / amber ring, readable in cel style)
  const ring = ctx.createRadialGradient(32, 32, 8, 32, 32, 26);
  ring.addColorStop(0, '#ffb347');
  ring.addColorStop(0.45, '#f58a3c');
  ring.addColorStop(0.8, '#d3602f');
  ring.addColorStop(1, '#7d3422');
  ctx.strokeStyle = ring;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(32, 32, 19, 0, Math.PI * 2);
  ctx.stroke();
  // Pupil center
  ctx.fillStyle = '#19161e';
  ctx.beginPath();
  ctx.arc(32, 32, 10, 0, Math.PI * 2);
  ctx.fill();
  // Glint
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(25, 23, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(40, 39, 2.4, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

function paintCereCanvas(color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 64, 64);
  // bumpy cere spots
  const spots = [
    [14, 20, 6], [28, 14, 5], [42, 20, 6], [50, 34, 5], [34, 32, 7], [18, 40, 5], [46, 48, 5], [26, 50, 6], [8, 52, 4],
  ];
  for (const [x, y, r] of spots) {
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,35,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  return canvas;
}

// ---- Cached textures ---------------------------------------------------------------

const plumageCache = new Map<string, THREE.CanvasTexture>();
const neckCache = new Map<string, THREE.CanvasTexture>();
let eyeCache: THREE.CanvasTexture | null = null;
const cereCache = new Map<string, THREE.CanvasTexture>();

function makeTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/** 256x256 painted plumage texture for the given morph and variant (0..2). */
export function plumageTexture(morph: MorphId, variant = 0): THREE.CanvasTexture {
  const key = `${morph}:${variant % 3}`;
  let tex = plumageCache.get(key);
  if (!tex) {
    tex = makeTexture(paintPlumageCanvas(morph, variant % 3));
    plumageCache.set(key, tex);
  }
  return tex;
}

/** 256x256 iridescent neck/head sheen texture. */
export function neckTexture(morph: MorphId): THREE.CanvasTexture {
  let tex = neckCache.get(morph);
  if (!tex) {
    tex = makeTexture(paintNeckCanvas(morph), true);
    neckCache.set(morph, tex);
  }
  return tex;
}

/** 64x64 eye texture with amber iris ring, pupil, and glint. */
export function eyeTexture(): THREE.CanvasTexture {
  if (!eyeCache) eyeCache = makeTexture(paintEyeCanvas());
  return eyeCache;
}

/** 64x64 bumpy cere + beak texture. */
export function cereTexture(color = '#f6e3da'): THREE.CanvasTexture {
  let tex = cereCache.get(color);
  if (!tex) {
    tex = makeTexture(paintCereCanvas(color));
    cereCache.set(color, tex);
  }
  return tex;
}

/** For QA / canvas previews: get the raw 256x256 plumage canvas. */
export function plumageCanvasFor(morph: MorphId, variant = 0): HTMLCanvasElement {
  return paintPlumageCanvas(morph, variant);
}

/** Colored vet wrap canvas (teal stars / berry stripes / sunshine yellow). */
const wrapCache = new Map<string, THREE.CanvasTexture>();
export function wrapTexture(styleId: string): THREE.CanvasTexture {
  let tex = wrapCache.get(styleId);
  if (tex) return tex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  if (styleId === 'berry_stripes') {
    ctx.fillStyle = '#f8e6ec';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = -128; i < 256; i += 26) {
      ctx.strokeStyle = '#e8578a';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
    }
  } else if (styleId === 'sunshine_yellow') {
    ctx.fillStyle = '#ffd447';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = -128; i < 256; i += 30) {
      ctx.strokeStyle = '#ff9b3d';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff6c8';
    for (let y = 16; y < 128; y += 32) for (let x = 14; x < 128; x += 32) ctx.fillRect(x, y, 6, 6);
  } else {
    ctx.fillStyle = '#46b9a8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#f5efe0';
    for (let y = 0; y < 128; y += 32) {
      for (let x = 0; x < 128; x += 32) {
        drawStar(ctx, x + 16 + ((y / 32) % 2) * 16, y + 16, 5, 4, 6, 2.4);
      }
    }
  }
  ctx.strokeStyle = 'rgba(51,38,31,0.28)';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, 128, 128);
  tex = makeTexture(canvas, true);
  wrapCache.set(styleId, tex);
  return tex;
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, points: number, inner: number, outer: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  void r;
}
