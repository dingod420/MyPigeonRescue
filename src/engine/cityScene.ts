import * as THREE from 'three';
import { BENCHES, CITY_BOUNDS, FOUNTAIN, PLANTERS } from '../data/cityLayout';
import { FOODS } from '../data/foods';
import { nearestPerchSpot } from '../systems/cityBirds';
import { CITY_PLAYER_SPOT } from '../systems/cityTrip';
import { BALANCE } from '../data/balance';
import type { CityPile, CitySession, CityZoneId, Pigeon, SaveState } from '../state/types';
import { cityZoneDef } from '../data/cityZones';
import { FIRST_PLAY_GUIDE_DONE, clampGuideStep } from '../data/firstPlayGuide';
import { MeshBuilder, P } from './meshBuilder';
import { ParticlePool } from './particles';
import { PigeonRig, makeRigForBird } from './pigeonRig';
import type { LightingState } from './lightingSystem';
import { INK_OUTLINE_MATERIAL, PALETTE, damp, disposeTree, flatMat, getSoftParticleTexture } from './toonMaterials';

interface RigRuntime {
  rig: PigeonRig;
  visualSig: string;
  x: number; y: number; z: number;
  yaw: number;
  snap: boolean;
  hidden: boolean;
  haloKey: string;
  /** v1.24: next time this bird may flick seed bits while pecking. */
  peckFlickAt: number;
}

/**
 * v1.50: the one clear Stringfoot patient for the guided rescue: the first city Stringfoot bird
 * on Trip 1, or while the First Play Guide runs at step 4 (guided entry / replay).
 */
function guideStringfootId(state: SaveState): string | null {
  if (state.firstTripDone && clampGuideStep(state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) !== 4) return null;
  return state.birds.find((b) => b.roomId === 'city' && !b.inCarrier && b.ailment === 'stringfoot')?.id ?? null;
}

interface AimState {
  points: Float32Array;
  line: THREE.Line;
  ring: THREE.Mesh;
  spread: THREE.Mesh;
  dot: THREE.Mesh;
}

export interface CityLabel {
  id: string;
  text: string;
  sub?: string;
  world: { x: number; y: number; z: number };
  tone?: 'info' | 'good' | 'warn' | 'bad';
  action?: 'alumni';
  birdId?: string;
}

const C = {
  grass: 0x9ed88f, grassDeep: 0x7ec27c,
  paveA: 0xf2e2c8, paveB: 0xe8d2b3, paveLine: 0xcbb393,
  stone: 0xf4ede2, stoneDark: 0xd8cfc0, stoneShade: 0xc0b6a6,
  wood: 0xc98d5c, woodDark: 0x9c6a44, woodLight: 0xe2b385,
  iron: 0x5c626d,
  leaf: 0x6fbf73, leafDeep: 0x4fa463, leafLight: 0xa7dc8c,
  soil: 0x8a6548,
  water: 0x86d9ea,
  trunk: 0x9a6f4d,
};

function cityBenchGroup(bench: { x: number; z: number; rotation: number }): THREE.Group {
  const b = new MeshBuilder();
  // Seat slats
  for (let i = 0; i < 3; i++) {
    b.add(P.box(2.0, 0.07, 0.16), i === 1 ? C.woodLight : C.wood, { pos: [0, 0.47, -0.04 + i * 0.185], outline: 0.055 });
  }
  // Backrest slats
  for (let i = 0; i < 3; i++) {
    b.add(P.box(2.0, 0.105, 0.065), i === 2 ? C.woodLight : C.wood, { pos: [0, 0.6 + i * 0.13, -0.25 - i * 0.012], outline: 0.055 });
  }
  // Iron frame legs + arms
  for (const sx of [-1, 1]) {
    b.add(P.box(0.1, 0.48, 0.5), C.iron, { pos: [sx * 0.76, 0.24, 0.05], outline: 0.05 });
    b.add(P.box(0.08, 0.52, 0.1), C.iron, { pos: [sx * 0.82, 0.68, -0.27], rot: [-0.08, 0, 0], outline: 0.05 });
    b.add(P.box(0.09, 0.07, 0.56), C.iron, { pos: [sx * 0.88, 0.64, 0.02], outline: 0.05 });
  }
  b.add(P.box(1.72, 0.07, 0.07), C.iron, { pos: [0, 0.17, 0.08], noOutline: true });
  const g = b.build();
  g.userData.hotspot = 'scenery';
  g.position.set(bench.x, 0, bench.z);
  const target = new THREE.Vector3(FOUNTAIN.x - bench.x, 0, FOUNTAIN.z - bench.z);
  g.rotation.y = Math.atan2(target.x, target.z);
  return g;
}

function cityPlanterGroup(planter: { x: number; z: number; w: number; d: number }, snow = false): THREE.Group {
  const b = new MeshBuilder();
  const stone = snow ? 0xdde7f0 : C.stone;
  const rim = snow ? 0xf7fbff : 0xfff8ee;
  b.add(P.box(planter.w, 0.66, planter.d), stone, { pos: [0, 0.33, 0], outline: 0.05 });
  b.add(P.box(planter.w + 0.14, 0.12, planter.d + 0.14), rim, { pos: [0, 0.71, 0], outline: 0.055 });
  b.add(P.box(planter.w - 0.18, 0.05, planter.d - 0.18), snow ? 0xf2f8fd : C.soil, { pos: [0, 0.775, 0], noOutline: true });
  // Decorative inset panels
  for (const sx of [-0.55, 0.55]) {
    b.add(P.box(0.62, 0.34, 0.035), snow ? 0xc7d6e4 : 0xffe6c8, { pos: [sx, 0.36, planter.d / 2 + 0.005], kind: 'flat', noOutline: true });
  }
  // Shrubs & flowers (kept toward the back half so the retry cap stays readable)
  const bushes: Array<[number, number, number, number]> = [
    [-0.68, -0.18, 0.34, 0], [-0.18, -0.28, 0.4, 1], [0.36, -0.22, 0.36, 0], [0.78, -0.1, 0.28, 1],
  ];
  for (const [x, z, r, tone] of bushes) {
    const bushCol = snow ? (tone ? 0xc6d7e5 : 0xd6e3ee) : (tone ? C.leafDeep : C.leaf);
    const tipCol = snow ? 0xf7fbff : C.leafLight;
    b.add(P.sph(r, 10, 7), bushCol, { pos: [x, 0.98 + r * 0.25, z], scale: [1.15, 0.85, 1], outline: 0.055 });
    b.add(P.sph(r * 0.65, 8, 6), tipCol, { pos: [x - r * 0.28, 1.14 + r * 0.35, z + 0.05], scale: [1.1, 0.8, 1], noOutline: true });
  }
  if (snow) {
    // Frosted berries instead of summer flowers.
    for (let i = 0; i < 6; i++) {
      const fx = -0.8 + (i % 3) * 0.78 + (i > 2 ? 0.22 : 0);
      const fz = 0.12 + (i % 2) * 0.16;
      b.add(P.sph(0.07, 7, 5), 0xbfe0f2, { pos: [fx, 0.87, fz], noOutline: true });
    }
  } else {
    const flowerCols = [0xff8fab, 0xffd166, 0xffffff, 0xc9b8f0, 0xffa25c];
    for (let i = 0; i < 9; i++) {
      const fx = -0.85 + (i % 5) * 0.42 + (i > 4 ? 0.18 : 0);
      const fz = 0.12 + (i % 3) * 0.14;
      b.add(P.sph(0.075, 7, 5), flowerCols[i % flowerCols.length], { pos: [fx, 0.87, fz], noOutline: true });
    }
  }
  // Little garden edging stones
  for (let i = 0; i < 5; i++) {
    b.add(P.sph(0.09, 6, 5), i % 2 ? (snow ? 0xd2dfea : C.stoneDark) : (snow ? 0xf4f9fd : 0xe6ddcf), { pos: [-0.8 + i * 0.4, 0.8, planter.d / 2 - 0.06], scale: [1.2, 0.6, 1], noOutline: true });
  }
  const g = b.build();
  g.position.set(planter.x, 0, planter.z);
  return g;
}

