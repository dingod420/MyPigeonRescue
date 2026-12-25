import * as THREE from 'three';
import { getCatalogItem } from '../data/catalog';
import { itemWorldCenter } from '../state/grid';
import type { LoosePropKind, PlacedItem } from '../state/types';
import { MeshBuilder, P } from './meshBuilder';

const C = {
  wood: 0xc98d5c, woodDark: 0x9c6a44, woodLight: 0xe2b385,
  cream: 0xfff3df, white: 0xfffbf4, paper: 0xffe9d2,
  coral: 0xff8066, coralDeep: 0xe86750, yellow: 0xffd166, gold: 0xffbd45,
  teal: 0x45b6a5, tealDeep: 0x2f9789, sky: 0x8ecae6,
  water: 0x86d9ea, waterDeep: 0x58bfd8, leaf: 0x6fbf73, leafDeep: 0x3f9460,
  cardboard: 0xcaa072, cardboardDark: 0xa67e55, dark: 0x4a362c,
  pink: 0xff9fc0, purple: 0xb9a4e8, stone: 0xe9e1d4, gray: 0xd8d2c6,
  pvc: 0xf7f4ee, seagrass: 0xd9b778, seagrassDark: 0xb38f5c, iron: 0x5f6672,
};

function flatPlane(b: MeshBuilder, w: number, d: number, color: number, x: number, y: number, z: number): void {
  b.add(P.plane(w, d), color, { pos: [x, y, z], rot: [-Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
}

function buildRamp(b: MeshBuilder, w: number, d: number): void {
  const slope = Math.atan2(0.24, 0.92);
  b.add(P.box(w - 0.18, 0.08, 1.0), C.woodLight, { pos: [0, 0.19, 0], rot: [-slope, 0, 0], outline: 0.05 });
  for (let i = 0; i < 4; i++) {
    b.add(P.box(w - 0.26, 0.035, 0.06), C.wood, { pos: [0, 0.24 + i * 0.05, -0.32 + i * 0.2], rot: [-slope, 0, 0], noOutline: true });
  }
  for (const sx of [-1, 1]) {
    b.add(P.box(0.09, 0.14, 1.04), C.wood, { pos: [sx * (w / 2 - 0.08), 0.22, 0], rot: [-slope, 0, 0], outline: 0.05 });
  }
}

function buildPaddedRamp(b: MeshBuilder, w: number, d: number): void {
  // 0.0 -> 0.45 carpeted low ramp: three soft steps along depth.
  for (let i = 0; i < 3; i++) {
    const h = 0.15 * (i + 1);
    b.add(P.box(w - 0.14, h, 0.58), i % 2 ? 0x6fb3a4 : 0x8ccab9, { pos: [0, h / 2, -d / 2 + 0.3 + i * 0.6], outline: 0.05 });
  }
}

function buildCarpetStairs(b: MeshBuilder, w: number, d: number): void {
  // 0.45 -> 1.35 hop-step staircase with grippy treads.
  const rises = [0.45, 0.75, 1.05, 1.35];
  for (let i = 0; i < rises.length; i++) {
    const h = rises[i];
    b.add(P.box(w - 0.14, h, 0.46), i % 2 ? 0xd9b38a : 0xc99a6f, { pos: [0, h / 2, -d / 2 + 0.26 + i * 0.5], outline: 0.05 });
    b.add(P.box(w - 0.22, 0.045, 0.46), 0x7a5a44, { pos: [0, h + 0.02, -d / 2 + 0.26 + i * 0.5], noOutline: true });
  }
}

function buildSwitchback(b: MeshBuilder, w: number, d: number): void {
  // 2x2 zigzag deck: low flight on the left, landing, upper flight on the right (0 -> 0.45 -> 1.35).
  const steps = [0.45, 0.75, 1.05, 1.35];
  for (let i = 0; i < steps.length; i++) {
    const h = steps[i];
    const z = -d / 2 + 0.28 + i * 0.48;
    b.add(P.box(w / 2 - 0.14, h, 0.42), 0x9a7550, { pos: [-w / 4 + 0.03, h / 2, z], outline: 0.05 });
  }
  b.add(P.box(w - 0.16, 0.1, 0.5), 0xc79a6b, { pos: [0, 1.36, d / 2 - 0.26], outline: 0.05 });
  for (let i = 0; i < steps.length; i++) {
    const h = steps[i];
    const z = d / 2 - 0.26 - i * 0.44;
    b.add(P.box(w / 2 - 0.14, h, 0.4), 0xb58456, { pos: [w / 4 - 0.03, h / 2, z], outline: 0.05 });
  }
}

function buildSkyBridge(b: MeshBuilder, w: number, d: number): void {
  // Suspended flat slat bridge at 1.35 with rope rails (links shelves up toward 2.2).
  const deckY = 1.35;
  for (let i = 0; i < 6; i++) {
    b.add(P.box(w - 0.2, 0.06, 0.24), i % 2 ? 0xd8b083 : 0xc79d70, { pos: [0, deckY, -d / 2 + 0.2 + i * 0.3], outline: 0.045 });
  }
  for (const sx of [-1, 1]) {
    b.add(P.cyl(0.035, 0.035, d - 0.1, 6), 0x8a6a4e, { pos: [sx * (w / 2 - 0.08), deckY + 0.42, 0], rot: [Math.PI / 2, 0, 0], noOutline: true });
    for (const sz of [-1, 1]) {
      b.add(P.cyl(0.04, 0.04, 0.5, 6), 0x8a6a4e, { pos: [sx * (w / 2 - 0.08), deckY + 0.24, sz * (d / 2 - 0.08)], noOutline: true });
    }
  }
}

function buildBalancePlank(b: MeshBuilder, w: number, d: number): void {
  // Soft seesaw plank on a small fulcrum, tilted gently.
  b.add(P.cyl(0.12, 0.16, 0.22, 10), 0x8a6a4e, { pos: [0, 0.11, 0], outline: 0.05 });
  b.add(P.box(w - 0.26, 0.08, d - 0.2), 0xd9b382, { pos: [0, 0.28, 0], rot: [0.1, 0, 0.04], outline: 0.055 });
}

function buildStumpHoppers(b: MeshBuilder, w: number, d: number): void {
  // Three staggered natural wood discs for bounce hops.
  const discs: Array<[number, number, number]> = [[-0.08, -d / 2 + 0.32, 0.2], [0.1, 0, 0.32], [-0.06, d / 2 - 0.32, 0.14]];
  for (const [x, z, h] of discs) {
    b.add(P.cyl(0.32, 0.36, h, 12), 0xb98b5e, { pos: [x, h / 2, z], outline: 0.05 });
    b.add(P.cyl(0.28, 0.28, 0.05, 12), 0x8a6a4e, { pos: [x, h + 0.02, z], noOutline: true });
  }
  void w;
}

function buildSeedBar(b: MeshBuilder, w: number, d: number): void {
  // Carousel seed bar: low wooden counter with three seed jars and millet sprays.
  b.add(P.box(w - 0.3, 0.34, d - 0.4), 0xc79a6b, { pos: [0, 0.2, 0], outline: 0.055 });
  b.add(P.box(w - 0.18, 0.06, d - 0.28), 0xe8cfa9, { pos: [0, 0.4, 0], noOutline: true });
  const jars: Array<[number, number]> = [[-w / 2 + 0.42, 0xf2c14e], [0, 0xe07a5f], [w / 2 - 0.42, 0x8fb37a]];
  for (const [x, col] of jars) {
    b.add(P.cyl(0.17, 0.17, 0.3, 10), 0xbfe3e0, { pos: [x, 0.58, 0], outline: 0.05 });
    b.add(P.sph(0.14, 8, 6), col, { pos: [x, 0.5, 0], noOutline: true });
    b.add(P.cyl(0.19, 0.19, 0.05, 10), 0xd9b382, { pos: [x, 0.75, 0], outline: 0.05 });
  }
}

function buildOrnamentMobile(b: MeshBuilder, w: number, d: number): void {
  // Hanging ornament mobile: top bar on a hook, three hanging chimes at different heights.
  void w; void d;
  const top = 2.2;
  b.add(P.cyl(0.025, 0.025, 0.6, 6), 0x6b5a4e, { pos: [0, top - 0.28, 0], noOutline: true });
  b.add(P.cyl(0.03, 0.03, 0.9, 6), 0x8a6a4e, { pos: [0, top - 0.58, 0], rot: [0, 0, Math.PI / 2], outline: 0.05 });
  const drops: Array<[number, number, number, number]> = [[-0.38, 0.42, 0xf2c14e, 0.11], [0, 0.6, 0xe8dcc8, 0.13], [0.38, 0.34, 0xe07a5f, 0.1]];
  for (const [x, len, col, r] of drops) {
    b.add(P.cyl(0.012, 0.012, len, 5), 0x8a6a4e, { pos: [x, top - 0.6 - len / 2, 0], noOutline: true });
    b.add(P.sph(r, 10, 8), col, { pos: [x, top - 0.62 - len, 0], outline: 0.05 });
    b.add(P.torus(r * 0.55, 0.025, 5, 12), 0xfff3d6, { pos: [x, top - 0.62 - len + r + 0.06, 0], rot: [Math.PI / 2, 0, 0], noOutline: true });
  }
}

function buildFauxTree(b: MeshBuilder, w: number, d: number): void {
  // Safe fake olive tree: pot, trunk, three flat leafy canopies and tiny warm lights.
  void w; void d;
  b.add(P.cyl(0.44, 0.34, 0.4, 12), 0xd9a066, { pos: [0, 0.2, 0], outline: 0.055 });
  b.add(P.cyl(0.16, 0.18, 1.2, 8), 0x8a6a4e, { pos: [0, 0.95, 0], outline: 0.05 });
  b.add(P.sph(0.62, 12, 8), 0x6f9e6a, { pos: [0, 1.62, 0], outline: 0.055 });
  b.add(P.sph(0.42, 10, 7), 0x86b27c, { pos: [-0.42, 1.32, 0.12], outline: 0.05 });
  b.add(P.sph(0.38, 10, 7), 0x5f8d5c, { pos: [0.44, 1.94, -0.1], outline: 0.05 });
  for (const [x, y, z] of [[-0.3, 1.78, 0.42], [0.36, 1.5, 0.34], [0.05, 2.14, 0.2], [-0.46, 2.1, -0.16], [0.52, 1.78, -0.36]] as Array<[number, number, number]>) {
    b.add(P.sph(0.055, 6, 5), 0xffe08a, { pos: [x, y, z], noOutline: true });
  }
}

function buildCardboardCastle(b: MeshBuilder, w: number, d: number): void {
  // Cardboard castle keep: boxy keep, two crenellated towers, a tunnel gate and a little drawbridge.
  const bw = w - 0.3;
  const bd = d - 0.3;
  b.add(P.box(bw, 0.86, bd - 0.2), 0xd7ae7d, { pos: [0, 0.43, 0], outline: 0.055 });
  for (const sx of [-1, 1]) {
    const tx = sx * (bw / 2 - 0.22);
    const tz = -bd / 2 + 0.24;
    b.add(P.cyl(0.32, 0.34, 1.4, 12), 0xe2bb8a, { pos: [tx, 0.7, tz], outline: 0.055 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      b.add(P.box(0.16, 0.16, 0.16), 0xc79a6b, { pos: [tx + Math.cos(a) * 0.22, 1.44, tz + Math.sin(a) * 0.22], outline: 0.045 });
    }
    // Pencil-drawn flag
    b.add(P.cyl(0.02, 0.02, 0.42, 5), 0x8a6a4e, { pos: [tx, 1.72, tz], noOutline: true });
    b.add(P.box(0.24, 0.14, 0.03), sx < 0 ? 0xe07a5f : 0x6fb3a4, { pos: [tx + 0.13, 1.84, tz], noOutline: true });
  }
  // Tunnel gate arch (dark opening) and ramp drawbridge out to the front.
  b.add(P.box(0.62, 0.62, 0.05), 0x4a3b33, { pos: [0, 0.36, bd / 2 - 0.11], kind: 'flat', noOutline: true });
  b.add(P.torus(0.33, 0.07, 6, 14), 0xc79a6b, { pos: [0, 0.66, bd / 2 - 0.1], outline: 0.045 });
  b.add(P.box(0.62, 0.07, 0.6), 0xe2bb8a, { pos: [0, 0.12, bd / 2 + 0.12], rot: [0.22, 0, 0], outline: 0.05 });
}

function buildLoftBox(b: MeshBuilder, w: number, d: number): void {
  // Elevated flat-roofed hideout box: one bird naps inside, another loafs on top.
  const bw = w - 0.2;
  const bd = d - 0.2;
  b.add(P.box(bw, 0.08, bd), 0xb58456, { pos: [0, 0.16, 0], outline: 0.05 });
  for (const sx of [-1, 1]) b.add(P.box(0.09, 1.1, bd), 0xc79a6b, { pos: [sx * (bw / 2 - 0.05), 0.68, 0], outline: 0.05 });
  b.add(P.box(bw, 0.09, bd), 0xd8b083, { pos: [0, 1.3, 0], outline: 0.055 });
  b.add(P.box(bw - 0.2, 0.72, 0.04), 0x5a4636, { pos: [0, 0.56, bd / 2 - 0.06], kind: 'flat', noOutline: true });
  b.add(P.box(bw + 0.08, 0.09, 0.1), 0x8a6a4e, { pos: [0, 1.39, -bd / 2 + 0.04], noOutline: true });
}

function buildCylinder(b: MeshBuilder, _w: number, _d: number): void {
  const c = 0x8fd0c8;
  b.add(P.cyl(0.26, 0.26, 1.42, 14), c, { pos: [0, 0.29, 0], rot: [0, 0, Math.PI / 2], outline: 0.06 });
  b.add(P.cyl(0.3, 0.3, 0.08, 14), C.yellow, { pos: [-0.72, 0.29, 0], rot: [0, 0, Math.PI / 2] });
  b.add(P.cyl(0.3, 0.3, 0.08, 14), C.yellow, { pos: [0.72, 0.29, 0], rot: [0, 0, Math.PI / 2] });
  for (const x of [-0.4, -0.1, 0.2, 0.48]) {
    b.add(P.cyl(0.075, 0.075, 0.03, 10), C.dark, { pos: [x, 0.31, 0.255], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
    b.add(P.cyl(0.075, 0.075, 0.03, 10), C.dark, { pos: [x, 0.51, -0.05], rot: [1.1, 0, 0], kind: 'flat', noOutline: true });
  }
  for (let i = 0; i < 5; i++) {
    b.add(P.sph(0.035, 6, 5), C.gold, { pos: [-0.4 + i * 0.2, 0.035, 0.42 + (i % 2) * 0.1], noOutline: true });
  }
}

function buildSnuffleMat(b: MeshBuilder, w: number, d: number): void {
  b.add(P.box(w - 0.2, 0.06, d - 0.2), C.teal, { pos: [0, 0.035, 0], outline: 0.05 });
  b.add(P.box(w - 0.34, 0.03, 0.08), C.cream, { pos: [0, 0.075, -d / 2 + 0.34], noOutline: true });
  b.add(P.box(w - 0.34, 0.03, 0.08), C.cream, { pos: [0, 0.075, d / 2 - 0.34], noOutline: true });
  const cols = [C.pink, C.cream, C.purple, C.yellow, C.paper];
  for (let i = 0; i < 12; i++) {
    const gx = -0.55 + (i % 4) * 0.37;
    const gz = -0.5 + Math.floor(i / 4) * 0.5;
    b.add(P.sph(0.085, 7, 5), cols[i % cols.length], { pos: [gx, 0.1, gz], scale: [1.2, 0.7, 1], noOutline: true });
  }
  b.add(P.box(w - 0.5, 0.025, 0.075), C.tealDeep, { pos: [0, 0.1, 0], noOutline: true });
}

function buildMilletBell(b: MeshBuilder, _w: number, _d: number): void {
  b.add(P.cyl(0.34, 0.4, 0.1, 12), C.wood, { pos: [0, 0.05, 0], outline: 0.05 });
  b.add(P.cyl(0.055, 0.07, 1.25, 10), C.woodLight, { pos: [0, 0.68, 0], outline: 0.05 });
  b.add(P.box(0.82, 0.075, 0.085), C.woodLight, { pos: [0, 1.28, 0], outline: 0.05 });
  b.add(P.sph(0.075, 8, 6), C.coral, { pos: [0, 1.36, 0] });
  b.add(P.cyl(0.022, 0.022, 0.34, 6), C.cream, { pos: [0.24, 1.09, 0], noOutline: true });
  for (let i = 0; i < 5; i++) {
    const r = 0.15 - i * 0.022;
    b.add(P.sph(r, 8, 6), i % 2 ? C.gold : C.yellow, { pos: [0.24 + Math.sin(i * 1.3) * 0.035, 0.92 - i * 0.115, Math.cos(i * 1.1) * 0.03], scale: [1, 1.15, 1], noOutline: i > 0 });
  }
  b.add(P.box(0.3, 0.06, 0.3), C.wood, { pos: [-0.28, 0.03, 0.1], noOutline: true });
}

function buildPlinko(b: MeshBuilder, w: number, d: number): void {
  const bw = w - 0.3;
  const bd = d - 0.35;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(P.box(0.09, 0.62, 0.09), C.wood, { pos: [sx * (bw / 2 - 0.06), 0.31, sz * (bd / 2 - 0.06)], outline: 0.05 });
  }
  b.add(P.box(bw, 0.09, bd), C.woodLight, { pos: [0, 0.66, 0], rot: [0.16, 0, 0], outline: 0.055 });
  b.add(P.box(bw - 0.1, 0.04, bd - 0.1), C.cream, { pos: [0, 0.705, -0.01], rot: [0.16, 0, 0], noOutline: true });
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const px = -bw / 2 + 0.22 + c * ((bw - 0.44) / 4) + (r % 2 ? 0.12 : 0);
      const pz = -bd / 2 + 0.25 + r * 0.26;
      const py = 0.74 - pz * 0.16;
      b.add(P.cyl(0.055, 0.055, 0.08, 8), r % 2 ? C.coral : C.teal, { pos: [Math.min(px, bw / 2 - 0.14), py, pz], noOutline: true });
    }
  }
  b.add(P.box(bw, 0.12, 0.1), C.wood, { pos: [0, 0.36, bd / 2 - 0.08], outline: 0.05 });
  b.add(P.box(0.05, 0.2, bd - 0.2), C.wood, { pos: [-bw / 2 + 0.03, 0.44, 0], outline: 0.04 });
  b.add(P.box(0.05, 0.2, bd - 0.2), C.wood, { pos: [bw / 2 - 0.03, 0.44, 0], outline: 0.04 });
}

function buildSplashPan(b: MeshBuilder, w: number, d: number): void {
  const pw = w - 0.22;
  const pd = d - 0.22;
  b.add(P.box(pw, 0.11, pd), 0xf2e6d2, { pos: [0, 0.06, 0], outline: 0.05 });
  b.add(P.box(pw - 0.16, 0.035, pd - 0.16), C.water, { pos: [0, 0.125, 0], kind: 'glass', noOutline: true });
  for (const s of [-1, 1]) {
    b.add(P.box(pw + 0.02, 0.15, 0.1), C.teal, { pos: [0, 0.11, s * (pd / 2 - 0.03)], outline: 0.05 });
    b.add(P.box(0.1, 0.15, pd + 0.02), C.teal, { pos: [s * (pw / 2 - 0.03), 0.11, 0], outline: 0.05 });
  }
  // Tiny rubber duck friend
  b.add(P.sph(0.115, 10, 8), C.yellow, { pos: [-pw * 0.22, 0.22, -pd * 0.18], scale: [1.15, 0.9, 1], outline: 0.06 });
  b.add(P.sph(0.075, 8, 6), C.yellow, { pos: [-pw * 0.22 + 0.07, 0.32, -pd * 0.18], outline: 0.05 });
  b.add(P.cone(0.035, 0.09, 6), C.coralDeep, { pos: [-pw * 0.22 + 0.16, 0.31, -pd * 0.18], rot: [0, 0, -Math.PI / 2], noOutline: true });
  b.add(P.sph(0.022, 6, 5), C.dark, { pos: [-pw * 0.22 + 0.12, 0.345, -pd * 0.18 + 0.055], kind: 'flat', noOutline: true });
  b.add(P.sph(0.022, 6, 5), C.dark, { pos: [-pw * 0.22 + 0.12, 0.345, -pd * 0.18 - 0.055], kind: 'flat', noOutline: true });
}

function buildBathTimePool(b: MeshBuilder, w: number, d: number): void {
  // v1.6: Bath Time! A 4-tile shallow pool: tiled deck, teal rim, clear water, a step, a rubber duck and a little flag.
  const pw = w - 0.12;
  const pd = d - 0.12;
  const rimH = 0.2;
  b.add(P.box(pw, 0.09, pd), 0xf2e6d2, { pos: [0, 0.045, 0], outline: 0.05 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(P.box(0.34, 0.022, 0.34), 0xbfe8e2, { pos: [sx * (pw / 2 - 0.19), 0.096, sz * (pd / 2 - 0.19)], noOutline: true });
  }
  // Teal pool rim with round corner posts
  for (const s of [-1, 1]) {
    b.add(P.box(pw - 0.24, rimH, 0.12), C.teal, { pos: [0, rimH / 2, s * (pd / 2 - 0.16)], outline: 0.05 });
    b.add(P.box(0.12, rimH, pd - 0.24), C.teal, { pos: [s * (pw / 2 - 0.16), rimH / 2, 0], outline: 0.05 });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(P.cyl(0.1, 0.1, rimH + 0.03, 10), C.tealDeep, { pos: [sx * (pw / 2 - 0.16), (rimH + 0.03) / 2, sz * (pd / 2 - 0.16)], outline: 0.05 });
  }
  // Shallow water + light shimmer
  const inner = pw - 0.56;
  b.add(P.box(inner, 0.03, inner), C.water, { pos: [0, 0.125, 0], kind: 'glass', noOutline: true });
  b.add(P.box(inner * 0.62, 0.02, inner * 0.3), 0xd9f6fb, { pos: [-inner * 0.12, 0.15, -inner * 0.16], kind: 'glass', noOutline: true });
  b.add(P.box(inner * 0.34, 0.02, inner * 0.2), 0xd9f6fb, { pos: [inner * 0.2, 0.15, inner * 0.2], kind: 'glass', noOutline: true });
  b.add(P.torus(0.22, 0.02, 5, 16), 0xffffff, { pos: [inner * 0.18, 0.152, 0.05], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
  b.add(P.torus(0.13, 0.016, 5, 14), 0xffffff, { pos: [-inner * 0.2, 0.152, 0.18], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
  // Little step for hopping in
  b.add(P.box(0.62, 0.08, 0.2), 0xf4e6d0, { pos: [pw * 0.22, 0.05, pd / 2 + 0.02], outline: 0.045 });
  // Rubber duck friend
  b.add(P.sph(0.115, 10, 8), C.yellow, { pos: [-inner * 0.26, 0.2, -inner * 0.24], scale: [1.15, 0.9, 1], outline: 0.06 });
  b.add(P.sph(0.075, 8, 6), C.yellow, { pos: [-inner * 0.26 + 0.07, 0.3, -inner * 0.24], outline: 0.05 });
  b.add(P.cone(0.035, 0.09, 6), C.coralDeep, { pos: [-inner * 0.26 + 0.16, 0.29, -inner * 0.24], rot: [0, 0, -Math.PI / 2], noOutline: true });
  b.add(P.sph(0.022, 6, 5), C.dark, { pos: [-inner * 0.26 + 0.12, 0.325, -inner * 0.24 + 0.055], kind: 'flat', noOutline: true });
  b.add(P.sph(0.022, 6, 5), C.dark, { pos: [-inner * 0.26 + 0.12, 0.325, -inner * 0.24 - 0.055], kind: 'flat', noOutline: true });
  // Floating lily pads
  const pads: Array<[number, number, number]> = [[inner * 0.26, -inner * 0.27, 1.0], [-inner * 0.05, inner * 0.26, 0.8], [inner * 0.1, -inner * 0.02, 0.65]];
  for (const [lx, lz, ls] of pads) {
    b.add(P.sph(0.11 * ls, 8, 5), C.leaf, { pos: [lx, 0.165, lz], scale: [1.25, 0.22, 0.95], noOutline: true });
  }
  // Little "Bath Time!" flag at the back-left corner
  const fx = -pw / 2 + 0.16;
  const fz = -pd / 2 + 0.17;
  b.add(P.cyl(0.028, 0.028, 0.72, 6), C.wood, { pos: [fx, 0.44, fz], outline: 0.04 });
  b.add(P.sph(0.05, 8, 6), C.gold, { pos: [fx, 0.82, fz], outline: 0.04 });
  b.add(P.box(0.36, 0.22, 0.035), C.coral, { pos: [fx + 0.2, 0.68, fz], outline: 0.045 });
  b.add(P.sph(0.045, 8, 6), 0xffffff, { pos: [fx + 0.2, 0.68, fz + 0.03], kind: 'flat', noOutline: true });
}

function buildDoubleSplash(b: MeshBuilder, w: number, d: number): void {
  const panW = (w - 0.3) / 2;
  const panD = d - 0.28;
  for (const sx of [-1, 1]) {
    const cx = sx * (panW / 2 + 0.05);
    b.add(P.box(panW, 0.12, panD), 0xf2e6d2, { pos: [cx, 0.065, 0], outline: 0.05 });
    b.add(P.box(panW - 0.14, 0.035, panD - 0.16), sx < 0 ? C.water : C.waterDeep, { pos: [cx, 0.135, 0], kind: 'glass', noOutline: true });
    for (const s of [-1, 1]) {
      b.add(P.box(panW + 0.02, 0.15, 0.09), sx < 0 ? C.teal : C.sky, { pos: [cx, 0.115, s * (panD / 2 - 0.03)], outline: 0.05 });
      b.add(P.box(0.09, 0.15, panD + 0.02), sx < 0 ? C.teal : C.sky, { pos: [cx + s * (panW / 2 - 0.03), 0.115, 0], outline: 0.05 });
    }
  }
  // Leafy garnish in the right pan
  for (let i = 0; i < 3; i++) {
    b.add(P.sph(0.13, 8, 6), i === 1 ? C.leafDeep : C.leaf, { pos: [panW / 2 + 0.08 + i * 0.11, 0.2, 0.18 - i * 0.14], scale: [1.1, 0.5, 0.85], noOutline: true });
  }
  b.add(P.sph(0.06, 7, 5), C.cream, { pos: [-panW / 2 - 0.08, 0.19, 0.16], noOutline: true });
}

function buildFountain(b: MeshBuilder, _w: number, _d: number, rainbow = false): void {
  const scale = rainbow ? 1.22 : 1;
  const ceramic = rainbow ? 0xfff4e6 : 0xf3e8da;
  b.add(P.cyl(0.82 * scale, 0.92 * scale, 0.24, 18), ceramic, { pos: [0, 0.12, 0], outline: 0.05 });
  b.add(P.cyl(0.86 * scale, 0.76 * scale, 0.22, 18), rainbow ? C.teal : C.sky, { pos: [0, 0.34, 0], outline: 0.05 });
  b.add(P.cyl(0.72 * scale, 0.72 * scale, 0.04, 18), C.water, { pos: [0, 0.46, 0], kind: 'glass', noOutline: true });
  b.add(P.cyl(0.16 * scale, 0.22 * scale, 0.42 * scale, 12), ceramic, { pos: [0, 0.64, 0], outline: 0.05 });
  b.add(P.cyl(0.42 * scale, 0.26 * scale, 0.16, 14), rainbow ? C.coral : 0xe8d6c2, { pos: [0, 0.9 * (rainbow ? 1.06 : 1), 0], outline: 0.05 });
  b.add(P.cyl(0.34 * scale, 0.34 * scale, 0.035, 14), C.waterDeep, { pos: [0, 0.985 * (rainbow ? 1.06 : 1), 0], kind: 'glass', noOutline: true });
  b.add(P.sph(0.12 * scale, 10, 8), rainbow ? C.gold : C.cream, { pos: [0, 1.12 * (rainbow ? 1.06 : 1), 0], outline: 0.05 });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4;
    b.add(P.cyl(0.022, 0.022, 0.36, 6), 0xbfeef6, { pos: [Math.cos(a) * 0.3 * scale, 0.78, Math.sin(a) * 0.3 * scale], kind: 'glass', noOutline: true });
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    b.add(P.sph(0.055, 6, 5), 0xffffff, { pos: [Math.cos(a) * 0.55, 0.12 + (i % 2) * 0.08, Math.sin(a) * 0.55], scale: [1, 0.5, 1], noOutline: true });
  }
  if (rainbow) {
    const cols = [C.coral, C.yellow, C.teal, C.purple];
    cols.forEach((col, i) => {
      const r = 0.62 + i * 0.13;
      b.add(P.torus(r, 0.04, 5, 16, Math.PI), col, { pos: [0, 0.62, 0], rot: [0, 0, 0], outline: 0, noOutline: true });
    });
    for (let i = 0; i < 4; i++) {
      b.add(P.sph(0.07, 6, 5), cols[i], { pos: [-0.5 + i * 0.33, 1.52, 0.12], noOutline: true });
    }
  }
}

function buildAFrameGym(b: MeshBuilder, _w: number, _d: number): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.add(P.cyl(0.055, 0.065, 1.34, 8), C.pvc, { pos: [sx * (0.56 + sz * 0.14), 0.62, sz * 0.46], rot: [sz * -0.14, 0, sx * 0.13], outline: 0.055 });
    }
  }
  b.add(P.cyl(0.06, 0.06, 1.5, 8), C.teal, { pos: [0, 1.22, 0], rot: [0, 0, Math.PI / 2], outline: 0.055 });
  b.add(P.cyl(0.06, 0.06, 1.15, 8), C.yellow, { pos: [0, 0.66, 0.5], rot: [0, 0, Math.PI / 2], outline: 0.05 });
  for (const sx of [-1, 1]) {
    b.add(P.sph(0.105, 8, 6), C.coral, { pos: [sx * 0.63, 1.22, 0], outline: 0.06 });
    b.add(P.cyl(0.02, 0.02, 0.62, 6), C.cream, { pos: [sx * 0.33, 0.92, 0], noOutline: true });
  }
  b.add(P.box(0.82, 0.075, 0.3), C.woodLight, { pos: [0, 0.6, 0], outline: 0.055 });
  b.add(P.box(0.64, 0.035, 0.22), C.teal, { pos: [0, 0.65, 0], noOutline: true });
  // Small ramp
  b.add(P.box(1.0, 0.06, 0.62), C.woodLight, { pos: [0, 0.16, 0.86], rot: [0.36, 0, 0], outline: 0.05 });
  b.add(P.sph(0.075, 8, 6), C.teal, { pos: [0.33, 1.22, 0.17], noOutline: true });
}

function buildBranchPerch(b: MeshBuilder, w: number, _d: number): void {
  const bw = w - 0.3;
  b.add(P.box(bw, 0.12, 0.55), C.wood, { pos: [0, 0.06, 0], outline: 0.05 });
  for (const sx of [-1, 1]) {
    b.add(P.cyl(0.065, 0.085, 0.52, 8), C.woodDark, { pos: [sx * (bw / 2 - 0.24), 0.34, 0], outline: 0.05 });
    b.add(P.sph(0.09, 8, 6), C.wood, { pos: [sx * (bw / 2 - 0.24), 0.61, 0], outline: 0.05 });
  }
  b.add(P.cyl(0.09, 0.1, bw - 0.08, 10), 0xad7f58, { pos: [0, 0.66, 0], rot: [0, 0, Math.PI / 2], outline: 0.055 });
  b.add(P.cyl(0.05, 0.065, 0.52, 7), 0xad7f58, { pos: [bw * 0.26, 0.83, 0.06], rot: [0, 0, -0.6], outline: 0.045 });
  b.add(P.sph(0.13, 8, 6), C.leaf, { pos: [bw * 0.33, 1.02, 0.08], scale: [1.3, 0.8, 1], outline: 0.05 });
  b.add(P.sph(0.1, 8, 6), C.leafDeep, { pos: [bw * 0.33 + 0.13, 0.98, 0.02], scale: [1.2, 0.75, 1], noOutline: true });
}

function buildSillSunbar(b: MeshBuilder, w: number, _d: number): void {
  const bw = w - 0.25;
  for (const sx of [-1, 1]) {
    b.add(P.box(0.14, 0.3, 0.44), C.wood, { pos: [sx * (bw / 2 - 0.12), 0.15, 0], outline: 0.05 });
  }
  b.add(P.box(bw, 0.13, 0.52), C.wood, { pos: [0, 0.35, 0], outline: 0.05 });
  b.add(P.box(bw - 0.12, 0.07, 0.42), C.yellow, { pos: [0, 0.45, 0], outline: 0.05 });
  b.add(P.sph(0.14, 8, 6), C.white, { pos: [-bw * 0.25, 0.49, 0], scale: [1.3, 0.45, 0.9], noOutline: true });
  b.add(P.sph(0.11, 8, 6), C.gold, { pos: [bw * 0.22, 0.37, 0.3], noOutline: true });
}

function buildRopeSwing(b: MeshBuilder, _w: number, _d: number): void {
  b.add(P.box(0.82, 0.1, 0.2), C.wood, { pos: [0, 0.05, 0], outline: 0.05 });
  b.add(P.box(0.2, 0.1, 0.82), C.wood, { pos: [0, 0.07, 0.08], outline: 0.05 });
  b.add(P.cyl(0.055, 0.07, 1.1, 10), C.woodLight, { pos: [0, 0.65, 0], outline: 0.05 });
  b.add(P.box(0.86, 0.07, 0.08), C.woodLight, { pos: [0, 1.23, 0], outline: 0.05 });
  for (const sx of [-1, 1]) {
    b.add(P.cyl(0.02, 0.02, 0.58, 6), C.cream, { pos: [sx * 0.21, 0.92, 0], noOutline: true });
    b.add(P.sph(0.05, 6, 5), C.coral, { pos: [sx * 0.21, 1.22, 0], outline: 0.05 });
  }
  b.add(P.torus(0.19, 0.05, 7, 18), C.coral, { pos: [0, 0.59, 0], outline: 0 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add(P.sph(0.032, 6, 5), C.cream, { pos: [Math.cos(a) * 0.19, 0.59 + Math.sin(a) * 0.19, 0.01], noOutline: true });
  }
}

function buildPlankSwing(b: MeshBuilder, w: number, _d: number): void {
  const bw = w - 0.25;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.add(P.cyl(0.055, 0.07, 1.24, 8), C.wood, { pos: [sx * (bw / 2 - 0.12), 0.6, sz * 0.28], rot: [sz * -0.23, 0, 0], outline: 0.05 });
    }
  }
  b.add(P.cyl(0.065, 0.065, bw, 8), C.woodLight, { pos: [0, 1.16, 0], rot: [0, 0, Math.PI / 2], outline: 0.055 });
  for (const sx of [-1, 1]) {
    b.add(P.cyl(0.02, 0.02, 0.56, 6), C.cream, { pos: [sx * 0.45, 0.87, 0], noOutline: true });
  }
  b.add(P.box(1.25, 0.08, 0.38), C.teal, { pos: [0, 0.57, 0], outline: 0.06 });
  b.add(P.box(1.12, 0.035, 0.28), C.cream, { pos: [0, 0.62, 0], noOutline: true });
}

function buildCubby(b: MeshBuilder, w: number, d: number): void {
  const bw = w - 0.18;
  const bd = d - 0.42;
  const bh = 0.94;
  b.add(P.box(bw, 0.09, bd), C.cardboardDark, { pos: [0, 0.05, 0], outline: 0.05 });
  b.add(P.box(bw, bh, 0.09), C.cardboard, { pos: [0, bh / 2 + 0.08, -bd / 2 + 0.04], outline: 0.055 });
  for (const sx of [-1, 1]) {
    b.add(P.box(0.09, bh, bd), C.cardboard, { pos: [sx * (bw / 2 - 0.04), bh / 2 + 0.08, 0], outline: 0.055 });
  }
  b.add(P.box(bw + 0.12, 0.1, bd + 0.12), 0xd7ae7d, { pos: [0, bh + 0.13, 0], outline: 0.055 });
  b.add(P.box(bw, 0.16, 0.08), C.cardboard, { pos: [0, bh - 0.01, bd / 2 - 0.04], outline: 0.05 });
  // Open front interior
  b.add(P.box(bw - 0.2, bh - 0.2, 0.035), C.dark, { pos: [0, bh / 2 + 0.02, bd / 2 - 0.075], kind: 'flat', noOutline: true });
  b.add(P.box(0.12, bh - 0.1, 0.04), 0x8f724f, { pos: [0, bh / 2 + 0.1, bd / 2 - 0.02], kind: 'flat', noOutline: true });
  b.add(P.box(bw * 0.5, 0.09, 0.02), 0xe8cfa9, { pos: [-bw * 0.2, bh + 0.195, 0.1], kind: 'flat', noOutline: true });
  // Cute heart decal
  b.add(P.circle(0.09, 12), C.coral, { pos: [bw * 0.28, 0.6, bd / 2 - 0.03], kind: 'flat', noOutline: true });
  flatPlane(b, bw - 0.3, bd - 0.2, 0xffe2b8, 0, 0.12, 0.06);
}

function buildTunnel(b: MeshBuilder, w: number, d: number): void {
  const len = w - 0.55;
  flatPlane(b, w - 0.5, d - 0.5, 0xffe6bd, 0, 0.025, 0);
  const rings = 5;
  for (let i = 0; i < rings; i++) {
    const x = -len / 2 + (i / (rings - 1)) * len;
    b.add(P.torus(0.44, 0.085, 7, 18), i % 2 ? C.seagrass : C.seagrassDark, { pos: [x, 0.46, 0], rot: [0, Math.PI / 2, 0], outline: 0.055 });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI;
    const y = 0.46 + Math.sin(a) * 0.5;
    const z = Math.cos(a) * 0.5;
    b.add(P.cyl(0.035, 0.035, len, 6), i % 2 ? C.seagrass : C.seagrassDark, { pos: [0, y, z], rot: [0, 0, Math.PI / 2], noOutline: true });
  }
  b.add(P.sph(0.15, 8, 6), C.pink, { pos: [len * 0.26, 0.13, 0.05], scale: [1.4, 0.45, 1], noOutline: true });
  b.add(P.sph(0.13, 8, 6), C.cream, { pos: [-len * 0.2, 0.12, -0.08], scale: [1.3, 0.45, 1], noOutline: true });
}

function buildDonutBed(b: MeshBuilder, _w: number, _d: number): void {
  b.add(P.torus(0.58, 0.23, 9, 22), C.pink, { pos: [0, 0.23, 0], rot: [Math.PI / 2, 0, 0], outline: 0.055 });
  b.add(P.cyl(0.46, 0.48, 0.14, 18), C.cream, { pos: [0, 0.13, 0], outline: 0.04 });
  // Icing swirl bumps
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(P.sph(0.075, 7, 5), i % 2 ? C.yellow : C.white, { pos: [Math.cos(a) * 0.58, 0.43, Math.sin(a) * 0.58], scale: [1.2, 0.45, 1], noOutline: true });
  }
  b.add(P.sph(0.17, 9, 7), C.purple, { pos: [-0.08, 0.21, 0.05], scale: [1.4, 0.4, 1.1], noOutline: true });
}

function buildClothTent(b: MeshBuilder, w: number, d: number): void {
  const r = Math.min(w, d) * 0.62;
  b.add(P.cyl(r, r * 1.08, 0.16, 4), C.woodLight, { pos: [0, 0.08, 0], rot: [0, Math.PI / 4, 0], outline: 0.05 });
  b.add(P.cone(r * 0.93, 1.16, 4), 0x7fc9b8, { pos: [0, 0.7, 0], rot: [0, Math.PI / 4, 0], outline: 0.06 });
  b.add(P.cone(r * 0.99, 0.28, 4), C.cream, { pos: [0, 1.1, 0], rot: [0, Math.PI / 4, 0], outline: 0.05 });
  b.add(P.box(0.58, 0.62, 0.05), C.dark, { pos: [0, 0.34, r * 0.64], rot: [0, Math.PI / 4, 0], kind: 'flat', noOutline: true });
  b.add(P.cyl(0.035, 0.035, 0.5, 6), C.wood, { pos: [0, 1.45, 0], noOutline: true });
  b.add(P.cone(0.15, 0.3, 4), C.coral, { pos: [0.12, 1.6, 0], rot: [0, 0, -Math.PI / 2], outline: 0.05 });
  for (const sx of [-1, 1]) {
    b.add(P.sph(0.1, 8, 6), C.cream, { pos: [sx * 0.34, 0.3, r * 0.62], noOutline: true });
  }
  b.add(P.sph(0.11, 8, 6), C.pink, { pos: [r * 0.55, 0.28, -r * 0.2], noOutline: true });
}

function buildStainedBay(b: MeshBuilder, w: number, _d: number): void {
  const bw = w - 0.2;
  b.add(P.box(bw, 0.18, 0.8), C.wood, { pos: [0, 0.09, 0], outline: 0.05 });
  b.add(P.box(bw - 0.2, 0.09, 0.52), C.cream, { pos: [0, 0.225, 0.04], outline: 0.04 });
  const top = 1.78;
  for (const x of [-bw / 2 + 0.07, -bw / 6, bw / 6, bw / 2 - 0.07]) {
    b.add(P.box(0.13, top, 0.16), C.wood, { pos: [x, top / 2 + 0.1, 0], outline: 0.05 });
  }
  b.add(P.box(bw + 0.08, 0.16, 0.2), C.wood, { pos: [0, top + 0.13, 0], outline: 0.055 });
  const paneCols = [C.purple, C.yellow, C.teal];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * (bw / 3);
    b.add(P.box(bw / 3 - 0.16, top - 0.42, 0.055), paneCols[i], { pos: [x, 1.05, 0], kind: 'glass', noOutline: true });
    b.add(P.box(bw / 3 - 0.16, 0.07, 0.11), C.woodDark, { pos: [x, 1.05, 0], outline: 0.03 });
    b.add(P.box(0.07, top - 0.42, 0.11), C.woodDark, { pos: [x, 1.05, 0], outline: 0.03 });
    b.add(P.sph(0.09, 8, 6), i === 1 ? C.coral : C.white, { pos: [x, 1.42, 0.04], scale: [1, 1, 0.3], noOutline: true });
  }
  b.add(P.torus(0.44, 0.06, 7, 18, Math.PI), C.wood, { pos: [0, 1.93, 0], outline: 0.05 });
}

function buildLoftGym(b: MeshBuilder, w: number, d: number): void {
  const bw = w - 0.24;
  const bd = d - 0.3;
  const posts: Array<[number, number]> = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const [sx, sz] of posts) {
    b.add(P.cyl(0.06, 0.075, 1.52, 8), C.woodLight, { pos: [sx * (bw / 2 - 0.05), 0.76, sz * (bd / 2 - 0.08)], outline: 0.05 });
  }
  b.add(P.box(bw, 0.09, bd * 0.86), C.teal, { pos: [0, 0.45, 0.04], outline: 0.055 });
  b.add(P.box(bw * 0.8, 0.08, bd * 0.62), C.wood, { pos: [0.06, 0.93, -0.14], outline: 0.055 });
  b.add(P.box(bw * 0.6, 0.08, bd * 0.46), C.yellow, { pos: [-0.06, 1.34, 0.1], outline: 0.05 });
  b.add(P.box(0.72, 0.06, 0.72), C.woodLight, { pos: [bw * 0.28, 0.16, bd * 0.34], rot: [0.4, 0, -0.1], outline: 0.05 });
  // swing ring hanging from top beam
  b.add(P.cyl(0.6, 0.6, 0.06, 10), C.woodLight, { pos: [0, 1.52, 0], rot: [0, 0, Math.PI / 2], outline: 0.05 });
  b.add(P.cyl(0.018, 0.018, 0.35, 6), C.cream, { pos: [0.38, 1.34, 0.1], noOutline: true });
  b.add(P.torus(0.16, 0.045, 7, 16), C.coral, { pos: [0.38, 1.08, 0.1], outline: 0 });
  // Little canopy
  b.add(P.cone(0.45, 0.28, 4), C.coral, { pos: [-0.36, 1.54, -0.2], rot: [0, Math.PI / 4, 0], outline: 0.055 });
  for (let i = 0; i < 4; i++) b.add(P.sph(0.07, 7, 5), i % 2 ? C.cream : C.pink, { pos: [0.38 * Math.cos(i * 1.57), 1.44, 0.1 + 0.38 * Math.sin(i * 1.57)], noOutline: true });
}

