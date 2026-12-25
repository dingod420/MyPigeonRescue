import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getGradientMap, INK_OUTLINE_MATERIAL } from './toonMaterials';

const staticToonMaterial = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: getGradientMap() });
staticToonMaterial.userData.shared = true;
const staticFlatMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
staticFlatMaterial.userData.shared = true;
const staticGlassMaterial = new THREE.MeshBasicMaterial({
  color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false,
});
staticGlassMaterial.userData.shared = true;

export type Vec3 = [number, number, number];

export interface PartOptions {
  pos?: Vec3;
  rot?: Vec3;
  scale?: Vec3;
  /** Outline hull thickness. 0 disables the outline for this part. Default 0.06. */
  outline?: number;
  /** 'toon' (lit cel), 'flat' (unlit decal), or 'glass' (transparent water/glass). */
  kind?: 'toon' | 'flat' | 'glass';
  /** Radius for round parts is inflated uniformly; thin flat planes should skip outlines. */
  noOutline?: boolean;
}

function normalize(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, color?: THREE.Color): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const normal = g.getAttribute('normal');
  let uv = g.getAttribute('uv');
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', pos.clone());
  if (normal) out.setAttribute('normal', normal.clone());
  out.setAttribute('uv', uv.clone());
  if (color) {
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = color.r;
      arr[i * 3 + 1] = color.g;
      arr[i * 3 + 2] = color.b;
    }
    out.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  g.dispose();
  return out;
}

function outlineOnly(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(matrix);
  const pos = g.getAttribute('position');
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', pos.clone());
  g.dispose();
  return out;
}

const tmpColor = new THREE.Color();

/** Collects primitives and merges them into 2-4 draw calls (toon + flat + glass + shared ink outline). */
export class MeshBuilder {
  private toon: THREE.BufferGeometry[] = [];
  private flat: THREE.BufferGeometry[] = [];
  private glass: THREE.BufferGeometry[] = [];
  private outlines: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, colorHex: THREE.ColorRepresentation, opts: PartOptions = {}): this {
    const pos = opts.pos ?? [0, 0, 0];
    const rot = opts.rot ?? [0, 0, 0];
    const scale = opts.scale ?? [1, 1, 1];
    const euler = new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ');
    const quat = new THREE.Quaternion().setFromEuler(euler);
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...pos), quat, new THREE.Vector3(...scale));
    tmpColor.set(colorHex);
    // Vertex colors are consumed in linear space by the renderer.
    const c = tmpColor.clone().convertSRGBToLinear();
    const kind = opts.kind ?? 'toon';
    const norm = normalize(geo, matrix, kind === 'toon' || kind === 'flat' || kind === 'glass' ? c : undefined);
    if (kind === 'flat') this.flat.push(norm);
    else if (kind === 'glass') this.glass.push(norm);
    else this.toon.push(norm);

    const thick = opts.outline ?? 0.06;
    if (!opts.noOutline && thick > 0 && kind !== 'glass') {
      const sc = thick;
      // Inflate the geometry in its local space before placing it.
      const om = new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        quat,
        new THREE.Vector3(scale[0] * (1 + sc), scale[1] * (1 + sc), scale[2] * (1 + sc)),
      );
      this.outlines.push(outlineOnly(geo, om));
    }
    return this;
  }

  /** Raw geometry with matrix already applied (used for room architecture merged batches). */
  addRawToon(geo: THREE.BufferGeometry, colorHex: THREE.ColorRepresentation, matrix: THREE.Matrix4, outlineThick = 0): this {
    tmpColor.set(colorHex);
    const c = tmpColor.clone().convertSRGBToLinear();
    this.toon.push(normalize(geo, matrix, c));
    if (outlineThick > 0) {
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      matrix.decompose(p, q, s);
      const om = new THREE.Matrix4().compose(p, q, s.multiplyScalar(1 + outlineThick));
      this.outlines.push(outlineOnly(geo, om));
    }
    return this;
  }

  addRawFlat(geo: THREE.BufferGeometry, colorHex: THREE.ColorRepresentation, matrix: THREE.Matrix4): this {
    tmpColor.set(colorHex);
    const c = tmpColor.clone().convertSRGBToLinear();
    this.flat.push(normalize(geo, matrix, c));
    return this;
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, isOutline = false): void => {
      if (!geos.length) return;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) return;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      if (isOutline) {
        mesh.userData.isOutline = true;
        mesh.raycast = () => {};
      }
      group.add(mesh);
    };
    addMerged(this.toon, staticToonMaterial);
    addMerged(this.flat, staticFlatMaterial);
    addMerged(this.glass, staticGlassMaterial);
    addMerged(this.outlines, INK_OUTLINE_MATERIAL, true);
    return group;
  }
}

// ---- Shared primitive factories (cached, never disposed; builder clones them) ----
const primCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = primCache.get(key);
  if (!g) {
    g = make();
    primCache.set(key, g);
  }
  return g;
}

export const P = {
  box(w: number, h: number, d: number): THREE.BufferGeometry {
    return cached(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
  },
  cyl(rt: number, rb: number, h: number, seg = 12, open = false): THREE.BufferGeometry {
    return cached(`cyl:${rt}:${rb}:${h}:${seg}:${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
  },
  cone(r: number, h: number, seg = 8): THREE.BufferGeometry {
    return cached(`cone:${r}:${h}:${seg}`, () => new THREE.ConeGeometry(r, h, seg));
  },
  sph(r: number, w = 12, h = 8): THREE.BufferGeometry {
    return cached(`sph:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
  },
  torus(r: number, tube: number, radial = 6, tubular = 16, arc = Math.PI * 2): THREE.BufferGeometry {
    return cached(`tor:${r}:${tube}:${radial}:${tubular}:${arc}`, () => new THREE.TorusGeometry(r, tube, radial, tubular, arc));
  },
  plane(w: number, h: number): THREE.BufferGeometry {
    return cached(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h));
  },
  circle(r: number, seg = 24): THREE.BufferGeometry {
    return cached(`circle:${r}:${seg}`, () => new THREE.CircleGeometry(r, seg));
  },
  dodeca(r: number): THREE.BufferGeometry {
    return cached(`dodeca:${r}`, () => new THREE.DodecahedronGeometry(r, 0));
  },
  ico(r: number, detail = 0): THREE.BufferGeometry {
    return cached(`ico:${r}:${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
  },
};