function cityTreeGroup(x: number, z: number, scale: number, phase: number): { group: THREE.Group; canopy: THREE.Group; phase: number } {
  const b = new MeshBuilder();
  b.add(P.cyl(0.16 * scale, 0.24 * scale, 1.8 * scale, 8), C.trunk, { pos: [0, 0.9 * scale, 0], outline: 0.055 });
  b.add(P.cyl(0.07 * scale, 0.1 * scale, 0.75 * scale, 7), C.trunk, { pos: [0.26 * scale, 1.65 * scale, 0], rot: [0, 0, -0.7], outline: 0.05 });
  const trunk = b.build();
  const cb = new MeshBuilder();
  cb.add(P.sph(0.82 * scale, 12, 9), C.leaf, { pos: [0, 0, 0], scale: [1.1, 0.9, 1], outline: 0.055 });
  cb.add(P.sph(0.62 * scale, 10, 8), C.leafDeep, { pos: [-0.5 * scale, -0.16 * scale, 0.1], outline: 0.055 });
  cb.add(P.sph(0.56 * scale, 10, 8), C.leafLight, { pos: [0.46 * scale, 0.2 * scale, 0.14], outline: 0.05 });
  cb.add(P.sph(0.48 * scale, 10, 8), 0x8fd380, { pos: [0.05, 0.52 * scale, -0.08], noOutline: true });
  const canopy = cb.build();
  canopy.position.set(0, 2.35 * scale, 0);
  const group = new THREE.Group();
  group.add(trunk, canopy);
  group.position.set(x, 0, z);
  return { group, canopy, phase };
}

/** v1.24: turn an angle toward a target without spinning the long way round. */
function easeAngle(current: number, target: number, k: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * k;
}

export class CityScene {
  readonly scene = new THREE.Scene();
  readonly particles = new ParticlePool();
  private birdsGroup = new THREE.Group();
  private pilesGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private trees: Array<{ canopy: THREE.Group; phase: number }> = [];
  private clouds: THREE.Group[] = [];
  private envGroup: THREE.Group | null = null;
  private skyGroup: THREE.Group | null = null;
  private zoneId: CityZoneId = 'park_plaza';
  private zoneLighting: LightingState | null = null;
  private windAccum = 0;
  private waterMeshes: Array<{ mesh: THREE.Mesh; baseX: number }> = [];
  private spoutGlow: THREE.Mesh | null = null;
  private rigs = new Map<string, RigRuntime>();
  private birdsRef: Pigeon[] = [];
  private cityRef: CitySession | null = null;
  private pileSig = '';
  private aim: AimState;
  private aimVisible = false;
  private time = 0;
  private sprayAccum = 0;
  private waterMat: THREE.MeshBasicMaterial;
  // Invisible touch helper: a generous sphere around each city bird so taps land at phone size.
  private pickHelperGeo = new THREE.SphereGeometry(0.58, 8, 6);
  private pickHelperMat = new THREE.MeshBasicMaterial({ visible: false });

  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private ambient!: THREE.AmbientLight;

  /** Apply real-clock or Lock Daylight lighting. Evening keeps a royal-blue sky with warm lamp-lit sun. */
  applyLighting(l: LightingState): void {
    this.zoneLighting = l;
    // Wave 2: each city zone tints the real-clock sky and fog (evening keeps its royal-blue mood).
    const th = cityZoneDef(this.zoneId).theme;
    const k = l.phase === 'evening' ? 0.18 : l.phase === 'golden' ? 0.32 : 0.45;
    const sky = new THREE.Color(l.sky).lerp(new THREE.Color(th.sky), k);
    const fog = new THREE.Color(l.fog).lerp(new THREE.Color(th.fog), k);
    (this.scene.background as THREE.Color).copy(sky);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(fog);
    this.hemi.color.setHex(l.hemiSky);
    this.hemi.groundColor.setHex(l.hemiGround);
    this.hemi.intensity = l.hemiIntensity;
    this.sun.color.setHex(l.sunColor);
    this.sun.intensity = l.sunIntensity;
    this.ambient.intensity = l.ambientIntensity;
  }

  constructor() {
    const s = this.scene;
    s.background = new THREE.Color(0xbfe8f6);
    s.fog = new THREE.Fog(0xcdeef7, 22, 46);
    const hemi = new THREE.HemisphereLight(0xfff9e8, 0x9fcfae, 1.2);
    s.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2d2, 1.75);
    sun.position.set(7, 12, 9);
    s.add(sun);
    const ambient = new THREE.AmbientLight(0xffffff, 0.25);
    s.add(ambient);
    this.hemi = hemi;
    this.sun = sun;
    this.ambient = ambient;

    this.waterMat = new THREE.MeshBasicMaterial({ color: 0x8fe0ef, transparent: true, opacity: 0.9 });
    this.pickHelperMat.userData.shared = true;
    this.buildFountainWater();
    this.rebuildZone('park_plaza');

    this.birdsGroup.userData.noPick = false;
    this.pilesGroup.userData.noPick = true;
    this.dynamicGroup.userData.noPick = true;
    s.add(this.birdsGroup, this.pilesGroup, this.dynamicGroup, this.particles.points);