function buildSunbeamBed(b: MeshBuilder, w: number, d: number): void {
  const bw = w - 0.18;
  const bd = d - 0.18;
  b.add(P.box(bw, 0.22, bd), C.wood, { pos: [0, 0.11, 0], outline: 0.055 });
  b.add(P.box(bw - 0.16, 0.15, bd - 0.16), 0xffdf8a, { pos: [0, 0.295, 0], outline: 0.05 });
  b.add(P.sph(0.32, 10, 8), C.coral, { pos: [bw * 0.24, 0.38, 0.16], scale: [1.1, 0.4, 1.25], noOutline: true });
  b.add(P.box(0.54, 0.12, 0.36), C.white, { pos: [-bw * 0.25, 0.4, -bd * 0.25], rot: [0, 0.15, 0], outline: 0.05 });
  // Sun canopy
  for (const sx of [-1, 1]) {
    b.add(P.cyl(0.045, 0.055, 1.25, 8), C.woodLight, { pos: [sx * (bw / 2 - 0.1), 0.66, -bd / 2 + 0.08], outline: 0.045 });
  }
  b.add(P.cyl(0.045, 0.045, bw - 0.1, 8), C.woodLight, { pos: [0, 1.22, -bd / 2 + 0.08], rot: [0, 0, Math.PI / 2], outline: 0.045 });
  b.add(P.cyl(0.26, 0.26, 0.07, 16), C.gold, { pos: [0.15, 1.08, -bd / 2 + 0.22], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(P.box(0.07, 0.17, 0.04), C.yellow, { pos: [0.15 + Math.cos(a) * 0.35, 1.08 + Math.sin(a) * 0.35, -bd / 2 + 0.22], rot: [0, 0, a - Math.PI / 2], noOutline: true });
  }
  b.add(P.sph(0.09, 8, 6), C.yellow, { pos: [0.4, 0.45, 0.36], noOutline: true });
}

// ---- v1.32 Seasonal loft decor: one 1×1 cosmetic piece for each season ----

function buildBlossomBasket(b: MeshBuilder, w: number, d: number): void {
  // Spring: woven basket filled with pastel blossoms and fresh leaves.
  const r = Math.min(w, d) * 0.36;
  b.add(P.cyl(r, r * 0.82, r * 1.15, 12), C.seagrass, { pos: [0, r * 0.58, 0], outline: 0.05 });
  b.add(P.torus(r * 1.02, 0.055, 6, 16), C.seagrassDark, { pos: [0, r * 1.15, 0], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
  b.add(P.torus(r * 0.86, 0.03, 6, 16), C.seagrassDark, { pos: [0, r * 0.56, 0], rot: [Math.PI / 2, 0, 0], noOutline: true });
  b.add(P.cyl(r * 0.9, r * 0.9, 0.05, 12), 0x7a5a44, { pos: [0, r * 1.17, 0], kind: 'flat', noOutline: true });
  b.add(P.torus(r * 0.8, 0.04, 6, 14, Math.PI), C.seagrassDark, { pos: [0, r * 1.05, 0], outline: 0.04 });
  const blossoms: Array<[number, number, number, number]> = [
    [-0.15, 0.8, 0.05, 0xf7a8c4], [0.13, 0.9, -0.06, 0xfff1a6], [0.02, 0.72, 0.17, 0xffffff], [0.2, 0.72, 0.12, 0xf7a8c4], [-0.21, 0.68, -0.12, 0xffd9e8],
  ];
  for (const [x, y, z, col] of blossoms) {
    b.add(P.cyl(0.018, 0.018, 0.34, 5), C.leafDeep, { pos: [x * 0.55, y - 0.18, z * 0.55], rot: [z * 1.1, 0, -x * 1.3], noOutline: true });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.add(P.sph(0.075, 7, 5), col, { pos: [x + Math.cos(a) * 0.07, y, z + Math.sin(a) * 0.07], scale: [1, 0.6, 1], noOutline: true });
    }
    b.add(P.sph(0.058, 7, 5), C.gold, { pos: [x, y + 0.035, z], scale: [1, 0.7, 1], outline: 0.035 });
  }
  const leaves: Array<[number, number, number]> = [[-0.26, 0.56, 0.12], [0.25, 0.58, -0.08], [0, 0.55, -0.25]];
  for (const [lx, ly, lz] of leaves) {
    b.add(P.sph(0.11, 7, 5), C.leaf, { pos: [lx, ly, lz], scale: [1.3, 0.35, 0.8], noOutline: true });
  }
}

function buildSunflowerPot(b: MeshBuilder, _w: number, _d: number): void {
  // Summer: terracotta pot with two bright sunflowers and broad green leaves.
  b.add(P.cyl(0.3, 0.22, 0.36, 12), 0xd9825a, { pos: [0, 0.18, 0], outline: 0.05 });
  b.add(P.cyl(0.33, 0.33, 0.09, 12), 0xe89a70, { pos: [0, 0.385, 0], outline: 0.05 });
  b.add(P.cyl(0.27, 0.27, 0.04, 12), 0x6b4a36, { pos: [0, 0.418, 0], kind: 'flat', noOutline: true });
  const flowers: Array<[number, number, number, number]> = [[-0.1, 1.0, 0.02, 1], [0.17, 0.86, -0.06, 0.82]];
  for (const [fx, fy, fz, size] of flowers) {
    const stemH = fy - 0.42;
    b.add(P.cyl(0.026, 0.034, stemH, 6), C.leafDeep, { pos: [fx * 0.5, 0.42 + stemH / 2, fz * 0.5], rot: [fz * 1.4, 0, -fx * 1.6], outline: 0.04 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.add(P.sph(0.07 * size, 7, 5), i % 2 ? C.yellow : C.gold, { pos: [fx + Math.cos(a) * 0.17 * size, fy + Math.sin(a) * 0.17 * size, fz + 0.07], rot: [0, 0, a], scale: [1.35, 0.55, 0.36], noOutline: true });
    }
    b.add(P.sph(0.135 * size, 10, 8), 0x7a4a2a, { pos: [fx, fy, fz + 0.09], scale: [1, 1, 0.55], outline: 0.045 });
    b.add(P.sph(0.065 * size, 7, 5), 0xa66a3e, { pos: [fx, fy, fz + 0.12], scale: [1, 1, 0.4], noOutline: true });
  }
  const leaves: Array<[number, number, number, number]> = [[-0.24, 0.56, 0.06, 0.5], [0.24, 0.62, 0.02, -0.5], [-0.02, 0.7, -0.2, 0.15]];
  for (const [lx, ly, lz, rot] of leaves) {
    b.add(P.sph(0.14, 8, 5), C.leaf, { pos: [lx, ly, lz], rot: [0, 0, rot], scale: [1.4, 0.35, 0.85], noOutline: true });
  }
}

function buildPumpkinPatch(b: MeshBuilder, _w: number, _d: number): void {
  // Autumn: three plump pumpkins on a scatter of fallen leaves.
  const leaves: Array<[number, number, number]> = [[-0.3, 0.18, 0], [0.3, 0.22, 1], [0.05, -0.3, 2], [-0.27, -0.2, 1], [0.25, -0.15, 0]];
  const leafCols = [0xe8873c, 0xd95f3a, 0xf2c14e];
  for (const [lx, lz, col] of leaves) {
    b.add(P.circle(0.16, 7), leafCols[col % 3], { pos: [lx, 0.02, lz], rot: [-Math.PI / 2, 0, 0], scale: [1.25, 0.8, 1], kind: 'flat', noOutline: true });
  }
  const pumpkins: Array<[number, number, number, number, number]> = [
    [0, 0.33, 0.06, 0.36, 0xf08a3e], [-0.27, 0.22, -0.16, 0.23, 0xf4a35c], [0.28, 0.19, 0.02, 0.2, 0xe8743a],
  ];
  for (const [px, py, pz, r, col] of pumpkins) {
    b.add(P.sph(r, 12, 9), col, { pos: [px, py, pz], scale: [1.08, 0.86, 1.0], outline: 0.05 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.45;
      b.add(P.sph(r * 0.54, 9, 7), i % 2 ? 0xf7a24e : col, { pos: [px + Math.cos(a) * r * 0.66, py, pz + Math.sin(a) * r * 0.66], scale: [1, 0.94, 1], noOutline: true });
    }
    b.add(P.cyl(r * 0.1, r * 0.18, r * 0.4, 6), 0x66703c, { pos: [px, py + r, pz], rot: [0.2, 0, 0.15], outline: 0.04 });
  }
  // A curly green tendril and a little leaf.
  b.add(P.torus(0.09, 0.02, 5, 12, Math.PI * 1.4), C.leafDeep, { pos: [0.14, 0.04, 0.36], rot: [Math.PI / 2, 0, 0.4], noOutline: true });
  b.add(P.sph(0.08, 7, 5), C.leaf, { pos: [-0.15, 0.05, 0.34], scale: [1.3, 0.3, 0.8], noOutline: true });
}

function buildSnowGlobe(b: MeshBuilder, _w: number, _d: number): void {
  // Winter: wooden base and a glass dome with a tiny frosted pine and soft snowflakes.
  b.add(P.cyl(0.38, 0.42, 0.14, 16), C.woodDark, { pos: [0, 0.07, 0], outline: 0.055 });
  b.add(P.cyl(0.33, 0.36, 0.08, 16), C.woodLight, { pos: [0, 0.17, 0], outline: 0.05 });
  b.add(P.cyl(0.3, 0.3, 0.035, 14), 0xfff8e8, { pos: [0, 0.225, 0], noOutline: true });
  b.add(P.torus(0.31, 0.03, 6, 18), C.wood, { pos: [0, 0.235, 0], rot: [Math.PI / 2, 0, 0], outline: 0.04 });
  b.add(P.sph(0.46, 16, 13), 0xd8f1fb, { pos: [0, 0.62, 0], kind: 'glass' });
  b.add(P.sph(0.1, 8, 6), 0xffffff, { pos: [-0.2, 0.82, 0.28], scale: [1, 1.4, 0.25], kind: 'flat', noOutline: true });
  b.add(P.sph(0.26, 10, 7), 0xffffff, { pos: [0, 0.31, 0], scale: [1.15, 0.5, 1.1], noOutline: true });
  b.add(P.cyl(0.035, 0.045, 0.16, 6), 0x7a5a3a, { pos: [0, 0.42, 0], noOutline: true });
  b.add(P.cone(0.2, 0.34, 8), 0x3f8a6a, { pos: [0, 0.6, 0], outline: 0.035 });
  b.add(P.cone(0.16, 0.3, 8), 0x4e9c7a, { pos: [0, 0.78, 0], outline: 0.035 });
  b.add(P.cone(0.11, 0.26, 8), 0x63b28e, { pos: [0, 0.95, 0], outline: 0.035 });
  const snow: Array<[number, number, number]> = [[-0.22, 0.84, 0.1], [0.24, 0.72, 0.06], [0.12, 1.0, -0.02], [-0.2, 0.56, 0.14], [0.26, 0.52, 0.1], [-0.06, 0.9, 0.2]];
  for (const [x, y, z] of snow) b.add(P.sph(0.032, 6, 5), 0xffffff, { pos: [x, y, z], noOutline: true });
  b.add(P.sph(0.075, 8, 6), C.gold, { pos: [0, 1.12, 0], outline: 0.045 });
}

function buildPoster(b: MeshBuilder, color: number): void {
  for (const sx of [-1, 1]) {
    b.add(P.box(0.08, 1.3, 0.08), C.wood, { pos: [sx * 0.4, 0.63, -0.12], rot: [-0.12, 0, 0], outline: 0.05 });
  }
  b.add(P.box(1.0, 1.28, 0.07), C.woodDark, { pos: [0, 0.82, 0], rot: [-0.1, 0, 0], outline: 0.055 });
  b.add(P.box(0.84, 1.1, 0.03), color, { pos: [0, 0.82, 0.045], rot: [-0.1, 0, 0], kind: 'flat', noOutline: true });
  b.add(P.sph(0.2, 10, 8), C.white, { pos: [-0.1, 0.86, 0.08], scale: [1.2, 0.85, 0.15], kind: 'flat', noOutline: true });
  b.add(P.sph(0.13, 8, 6), C.cream, { pos: [-0.1, 1.12, 0.16], scale: [1, 1, 0.15], kind: 'flat', noOutline: true });
  b.add(P.circle(0.1, 12), C.yellow, { pos: [0.24, 0.62, 0.09], kind: 'flat', noOutline: true });
}

function buildCrateParts(b: MeshBuilder, ribbon = C.coral): void {
  b.add(P.box(0.92, 0.8, 0.92), C.woodLight, { pos: [0, 0.4, 0], outline: 0.055 });
  b.add(P.box(0.98, 0.12, 0.98), C.wood, { pos: [0, 0.84, 0], outline: 0.05 });
  for (const y of [0.16, 0.64]) {
    b.add(P.box(0.96, 0.07, 0.96), C.wood, { pos: [0, y, 0], noOutline: true });
  }
  b.add(P.box(0.17, 0.92, 0.97), ribbon, { pos: [0, 0.43, 0], noOutline: true });
  b.add(P.box(0.97, 0.92, 0.17), ribbon, { pos: [0, 0.43, 0], noOutline: true });
  b.add(P.sph(0.14, 8, 6), ribbon, { pos: [-0.16, 0.98, 0], outline: 0.05 });
  b.add(P.sph(0.14, 8, 6), ribbon, { pos: [0.16, 0.98, 0], outline: 0.05 });
  b.add(P.sph(0.08, 8, 6), C.yellow, { pos: [0, 0.94, 0], outline: 0.05 });
  b.add(P.circle(0.17, 14), C.cream, { pos: [0, 0.43, 0.47], kind: 'flat', noOutline: true });
  b.add(P.circle(0.05, 10), C.coralDeep, { pos: [0, 0.43, 0.475], kind: 'flat', noOutline: true });
}

/** Build a textured crate used for Mystery Rescue Crates and Enrichment crates at the door. */
export function buildCrateMesh(crateId: string, accent = 0xff8066): THREE.Group {
  const b = new MeshBuilder();
  buildCrateParts(b, accent);
  const g = b.build();
  g.userData.crateId = crateId;
  return g;
}

/** Build any placed furniture item as a merged, low-draw-call group centered on its grid footprint. */
export function buildFurnitureMesh(item: PlacedItem): THREE.Group {
  const def = getCatalogItem(item.itemId);
  if (!def) return new THREE.Group();
  const w = def.w;
  const d = def.d;
  const b = new MeshBuilder();
  switch (def.render) {
    case 'ramp': buildRamp(b, w, d); break;
    case 'padded_ramp': buildPaddedRamp(b, w, d); break;
    case 'carpet_stairs': buildCarpetStairs(b, w, d); break;
    case 'switchback': buildSwitchback(b, w, d); break;
    case 'sky_bridge': buildSkyBridge(b, w, d); break;
    case 'balance_plank': buildBalancePlank(b, w, d); break;
    case 'stump_hoppers': buildStumpHoppers(b, w, d); break;
    case 'loft_box': buildLoftBox(b, w, d); break;
    case 'cylinder': buildCylinder(b, w, d); break;
    case 'snuffle_mat': buildSnuffleMat(b, w, d); break;
    case 'millet_bell': buildMilletBell(b, w, d); break;
    case 'plinko': buildPlinko(b, w, d); break;
    case 'splash_pan': buildSplashPan(b, w, d); break;
    case 'bath_time_pool': buildBathTimePool(b, w, d); break;
    case 'double_splash': buildDoubleSplash(b, w, d); break;
    case 'fountain': buildFountain(b, w, d, false); break;
    case 'aframe_gym': buildAFrameGym(b, w, d); break;
    case 'branch_perch': buildBranchPerch(b, w, d); break;
    case 'sill_sunbar': buildSillSunbar(b, w, d); break;
    case 'rope_swing': buildRopeSwing(b, w, d); break;
    case 'plank_swing': buildPlankSwing(b, w, d); break;
    case 'cubby': buildCubby(b, w, d); break;
    case 'tunnel': buildTunnel(b, w, d); break;
    case 'donut_bed': buildDonutBed(b, w, d); break;
    case 'cloth_tent': buildClothTent(b, w, d); break;
    case 'rainbow_fountain': buildFountain(b, w, d, true); break;
    case 'stained_bay': buildStainedBay(b, w, d); break;
    case 'loft_gym': buildLoftGym(b, w, d); break;
    case 'sunbeam_bed': buildSunbeamBed(b, w, d); break;
    case 'seed_bar': buildSeedBar(b, w, d); break;
    case 'ornament_mobile': buildOrnamentMobile(b, w, d); break;
    case 'faux_tree': buildFauxTree(b, w, d); break;
    case 'cardboard_castle': buildCardboardCastle(b, w, d); break;
    case 'blossom_basket': buildBlossomBasket(b, w, d); break;
    case 'sunflower_pot': buildSunflowerPot(b, w, d); break;
    case 'pumpkin_patch': buildPumpkinPatch(b, w, d); break;
    case 'snow_globe': buildSnowGlobe(b, w, d); break;
    case 'poster': buildPoster(b, new THREE.Color(def.posterColor ?? '#ffb38f').getHex()); break;
    case 'crate': buildCrateParts(b); break;
    default:
      b.add(P.box(w - 0.25, 0.45, d - 0.25), C.teal, { pos: [0, 0.23, 0], outline: 0.055 });
      break;
  }
  const group = b.build();
  group.userData = { hotspot: 'furniture', uid: item.uid, itemId: item.itemId };
  const [cx, cz] = itemWorldCenter(item);
  group.position.set(cx, 0, cz);
  group.rotation.y = -THREE.MathUtils.degToRad(item.rotation);
  return group;
}

/** Loose scatter prop (twig, grass, herb, ball, spring). */
export function buildLoosePropMesh(kind: LoosePropKind): THREE.Group {
  const b = new MeshBuilder();
  switch (kind) {
    case 'twig': {
      b.add(P.cyl(0.03, 0.035, 0.6, 6), 0x9c6b45, { pos: [0, 0.055, 0], rot: [Math.PI / 2, 0, 0.18], outline: 0.05 });
      b.add(P.cyl(0.02, 0.028, 0.32, 6), 0xb8865d, { pos: [0.1, 0.07, 0.05], rot: [1.2, 0.3, 0.5], outline: 0.045 });
      b.add(P.sph(0.045, 6, 5), C.leaf, { pos: [0.2, 0.085, 0.15], scale: [1.3, 0.5, 0.9], noOutline: true });
      break;
    }
    case 'grass': {
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.35;
        b.add(P.cone(0.04, 0.36, 5), i % 2 ? 0xd9bd7c : 0xc9a968, { pos: [Math.sin(a) * 0.12, 0.17, Math.cos(a) * 0.05], rot: [a * 0.6, 0, -a * 0.6], outline: 0.04 });
      }
      b.add(P.cyl(0.12, 0.15, 0.07, 8), 0xb5945c, { pos: [0, 0.035, 0], noOutline: true });
      break;
    }
    case 'herb': {
      b.add(P.sph(0.17, 9, 7), C.leaf, { pos: [0, 0.13, 0], scale: [1.2, 0.8, 1.1], outline: 0.055 });
      b.add(P.sph(0.13, 8, 6), C.leafDeep, { pos: [0.17, 0.11, 0.07], scale: [1.2, 0.65, 1], outline: 0.045 });
      b.add(P.sph(0.12, 8, 6), 0xa9dc8e, { pos: [-0.14, 0.12, -0.08], scale: [1.25, 0.6, 1], noOutline: true });
      b.add(P.torus(0.09, 0.035, 6, 14), C.cream, { pos: [0, 0.11, 0], rot: [Math.PI / 2, 0, 0], noOutline: true });
      break;
    }
    case 'lattice_ball': {
      b.add(P.sph(0.18, 10, 8), 0xd9b778, { pos: [0, 0.18, 0], outline: 0.055 });
      b.add(P.torus(0.18, 0.026, 5, 16), 0xb38f5c, { pos: [0, 0.18, 0], rot: [0, 0, 0], noOutline: true });
      b.add(P.torus(0.18, 0.026, 5, 16), 0xb38f5c, { pos: [0, 0.18, 0], rot: [Math.PI / 2, 0, 0], noOutline: true });
      b.add(P.torus(0.18, 0.026, 5, 16), 0xb38f5c, { pos: [0, 0.18, 0], rot: [0, Math.PI / 2, 0], noOutline: true });
      break;
    }
    case 'jingle_ball': {
      b.add(P.sph(0.17, 10, 8), C.coral, { pos: [0, 0.17, 0], outline: 0.055 });
      b.add(P.torus(0.17, 0.024, 5, 16), C.cream, { pos: [0, 0.17, 0], rot: [Math.PI / 2, 0, 0], noOutline: true });
      b.add(P.sph(0.055, 8, 6), C.yellow, { pos: [0, 0.17, 0.15], noOutline: true });
      b.add(P.sph(0.04, 6, 5), C.teal, { pos: [0.1, 0.255, 0.1], noOutline: true });
      break;
    }
    case 'coil_spring': {
      for (let i = 0; i < 4; i++) {
        b.add(P.torus(0.13, 0.035, 6, 16), i % 2 ? C.yellow : C.coral, { pos: [0, 0.07 + i * 0.09, 0], rot: [Math.PI / 2, 0, 0], outline: i === 0 ? 0.05 : 0 });
      }
      break;
    }
    default: {
      b.add(P.sph(0.14, 8, 6), C.yellow, { pos: [0, 0.15, 0], outline: 0.05 });
      break;
    }
  }
  return b.build();
}
