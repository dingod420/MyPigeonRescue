import * as THREE from 'three';

/** Shared art-direction palette (Stage 0 Target B). */
export const PALETTE = {
  ink: 0x33261f,
  inkSoft: 0x5b463c,
  cream: 0xfff7e8,
  paper: 0xfff1df,
  coral: 0xff8066,
  coralDeep: 0xe86750,
  sunshine: 0xffd166,
  teal: 0x45b6a5,
  tealDeep: 0x2c9184,
  sky: 0x7fb7d9,
  skyPale: 0xbfe8f6,
  lavender: 0xc9b8f0,
  sage: 0x9ed4c2,
  leaf: 0x6fbf73,
  leafDeep: 0x3f9460,
  wood: 0xb97b4f,
  woodLight: 0xd8a477,
  woodDark: 0x7f523d,
  stone: 0xd8d2c6,
  stoneDark: 0x9c9c9a,
  water: 0x45b6c9,
  waterLight: 0x9fe3ef,
  charcoal: 0x3b3f4a,
} as const;

let gradientMap: THREE.DataTexture | null = null;

/** 3-band nearest-filtered gradient map shared by every toon material. */
export function getGradientMap(): THREE.DataTexture {
  if (gradientMap) return gradientMap;
  // Three bands: shadow, midtone, lit. RGBA with nearest filtering gives crisp cel steps.
  const data = new Uint8Array([
    108, 108, 108, 255,
    188, 188, 188, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  gradientMap = tex;
  return tex;
}

/** Shared warm-ink inverted-hull outline material. Never disposed by scene teardown. */
export const INK_OUTLINE_MATERIAL = new THREE.MeshBasicMaterial({
  color: PALETTE.ink,
  side: THREE.BackSide,
});

export interface ToonMatOptions {
  map?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  depthWrite?: boolean;
  alphaTest?: number;
}

/** Bright cel-shaded material using the shared 3-band gradient map. */
export function toonMat(color: THREE.ColorRepresentation, options: ToonMatOptions = {}): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color,
    gradientMap: getGradientMap(),
    map: options.map ?? null,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    depthWrite: options.depthWrite ?? true,
    alphaTest: options.alphaTest ?? 0,
  });
  if (options.emissive !== undefined) {
    mat.emissive = new THREE.Color(options.emissive);
    mat.emissiveIntensity = options.emissiveIntensity ?? 0.25;
  }
  return mat;
}

/** Emissive-like unlit material for glowing accents, halos, water glints, or UI-in-3D. */
export function flatMat(color: THREE.ColorRepresentation, options: { transparent?: boolean; opacity?: number; side?: THREE.Side; depthWrite?: boolean } = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    depthWrite: options.depthWrite ?? true,
  });
}

/**
 * Add a lightweight inverted-hull outline as a child of a mesh.
 * The outline shares geometry and the global warm-ink hull material.
 */
export function addOutline(mesh: THREE.Mesh, thickness = 0.065): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, INK_OUTLINE_MATERIAL);
  outline.scale.setScalar(1 + thickness);
  outline.userData.isOutline = true;
  outline.raycast = () => {};
  outline.frustumCulled = mesh.frustumCulled;
  mesh.add(outline);
  return outline;
}

/** Build a mesh with toon material and an optional outline. */
export function toonMesh(
  geometry: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  opts: ToonMatOptions & { outline?: number | false; scale?: [number, number, number]; pos?: [number, number, number] } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, toonMat(color, opts));
  if (opts.scale) mesh.scale.set(...opts.scale);
  if (opts.pos) mesh.position.set(...opts.pos);
  if (opts.outline !== false) addOutline(mesh, typeof opts.outline === 'number' ? opts.outline : 0.06);
  return mesh;
}

/** Create a flat circular blob shadow (cheap, mobile-friendly, no shadow maps). */
export function makeBlobShadow(radius = 0.36, opacity = 0.2): THREE.Mesh {
  const mat = flatMat(0x3a2a21, { transparent: true, opacity, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.013;
  mesh.renderOrder = 1;
  return mesh;
}

/** Create a soft round particle texture (CanvasTexture) for floating hearts, dust, sparkles. */
let particleTexture: THREE.CanvasTexture | null = null;
export function getSoftParticleTexture(): THREE.CanvasTexture {
  if (particleTexture) return particleTexture;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  particleTexture = new THREE.CanvasTexture(c);
  particleTexture.colorSpace = THREE.SRGBColorSpace;
  return particleTexture;
}

/** Create a tiny canvas texture from a draw callback. */
export function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options: { repeat?: [number, number]; colorSpace?: THREE.ColorSpace } = {},
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.colorSpace ?? THREE.SRGBColorSpace;
  if (options.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeat[0], options.repeat[1]);
  }
  tex.anisotropy = 2;
  return tex;
}

/** Free geometries and per-object materials; shared outline material and shared cached materials are kept. */
export function disposeTree(root: THREE.Object3D, alsoDisposeMaterials = true): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (alsoDisposeMaterials && mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m === INK_OUTLINE_MATERIAL) continue;
        if (m.userData?.shared) continue;
        m.dispose();
      }
    }
  });
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/** Shared geometry helpers to lower geometry allocations. */
export const GEO = {
  sphereLow: new THREE.SphereGeometry(1, 14, 10),
  sphereMid: new THREE.SphereGeometry(1, 20, 14),
  cylLow: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  circle: new THREE.CircleGeometry(1, 24),
  ring: new THREE.TorusGeometry(1, 0.09, 6, 20),
  plane: new THREE.PlaneGeometry(1, 1),
};

export function makeRadialGlowTexture(inner: string, outer: string): THREE.CanvasTexture {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.55, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}