    // Aim indicator
    const points = new Float32Array(24 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.95, depthTest: false });
    const line = new THREE.Line(lineGeo, lineMat);
    line.renderOrder = 12;
    line.frustumCulled = false;
    line.userData.noPick = true;
    const ringMat = flatMat(0xfff2c4, { transparent: true, opacity: 0.95, depthWrite: false });
    const spreadMat = flatMat(0xff8066, { transparent: true, opacity: 0.85, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 44), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.userData.noPick = true;
    ring.raycast = () => {};
    const spread = new THREE.Mesh(new THREE.TorusGeometry(1, 0.026, 6, 56), spreadMat);
    spread.rotation.x = Math.PI / 2;
    spread.userData.noPick = true;
    spread.raycast = () => {};
    const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 18), flatMat(0xff8066, { transparent: true, opacity: 0.9, depthWrite: false }));
    dot.rotation.x = -Math.PI / 2;
    dot.userData.noPick = true;
    dot.raycast = () => {};
    this.aim = { points, line, ring, spread, dot };
    this.aim.line.visible = false;
    this.aim.ring.visible = false;
    this.aim.spread.visible = false;
    this.aim.dot.visible = false;
    s.add(line, ring, spread, dot);
  }

  /** Wave 2: swap the Park Plaza props, colors and mood for another city zone. */
  applyZone(zoneId: CityZoneId): void {
    if (this.zoneId === zoneId && this.envGroup) return;
    this.rebuildZone(zoneId);
  }

  private rebuildZone(zoneId: CityZoneId): void {
    this.zoneId = zoneId;
    if (this.envGroup) {
      this.scene.remove(this.envGroup);
      disposeTree(this.envGroup, false);
      this.envGroup = null;
    }
    if (this.skyGroup) {
      this.scene.remove(this.skyGroup);
      disposeTree(this.skyGroup, false);
      this.skyGroup = null;
    }
    this.trees = [];
    this.clouds = [];
    const def = cityZoneDef(zoneId);
    this.waterMat.color.setHex(def.props === 'winter' ? 0xbfe6f5 : def.props === 'station' ? 0x8fd6e6 : 0x8fe0ef);
    this.buildStaticEnvironment();
    this.buildSkyDetails();
    if (this.zoneLighting) this.applyLighting(this.zoneLighting);
  }

  private buildStaticEnvironment(): void {
    const def = cityZoneDef(this.zoneId);
    const th = def.theme;
    const mode = def.props;
    const g = new THREE.Group();
    g.userData.noPick = true;
    this.envGroup = g;
    this.scene.add(g);

    const b = new MeshBuilder();
    // Ground + plaza paving, recolored per zone.
    b.add(P.box(28, 0.3, 20), th.grass, { pos: [0, -0.21, -2], outline: 0.04 });
    b.add(P.box(14.6, 0.2, 10.2), th.paveA, { pos: [0, -0.1, 0.1], outline: 0.04 });
    for (let ix = 0; ix < 7; ix++) {
      for (let iz = 0; iz < 5; iz++) {
        if ((ix + iz) % 2 === 0) continue;
        b.add(P.box(1.9, 0.03, 1.9), th.paveB, { pos: [-6 + ix * 2 + 0.0, 0.006, -4.1 + iz * 2 + 1.0], kind: 'flat', noOutline: true });
      }
    }
    for (let ix = -4; ix <= 4; ix++) {
      b.add(P.box(0.045, 0.02, 9.8), th.paveLine, { pos: [ix * 1.7, 0.015, 0.1], kind: 'flat', noOutline: true });
    }
    for (let iz = -2; iz <= 3; iz++) {
      b.add(P.box(14.0, 0.02, 0.045), th.paveLine, { pos: [0, 0.015, iz * 1.8 - 0.4], kind: 'flat', noOutline: true });
    }
    const curbCol = mode === 'winter' ? 0xeef4fb : mode === 'rooftop' ? 0xc9b8a4 : 0xfff6e8;
    for (const sx of [-1, 1]) {
      b.add(P.box(0.34, 0.26, 10.4), curbCol, { pos: [sx * 7.42, 0.02, 0.1], outline: 0.045 });
    }
    b.add(P.box(15.2, 0.26, 0.34), curbCol, { pos: [0, 0.02, 5.32], outline: 0.045 });
    b.add(P.box(15.2, 0.26, 0.34), curbCol, { pos: [0, 0.02, -5.12], outline: 0.045 });

    // Fountain base structure (shared layout + ledges across all zones).
    const fx = FOUNTAIN.x;
    const fz = FOUNTAIN.z;
    const stone = mode === 'winter' ? 0xe6eef5 : mode === 'rooftop' ? 0xd9c9b6 : C.stone;
    const stoneDark = mode === 'winter' ? 0xc9d6e3 : mode === 'rooftop' ? 0xbfae9a : C.stoneDark;
    b.add(P.cyl(FOUNTAIN.radius + 0.28, FOUNTAIN.radius + 0.36, 0.14, 24), mode === 'station' ? 0xe4ddd2 : 0xfff6e8, { pos: [fx, 0.07, fz], outline: 0.045 });
    b.add(P.cyl(FOUNTAIN.radius, FOUNTAIN.radius + 0.08, 0.5, 24), stone, { pos: [fx, 0.32, fz], outline: 0.055 });
    b.add(P.torus(FOUNTAIN.radius - 0.06, 0.1, 7, 28), mode === 'station' ? 0xf1e9dc : 0xfff6e8, { pos: [fx, 0.57, fz], rot: [Math.PI / 2, 0, 0], outline: 0.045 });
    b.add(P.cyl(0.42, 0.55, 0.62, 14), stone, { pos: [fx, 0.86, fz], outline: 0.055 });
    b.add(P.cyl(0.68, 0.36, 0.2, 16), mode === 'station' ? 0xf1e9dc : 0xfff6e8, { pos: [fx, 1.18, fz], outline: 0.055 });
    b.add(P.cyl(0.2, 0.26, 0.26, 10), stone, { pos: [fx, 1.38, fz], outline: 0.05 });
    b.add(P.sph(0.16, 10, 8), mode === 'station' ? 0xf1e9dc : 0xfff6e8, { pos: [fx, 1.56, fz], outline: 0.055 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      b.add(P.sph(0.17, 8, 6), stoneDark, { pos: [fx + Math.cos(a) * (FOUNTAIN.radius + 0.3), 0.14, fz + Math.sin(a) * (FOUNTAIN.radius + 0.3)], scale: [1.2, 0.55, 1.2], noOutline: true });
    }

    if (mode === 'park') {
      // Park Plaza: hedges, pastel houses, bunting.
      b.add(P.box(3.6, 0.75, 1.2), th.leafDeep, { pos: [-3.9, 0.32, -5.6], outline: 0.045 });
      b.add(P.box(3.6, 0.75, 1.2), th.leafDeep, { pos: [3.9, 0.32, -5.6], outline: 0.045 });
      for (let i = 0; i < 5; i++) {
        b.add(P.sph(0.55, 10, 7), i % 2 ? th.leaf : th.leafDeep, { pos: [-5.4 + i * 0.76, 0.78, -5.6 + (i % 2 ? 0.08 : -0.04)], scale: [1.1, 0.8, 0.9], noOutline: true });
        b.add(P.sph(0.55, 10, 7), i % 2 ? th.leafDeep : th.leaf, { pos: [2.25 + i * 0.76, 0.78, -5.6 + (i % 2 ? -0.04 : 0.08)], scale: [1.1, 0.8, 0.9], noOutline: true });
      }
      const buildings: Array<[number, number, number, number, number]> = [
        [-9.2, 5.2, 3.6, 3.2, 0xffd9c2], [-5.2, 3.6, 3.0, 2.6, 0xcfe6f7], [-1.6, 2.8, 3.2, 2.4, 0xffe8b5],
        [2.1, 3.5, 3.2, 2.8, 0xcbe8d8], [5.8, 4.8, 3.6, 3.1, 0xf7d6dc], [9.6, 3.2, 3.2, 2.7, 0xffe2c2],
      ];
      for (const [x, h, w, d, col] of buildings) {
        b.add(P.box(w, h, d), col, { pos: [x, h / 2, -10.4 - d * 0.2], outline: 0.03 });
        b.add(P.cone(w * 0.78, 1.1, 4), 0xd98a76, { pos: [x, h + 0.52, -10.4 - d * 0.2], rot: [0, Math.PI / 4, 0], outline: 0.03 });
        for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
          b.add(P.box(0.55, 0.62, 0.05), 0xfff8ea, { pos: [x - w * 0.22 + c * w * 0.44, 1.2 + r * 1.35, -10.4 - d * 0.2 + d / 2 + 0.03], kind: 'flat', noOutline: true });
        }
      }
      for (let i = 0; i < 11; i++) {
        const x = -3.0 + i * 0.6;
        const y = 2.72 + Math.sin((i / 10) * Math.PI) * 0.32;
        const col = [PALETTE.coral, PALETTE.sunshine, PALETTE.teal, PALETTE.lavender, 0xff9fc0][i % 5];
        b.add(P.cone(0.17, 0.34, 4), col, { pos: [x, y, -5.4], rot: [Math.PI, Math.PI / 4, 0], kind: 'flat', noOutline: true });
      }
      b.add(P.box(7.2, 0.035, 0.035), C.iron, { pos: [0, 2.98, -5.4], kind: 'flat', noOutline: true });
    } else if (mode === 'rooftop') {
      // Rooftop Terrace: brick parapet, skyline, water tank, skylights, vents and AC units.
      b.add(P.box(15.4, 0.55, 0.34), 0xb5654a, { pos: [0, 0.28, -5.0], outline: 0.045 });
      b.add(P.box(0.34, 0.55, 9.6), 0xb5654a, { pos: [-7.2, 0.28, 0.1], outline: 0.045 });
      b.add(P.box(0.34, 0.55, 9.6), 0xb5654a, { pos: [7.2, 0.28, 0.1], outline: 0.045 });
      for (let i = 0; i < 9; i++) b.add(P.box(0.3, 0.52, 0.44), i % 2 ? 0xc97a5d : 0xa85c43, { pos: [-6.8 + i * 1.7, 0.28, -5.0], outline: 0.03 });
      const skyline: Array<[number, number, number, number, number]> = [
        [-11, 7.4, 4.2, 3, 0x9fb6c9], [-5.6, 9.2, 3.8, 3, 0xb7c9d8], [-0.4, 6.2, 3.4, 3, 0x8fa8bd],
        [4.8, 8.6, 4.0, 3, 0xa9bfd0], [10.6, 7.0, 4.2, 3, 0x93aec4],
      ];
      for (const [x, h, w, d, col] of skyline) {
        b.add(P.box(w, h, d), col, { pos: [x, h / 2, -12.2 - (Math.abs(x) % 3) * 0.4], outline: 0.03 });
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
          b.add(P.box(0.5, 0.5, 0.05), (r + c) % 3 === 0 ? 0xfff3c4 : 0xdcebf6, { pos: [x - w * 0.28 + c * w * 0.28, 1.4 + r * 1.5, -12.2 - (Math.abs(x) % 3) * 0.4 + d / 2 + 0.03], kind: 'flat', noOutline: true });
        }
      }
      // Skylights set into the deck (flat glass with chunky frames).
      for (const [sx, sz] of [[-4.6, 1.35], [4.5, -1.9]] as Array<[number, number]>) {
        b.add(P.box(2.0, 0.12, 1.35), 0x7d8a97, { pos: [sx, 0.06, sz], outline: 0.045 });
        b.add(P.box(1.66, 0.04, 1.02), 0xaee0f2, { pos: [sx, 0.125, sz], kind: 'glass', noOutline: true });
        b.add(P.box(0.08, 0.05, 1.02), 0x7d8a97, { pos: [sx, 0.14, sz], kind: 'flat', noOutline: true });
      }
      // Vent stacks.
      for (const [vx, vz] of [[-6.1, -4.0], [6.05, -3.9]] as Array<[number, number]>) {
        b.add(P.cyl(0.2, 0.24, 1.15, 10), 0x8a97a3, { pos: [vx, 0.575, vz], outline: 0.05 });
        b.add(P.cyl(0.34, 0.3, 0.16, 10), 0x6f7c88, { pos: [vx, 1.22, vz], outline: 0.045 });
      }
      // AC unit + water tank landmark.
      b.add(P.box(1.1, 0.75, 0.85), 0xcfd8df, { pos: [6.25, 0.375, 3.7], outline: 0.05 });
      b.add(P.cyl(0.32, 0.32, 0.06, 12), 0x6f7c88, { pos: [6.25, 0.77, 3.7], outline: 0.04 });
      b.add(P.cyl(0.85, 0.9, 1.4, 14), 0x9c6a44, { pos: [-9.0, 2.3, -6.6], outline: 0.05 });
      b.add(P.cone(0.95, 0.55, 14), 0x7e5236, { pos: [-9.0, 3.28, -6.6], outline: 0.05 });
      for (const [lx, lz] of [[-8.5, -6.0], [-9.5, -6.0], [-8.5, -7.2], [-9.5, -7.2]] as Array<[number, number]>) {
        b.add(P.box(0.1, 1.6, 0.1), C.iron, { pos: [lx, 0.8, lz], outline: 0.04 });
      }
    } else if (mode === 'station') {
      // Train Station Steps: station wall, clock, pillars, striped awnings and platform edge.
      b.add(P.box(19, 4.4, 1.3), 0xdcb999, { pos: [0, 2.2, -8.3], outline: 0.04 });
      b.add(P.box(19.6, 0.42, 2.1), 0x9c6a44, { pos: [0, 4.55, -8.1], outline: 0.05 });
      b.add(P.box(18.2, 0.16, 1.5), 0xe9d6c0, { pos: [0, 1.1, -7.6], outline: 0.03 });
      for (let i = 0; i < 4; i++) {
        b.add(P.box(2.3, 1.3, 0.08), 0xbfe3f2, { pos: [-6.3 + i * 4.2, 2.7, -7.62], kind: 'flat', outline: 0.04 });
        b.add(P.box(2.3, 0.12, 0.12), 0x9c6a44, { pos: [-6.3 + i * 4.2, 2.0, -7.56], kind: 'flat', noOutline: true });
      }
      // Big station clock.
      b.add(P.cyl(0.62, 0.62, 0.14, 18), 0xfff6e8, { pos: [0, 3.35, -7.5], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
      b.add(P.box(0.07, 0.42, 0.05), 0x3d3a44, { pos: [0, 3.5, -7.4], kind: 'flat', noOutline: true });
      b.add(P.box(0.32, 0.07, 0.05), 0x3d3a44, { pos: [0.13, 3.35, -7.4], kind: 'flat', noOutline: true });
      // Departure board.
      b.add(P.box(2.6, 0.8, 0.12), 0x3d4450, { pos: [0, 2.45, -6.4], outline: 0.05 });
      for (let i = 0; i < 3; i++) b.add(P.box(2.2, 0.09, 0.04), i === 0 ? 0xffd166 : 0xbfe9d2, { pos: [0, 2.65 - i * 0.2, -6.32], kind: 'flat', noOutline: true });
      for (const px of [-2.2, 2.2]) b.add(P.box(0.12, 2.05, 0.12), C.iron, { pos: [px, 1.02, -6.4], outline: 0.04 });
      // Stone pillars along the back edge.
      for (const px of [-5.6, -2.8, 2.8, 5.6]) {
        b.add(P.cyl(0.24, 0.28, 3.0, 10), 0xe9dfd2, { pos: [px, 1.5, -4.7], outline: 0.05 });
        b.add(P.box(0.72, 0.18, 0.72), 0xd3c6b5, { pos: [px, 3.06, -4.7], outline: 0.045 });
        b.add(P.box(0.72, 0.16, 0.72), 0xd3c6b5, { pos: [px, 0.08, -4.7], outline: 0.045 });
      }
      // Platform safety stripe.
      b.add(P.box(13.2, 0.03, 0.22), 0xffd166, { pos: [0, 0.022, 4.35], kind: 'flat', noOutline: true });
    } else {
      // Winter Plaza: frosty skyline, snowy roofs, snow mounds and bare shrubs.
      const buildings: Array<[number, number, number, number, number]> = [
        [-9.2, 5.2, 3.6, 3.2, 0xc9d7e6], [-5.2, 3.6, 3.0, 2.6, 0xd9e4f0], [-1.6, 2.8, 3.2, 2.4, 0xe4dfe6],
        [2.1, 3.5, 3.2, 2.8, 0xc4d6e6], [5.8, 4.8, 3.6, 3.1, 0xd6dfec], [9.6, 3.2, 3.2, 2.7, 0xdfe6ef],
      ];
      for (const [x, h, w, d, col] of buildings) {
        b.add(P.box(w, h, d), col, { pos: [x, h / 2, -10.4 - d * 0.2], outline: 0.03 });
        b.add(P.cone(w * 0.78, 1.1, 4), 0xf4f8fc, { pos: [x, h + 0.52, -10.4 - d * 0.2], rot: [0, Math.PI / 4, 0], outline: 0.03 });
        b.add(P.box(w * 0.86, 0.2, d * 0.8), 0xf6fafe, { pos: [x, h + 0.06, -10.4 - d * 0.2], outline: 0.03 });
        for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
          b.add(P.box(0.55, 0.62, 0.05), (r + c) % 2 === 0 ? 0xfff1bf : 0xffe7a6, { pos: [x - w * 0.22 + c * w * 0.44, 1.2 + r * 1.35, -10.4 - d * 0.2 + d / 2 + 0.03], kind: 'flat', noOutline: true });
        }
      }
      // Snow mounds at the plaza corners.
      for (const [sx, sz, sc] of [[-6.3, 4.3, 1.0], [6.2, 4.2, 0.9], [-6.2, -4.1, 0.8], [6.1, -4.2, 1.05], [0, -4.7, 0.7]] as Array<[number, number, number]>) {
        b.add(P.sph(0.55 * sc, 10, 7), 0xf7fbff, { pos: [sx, 0.12, sz], scale: [1.5, 0.42, 1.0], noOutline: true });
      }
      // Icicle-edge hedges replaced by frosted shrubs (static small ones).
      for (const [hx, hz] of [[-3.6, -5.5], [3.6, -5.5]] as Array<[number, number]>) {
        b.add(P.box(3.0, 0.5, 0.9), 0xd7e3ee, { pos: [hx, 0.25, hz], outline: 0.04 });
        b.add(P.box(3.1, 0.12, 1.0), 0xf7fbff, { pos: [hx, 0.56, hz], outline: 0.03 });
      }
      // Snow caps on the benches.
      for (const bench of BENCHES) {
        b.add(P.box(1.9, 0.07, 0.46), 0xf7fbff, { pos: [bench.x, 0.53, bench.z - 0.06], outline: 0.03 });
        b.add(P.box(1.95, 0.07, 0.2), 0xf7fbff, { pos: [bench.x, 0.9, bench.z - 0.27], rot: [0.32, 0, 0], outline: 0.03 });
      }
    }

    // Lamp posts (all zones; Winter gets a warm glowing globe).
    for (const [lx, lz] of [[-6.55, 3.6], [6.55, -2.2]] as Array<[number, number]>) {
      b.add(P.cyl(0.08, 0.12, 2.3, 8), C.iron, { pos: [lx, 1.15, lz], outline: 0.05 });
      b.add(P.cyl(0.24, 0.3, 0.12, 10), C.iron, { pos: [lx, 0.06, lz], outline: 0.05 });
      const r = mode === 'winter' ? 0.3 : 0.25;
      b.add(P.sph(r, 10, 8), mode === 'winter' ? 0xffe08a : 0xfff2b8, { pos: [lx, 2.5, lz], kind: 'flat', outline: 0.05 });
      if (mode === 'winter') b.add(P.sph(r * 1.45, 10, 8), 0xffe9a8, { pos: [lx, 2.5, lz], kind: 'flat', noOutline: true });
      b.add(P.cone(0.3, 0.18, 8), C.iron, { pos: [lx, 2.78, lz], outline: 0.05 });
    }

    const env = b.build();
    env.userData.noPick = true;
    g.add(env);

    // Props with independent transforms: benches + planters (all zones).
    for (const bench of BENCHES) {
      const bg = cityBenchGroup(bench);
      if (mode === 'winter') bg.position.y = 0.0;
      g.add(bg);
    }
    for (const planter of PLANTERS) {
      g.add(cityPlanterGroup(planter, mode === 'winter'));
    }

    // Station awnings over the two benches (striped fabric on slim posts).
    if (mode === 'station') {
      const ab = new MeshBuilder();
      for (const bench of BENCHES) {
        for (let i = 0; i < 6; i++) {
          const col = i % 2 === 0 ? PALETTE.coral : 0xfff4e0;
          ab.add(P.box(0.46, 0.08, 1.55), col, { pos: [bench.x - 1.15 + i * 0.46, 2.42 - Math.abs(bench.x - (bench.x - 1.15 + i * 0.46)) * 0, bench.z - 0.12], rot: [0.22, 0, 0], outline: 0.04 });
        }
        for (const sx of [-1.18, 1.18]) {
          ab.add(P.cyl(0.05, 0.06, 2.5, 7), C.iron, { pos: [bench.x + sx, 1.25, bench.z - 0.66], outline: 0.04 });
        }
      }
      const awn = ab.build();
      awn.userData.noPick = true;
      g.add(awn);
    }
    // Rooftop: clothesline of wind chimes / flag string for a lived-in roof feel.
    if (mode === 'rooftop') {
      const rb = new MeshBuilder();
      for (let i = 0; i < 7; i++) {
        const x = -2.4 + i * 0.8;
        const y = 2.6 + Math.sin((i / 6) * Math.PI) * 0.22;
        rb.add(P.box(0.3, 0.42, 0.04), [0xfff4e0, 0xaee0f2, 0xffd166, 0xf4b6b8][i % 4], { pos: [x, y, -5.3], rot: [0, 0, (i - 3) * 0.03], kind: 'flat', noOutline: true });
      }
      rb.add(P.box(5.6, 0.03, 0.03), C.iron, { pos: [0, 2.86, -5.3], kind: 'flat', noOutline: true });
      for (const px of [-2.9, 2.9]) rb.add(P.cyl(0.04, 0.05, 0.9, 6), C.iron, { pos: [px, 2.4, -5.3], outline: 0.03 });
      const rg = rb.build();
      rg.userData.noPick = true;
      g.add(rg);
    }

    // Trees (Park) or bare winter shrubs.
    const treeSpots: Array<[number, number, number]> = [
      [-8.4, -2.2, 1.15], [8.5, -1.6, 1.05], [-8.7, 3.2, 1.0], [8.3, 3.8, 1.12], [-6.4, -5.9, 0.92], [6.5, -5.9, 0.95],
    ];
    if (mode === 'park') {
      treeSpots.forEach(([x, z, sc], i) => {
        const t = cityTreeGroup(x, z, sc, i * 1.31);
        g.add(t.group);
        this.trees.push({ canopy: t.canopy, phase: t.phase });
      });
    } else if (mode === 'winter') {
      for (const [x, z, sc] of treeSpots) {
        const sb = new MeshBuilder();
        sb.add(P.cyl(0.1 * sc, 0.16 * sc, 1.3 * sc, 7), 0x8a6a52, { pos: [0, 0.65 * sc, 0], outline: 0.045 });
        for (const [rx, rz, ang] of [[0.32, 0, -0.65], [-0.3, 0.1, 0.6], [0.05, 0.28, 0.1]] as Array<[number, number, number]>) {
          sb.add(P.cyl(0.04 * sc, 0.07 * sc, 0.85 * sc, 6), 0x8a6a52, { pos: [rx * sc, 1.3 * sc + 0.15, rz * sc], rot: [rz ? 0.7 : 0, 0, ang], outline: 0.04 });
        }
        sb.add(P.sph(0.26 * sc, 8, 6), 0xf7fbff, { pos: [0, 1.36 * sc, 0], scale: [1.5, 0.55, 1.3], noOutline: true });
        const sg = sb.build();
        sg.position.set(x, 0, z);
        sg.userData.noPick = true;
        g.add(sg);
      }
    }
  }

  private buildFountainWater(): void {
    const fx = FOUNTAIN.x;
    const fz = FOUNTAIN.z;
    const addWater = (r: number, y: number): void => {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 28), this.waterMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(fx, y, fz);
      mesh.userData.noPick = true;
      mesh.raycast = () => {};
      this.scene.add(mesh);
      this.waterMeshes.push({ mesh, baseX: 0 });
    };
    addWater(FOUNTAIN.radius - 0.16, 0.575);
    addWater(0.5, 1.27);
    // Little glints on the fountain surface (one merged flat mesh)
    const gb = new MeshBuilder();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      gb.add(P.sph(0.07, 6, 5), 0xffffff, { pos: [fx + Math.cos(a) * (0.55 + (i % 3) * 0.22), 0.59, fz + Math.sin(a) * (0.55 + (i % 3) * 0.2)], scale: [1.7, 0.16, 0.8], rot: [0, -a, 0], kind: 'flat', noOutline: true });
    }
    const glints = gb.build();
    glints.userData.noPick = true;
    glints.traverse((o) => { o.userData.noPick = true; });
    this.scene.add(glints);
  }

  private buildSkyDetails(): void {
    const sg = new THREE.Group();
    sg.userData.noPick = true;
    this.skyGroup = sg;
    this.scene.add(sg);
    const zone = cityZoneDef(this.zoneId);
    // Clouds
    for (let i = 0; i < 5; i++) {
      const cb = new MeshBuilder();
      const s = 0.8 + (i % 3) * 0.25;
      cb.add(P.sph(1.1 * s, 12, 8), 0xffffff, { pos: [0, 0, 0], scale: [1.5, 0.75, 0.9], noOutline: true });
      cb.add(P.sph(0.8 * s, 10, 7), 0xffffff, { pos: [1.0 * s, 0.12 * s, 0.05], scale: [1.3, 0.8, 0.9], noOutline: true });
      cb.add(P.sph(0.72 * s, 10, 7), 0xf4fbff, { pos: [-0.95 * s, -0.08 * s, 0], scale: [1.3, 0.8, 0.9], noOutline: true });
      const g = cb.build();
      g.position.set(-9 + i * 4.6, 6.6 + (i % 2) * 1.0, -15 - (i % 3));
      g.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
      sg.add(g);
      this.clouds.push(g);
    }
    // Distant hills/trees silhouette band
    if (zone.props === 'park' || zone.props === 'winter') {
      const hb = new MeshBuilder();
      const hillA = zone.props === 'winter' ? 0xdbe6f1 : 0x9fd7a1;
      const hillB = zone.props === 'winter' ? 0xcddbe9 : 0x8acb98;
      for (let i = 0; i < 9; i++) {
        hb.add(P.sph(2.2 + (i % 3) * 0.5, 10, 7), i % 2 ? hillA : hillB, { pos: [-14 + i * 3.5, -0.6, -13.5 - (i % 2)], scale: [1.2, 0.9, 0.8], noOutline: true });
      }
      const hills = hb.build();
      hills.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
      sg.add(hills);
    }
  }

  // ---- Sync with store state -------------------------------------------------------

  syncBirds(birds: Pigeon[], state: SaveState): void {
    this.birdsRef = birds;
    const alive = new Set<string>();
    const city = state.city;
    for (const bird of birds) {
      if (bird.roomId !== 'city') continue;
      alive.add(bird.id);
      let rt = this.rigs.get(bird.id);
      const visualSig = `${bird.morph}|${bird.lifeStage}|${bird.ailment}|${bird.treatmentStage}|${bird.wrapStyleId ?? ''}|${bird.hasPermanentDisability}|${bird.disabilityType ?? ''}|${bird.isContagious}|${bird.idBandColor ?? ''}|${bird.hasRescueLegBand}|${bird.sex ?? ''}|${bird.paintColor ?? ''}`;
      if (!rt || rt.rig.morph !== bird.morph) {
        if (rt) {
          this.birdsGroup.remove(rt.rig.root);
          rt.rig.dispose();
        }
        const rig = makeRigForBird(bird);
        rig.root.userData.birdId = bird.id;
        const pick = new THREE.Mesh(this.pickHelperGeo, this.pickHelperMat);
        pick.position.set(0, 0.42, 0);
        pick.userData.birdId = bird.id;
        rig.root.add(pick);
        this.birdsGroup.add(rig.root);
        rt = { rig, visualSig, x: bird.pos[0], y: bird.pos[1], z: bird.pos[2], yaw: 0, snap: true, hidden: false, haloKey: '', peckFlickAt: 0 };
        this.rigs.set(bird.id, rt);
      } else if (rt.visualSig !== visualSig) {
        rt.visualSig = visualSig;
        rt.rig.setBird(bird);
      }
      rt.hidden = !!bird.inCarrier;
      rt.rig.root.visible = !rt.hidden;

      const onLedge = bird.pos[1] > 0.2 || !!city?.retryLedgeByBird?.[bird.id];
      const firstSpecial = guideStringfootId(state) === bird.id;
      let haloKey = '';
      let haloColor = 0xffb347;
      if (firstSpecial) { haloKey = 'first'; haloColor = 0xffb347; }
      else if (bird.isAlumni) { haloKey = 'alumni'; haloColor = 0x63c7ff; }
      else if (onLedge) { haloKey = 'retry'; haloColor = 0xffb347; }
      if (rt.haloKey !== haloKey) {
        rt.haloKey = haloKey;
        rt.rig.setHalo(!!haloKey, haloColor);
      }
      // Face the plaza when perched on a ledge.
      if (onLedge && rt.snap) {
        rt.yaw = Math.atan2(FOUNTAIN.x - bird.pos[0], FOUNTAIN.z - bird.pos[2]);
      }
    }
    for (const [id, rt] of [...this.rigs]) {
      if (!alive.has(id)) {
        this.birdsGroup.remove(rt.rig.root);
        rt.rig.dispose();
        this.rigs.delete(id);
      }
    }
  }

  syncPiles(city: CitySession | null): void {
    this.cityRef = city;
    const sig = city
      ? JSON.stringify([
          city.piles.map((p) => [p.id, p.food, Math.round(p.x * 20), Math.round(p.z * 20), Math.round(p.radius * 20)]),
          city.breadPile ? [Math.round(city.breadPile.x * 20), Math.round(city.breadPile.z * 20), Math.round(city.breadPile.radius * 20)] : null,
        ])
      : '';
    if (sig === this.pileSig) return;
    this.pileSig = sig;
    this.clearGroup(this.pilesGroup);
    if (!city) return;
    const b = new MeshBuilder();
    let seed = city.tripStamp % 100000;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const addSeeds = (pile: { x: number; z: number; radius: number }, color: number, count: number, crust?: number): void => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * Math.PI * 2;
        const rr = pile.radius * (0.15 + 0.8 * Math.sqrt(rnd()));
        const px = pile.x + Math.cos(a) * rr;
        const pz = pile.z + Math.sin(a) * rr;
        if (Math.hypot(px - FOUNTAIN.x, pz - FOUNTAIN.z) < FOUNTAIN.radius * 0.75) continue;
        const sz = 0.055 + rnd() * 0.055;
        b.add(P.sph(sz, 6, 4), crust && i % 3 === 0 ? crust : color, {
          pos: [px, 0.055 + rnd() * 0.02, pz],
          scale: [1.35, 0.55, 0.9],
          rot: [0, rnd() * 6.28, 0],
          noOutline: true,
        });
      }
    };
    for (const pile of city.piles) {
      const def = FOODS[pile.food as keyof typeof FOODS];
      const color = new THREE.Color(def?.color ?? '#d9b26f').getHex();
      addSeeds(pile, color, 18);
      // A few larger cluster pieces in the center for a dense-pile read
      for (let i = 0; i < 3; i++) {
        const a = rnd() * Math.PI * 2;
        b.add(P.sph(0.085, 6, 4), color, { pos: [pile.x + Math.cos(a) * pile.radius * 0.25, 0.07, pile.z + Math.sin(a) * pile.radius * 0.25], scale: [1.3, 0.5, 1], noOutline: true });
      }
    }
    const bp = city.breadPile as { x: number; z: number; radius: number } | null;
    if (bp) {
      seed = 777;
      addSeeds(bp, 0xf4d08f, 12, 0xd9a55a);
      for (let i = 0; i < 6; i++) {
        const a = rnd() * Math.PI * 2;
        const rr = bp.radius * 0.6 * Math.sqrt(rnd());
        b.add(P.box(0.18 + rnd() * 0.1, 0.1, 0.15 + rnd() * 0.1), i % 2 ? 0xf2c97a : 0xe6b25f, {
          pos: [bp.x + Math.cos(a) * rr, 0.085, bp.z + Math.sin(a) * rr],
          rot: [0, rnd() * 3, 0],
          noOutline: true,
        });
      }
    }
    const g = b.build();
    g.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
    this.pilesGroup.add(g);
  }

  /** v1.24: seed color of the pile a pecking bird stands at, or null when it is not at bait. */
  private peckColorAt(x: number, z: number): number | null {
    const city = this.cityRef;
    if (!city) return null;
    for (const pile of city.piles) {
      if (Math.hypot(x - pile.x, z - pile.z) <= pile.radius + 0.5) {
        return new THREE.Color(FOODS[pile.food as keyof typeof FOODS]?.color ?? '#d9b26f').getHex();
      }
    }
    const bp = city.breadPile;
    if (bp && Math.hypot(x - bp.x, z - bp.z) <= bp.radius + 0.5) return 0xf4d08f;
    return null;
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      disposeTree(child, false);
    }
  }

  // ---- Per-frame update -------------------------------------------------------------

  update(dt: number, animProvider?: (birdId: string) => string | undefined): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.time += step;
    this.particles.update(step);

    // Foliage and clouds
    for (const t of this.trees) {
      t.canopy.rotation.z = Math.sin(this.time * 0.8 + t.phase) * 0.025;
      t.canopy.position.x = Math.sin(this.time * 0.55 + t.phase) * 0.05;
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.position.x += step * (0.12 + (i % 3) * 0.04);
      if (c.position.x > 14) c.position.x = -14;
    }
    // Water shimmer
    this.waterMat.opacity = 0.86 + Math.sin(this.time * 1.8) * 0.05;
    for (const w of this.waterMeshes) {
      w.mesh.scale.setScalar(1 + Math.sin(this.time * 1.4 + w.baseX) * 0.006);
    }
    // Wave 2: wind-swept feathers drift across rooftop and winter zones.
    if (cityZoneDef(this.zoneId).spawn.windFeathers) {
      this.windAccum += step;
      if (this.windAccum >= BALANCE.CITY.windFeatherIntervalSec) {
        this.windAccum = 0;
        this.particles.burst('feathers', -6 + Math.random() * 4, 1.3 + Math.random() * 1.4, -2.5 + Math.random() * 5, 1);
      }
    } else {
      this.windAccum = 0;
    }
    // Gentle fountain spray
    this.sprayAccum += step;
    if (this.sprayAccum >= 0.38) {
      this.sprayAccum = 0;
      this.particles.burst('splash', FOUNTAIN.x + (Math.random() - 0.5) * 0.2, 1.55, FOUNTAIN.z, 2);
    }

    // Aim pulse
    if (this.aimVisible) {
      const p = 1 + Math.sin(this.time * 7) * 0.035;
      this.aim.ring.scale.setScalar(this.aim.ring.userData.radius * p);
      this.aim.spread.scale.setScalar(this.aim.spread.userData.radius * (2 - p));
    }

    // Rigs follow store positions smoothly
    for (const bird of this.birdsRef) {
      if (bird.roomId !== 'city') continue;
      const rt = this.rigs.get(bird.id);
      if (!rt) continue;
      const tx = bird.pos[0];
      const ty = bird.pos[1];
      const tz = bird.pos[2];
      const dx = tx - rt.x;
      const dz = tz - rt.z;
      const jump = Math.hypot(dx, dz);
      if (rt.snap || Math.abs(ty - rt.y) > 0.25 || jump > 3.2) {
        rt.x = tx; rt.y = ty; rt.z = tz;
        rt.snap = false;
        if (jump > 0.05) rt.yaw = Math.atan2(dx, dz);
      } else {
        const k = 1 - Math.exp(-9 * step);
        rt.x += dx * k;
        rt.y += (ty - rt.y) * (1 - Math.exp(-11 * step));
        rt.z += dz * k;
      }
      const moving = Math.hypot(tx - rt.x, tz - rt.z) > 0.03;
      const hint = animProvider?.(bird.id);
      if (moving) {
        rt.yaw = easeAngle(rt.yaw, Math.atan2(tx - rt.x, tz - rt.z), Math.min(1, step * 10));
      } else if (hint === 'glance') {
        // v1.24: a city bird pauses and turns to look at the player.
        rt.yaw = easeAngle(rt.yaw, Math.atan2(CITY_PLAYER_SPOT.x - rt.x, CITY_PLAYER_SPOT.z - rt.z), Math.min(1, step * 6));
      } else if (rt.y > 0.2) {
        // v1.24: birds sitting on a bench seat or the fountain edge face out over the plaza.
        const spot = nearestPerchSpot(rt.x, rt.z, rt.y);
        if (spot) rt.yaw = easeAngle(rt.yaw, spot.yaw, Math.min(1, step * 4));
      }
      rt.rig.root.position.set(rt.x, rt.y, rt.z);
      rt.rig.root.rotation.y = rt.yaw;

      if (!rt.hidden) {
        let anim: string;
        if (bird.pos[1] > 0.2 && !animProvider) anim = 'idle';
        else if (hint) anim = hint;
        else if (moving) anim = bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' || bird.hasPermanentDisability ? 'hop_limp' : 'walk';
        else anim = 'idle';
        rt.rig.setAnimState(anim as any);
        rt.rig.update(step);
        // v1.24: pecking at seeds flicks tiny seed bits at the beak.
        if (anim === 'peck' && rt.y < 0.15 && this.cityRef && this.time >= rt.peckFlickAt) {
          const color = this.peckColorAt(rt.x, rt.z);
          if (color != null) {
            rt.peckFlickAt = this.time + 0.22 + Math.random() * 0.24;
            this.particles.burst('seeds', rt.x + Math.sin(rt.yaw) * 0.34, rt.y + 0.1, rt.z + Math.cos(rt.yaw) * 0.34, 2, color);
          }
        }
      }
    }
  }

  // ---- Aim preview ------------------------------------------------------------------

  showAim(fromWorld: { x: number; y: number; z: number }, toWorld: { x: number; z: number }, radius: number, food: string): void {
    const clampX = Math.max(CITY_BOUNDS.minX, Math.min(CITY_BOUNDS.maxX, toWorld.x));
    const clampZ = Math.max(CITY_BOUNDS.minZ, Math.min(CITY_BOUNDS.maxZ, toWorld.z));
    const clampR = Math.max(0.38, Math.min(3.0, radius));
    const foodColor = new THREE.Color(FOODS[food as keyof typeof FOODS]?.color ?? '#ff8066').getHex();
    const ringMat = this.aim.ring.material as THREE.MeshBasicMaterial;
    const spreadMat = this.aim.spread.material as THREE.MeshBasicMaterial;
    const lineMat = this.aim.line.material as THREE.LineBasicMaterial;
    const dotMat = this.aim.dot.material as THREE.MeshBasicMaterial;
    ringMat.color.set(foodColor);
    spreadMat.color.set(0xff8066);
    lineMat.color.set(0xfff2c4);
    dotMat.color.set(0xff8066);

    const startX = fromWorld.x * 0.55;
    const startZ = Math.min(4.4, Math.max(fromWorld.z + 1.2, 3.4));
    const N = 24;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const x = startX + (clampX - startX) * t;
      const z = startZ + (clampZ - startZ) * t;
      const y = 0.15 + Math.sin(t * Math.PI) * (1.15 - 0.25 * t) + (1 - t) * 0.25;
      this.aim.points[i * 3] = x;
      this.aim.points[i * 3 + 1] = y;
      this.aim.points[i * 3 + 2] = z;
    }
    (this.aim.line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.aim.line.geometry.computeBoundingSphere();
    this.aim.ring.position.set(clampX, 0.06, clampZ);
    this.aim.ring.userData.radius = clampR * 0.55;
    this.aim.ring.scale.setScalar(this.aim.ring.userData.radius);
    this.aim.spread.position.set(clampX, 0.055, clampZ);
    this.aim.spread.userData.radius = clampR;
    this.aim.spread.scale.setScalar(clampR);
    this.aim.dot.position.set(clampX, 0.065, clampZ);
    this.aim.dot.scale.setScalar(0.1 + clampR * 0.05);
    this.aim.line.visible = true;
    this.aim.ring.visible = true;
    this.aim.spread.visible = true;
    this.aim.dot.visible = true;
    this.aimVisible = true;
  }

  hideAim(): void {
    this.aimVisible = false;
    this.aim.line.visible = false;
    this.aim.ring.visible = false;
    this.aim.spread.visible = false;
    this.aim.dot.visible = false;
  }

  burst(kind: string, x: number, y: number, z: number, count = 10, color?: number): void {
    this.particles.burst(kind, x, y, z, count, color);
  }

  getBirdWorldPos(birdId: string): { x: number; y: number; z: number } | null {
    const rt = this.rigs.get(birdId);
    if (rt) return { x: rt.x, y: rt.y + 0.55, z: rt.z };
    const bird = this.birdsRef.find((b) => b.id === birdId);
    if (bird) return { x: bird.pos[0], y: bird.pos[1] + 0.55, z: bird.pos[2] };
    return null;
  }

  triggerWiggle(birdId: string): void {
    const rt = this.rigs.get(birdId);
    if (rt) {
      rt.rig.setAnimState('bow_spin');
      this.burst('feathers', rt.x, rt.y + 0.45, rt.z, 3);
    }
  }

  getLabels(state: SaveState, selectedBirdId?: string | null): CityLabel[] {
    const labels: CityLabel[] = [];
    const city = state.city;
    if (!city) return labels;
    for (const bird of state.birds) {
      if (bird.roomId !== 'city' || bird.inCarrier) continue;
      const world = { x: bird.pos[0], y: bird.pos[1] + 0.95, z: bird.pos[2] };
      if (city.alumniBirdId === bird.id && bird.isAlumni) {
        labels.push({ id: `alum_${bird.id}`, text: city.alumniWaveAwarded ? `${bird.name} (Alumni)` : `Alumni ${bird.name}!`, sub: city.alumniWaveAwarded ? 'Welcome back' : 'Tap to wave hello', world, tone: 'good', action: city.alumniWaveAwarded ? undefined : 'alumni', birdId: bird.id });
      } else if (city.retryLedgeByBird[bird.id] != null && bird.ailment !== 'none') {
        labels.push({ id: `retry_${bird.id}`, text: `Try again: ${bird.name}`, sub: 'Tap for another gentle try', world, tone: 'warn', birdId: bird.id });
      } else if (guideStringfootId(state) === bird.id) {
        // v1.41: float the tutorial label higher so it never covers the little pigeon or its halo.
        // v1.50: the same clear label returns when the guided entry replays the rescue loop at step 4.
        labels.push({ id: `first_${bird.id}`, text: 'Stringfoot spotted!', sub: 'Tap to rescue gently', world: { x: bird.pos[0], y: bird.pos[1] + 1.35, z: bird.pos[2] }, tone: 'warn', birdId: bird.id });
      } else if (bird.ailment === 'event_painted') {
        // v1.30: painted event-release bird — tame, puzzled and easy to spot by its bright paint.
        labels.push({ id: `event_${bird.id}`, text: '🎨', sub: `Painted ${bird.paintColor === 'blue' ? 'blue' : 'pink'} · tame event bird`, world, tone: 'good', birdId: bird.id });
      } else if (bird.ailment === 'event_release_domestic' || bird.origin === 'event_release') {
        // v1.12: subtle puzzled "?" bob icon. Tame captive-bred bird, does not scatter.
        labels.push({ id: `event_${bird.id}`, text: '❓', sub: bird.isBandPresent ? 'Tame lost domestic · faint band' : 'Tame lost domestic · no band', world, tone: 'good', birdId: bird.id });
      } else if (selectedBirdId === bird.id) {
        // selection handled by UI card
      }
    }
    return labels;
  }

  dispose(): void {
    for (const rt of this.rigs.values()) rt.rig.dispose();
    this.rigs.clear();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m.userData?.shared || m === INK_OUTLINE_MATERIAL) continue;
          m.dispose();
        }
      }
    });
    this.particles.dispose();
    this.pickHelperGeo.dispose();
    this.pickHelperMat.dispose();
    this.scene.clear();
  }
}
