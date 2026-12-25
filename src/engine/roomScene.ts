import { WINDOW_PERCH_ROW, windowSillY } from '../state/grid';
import * as THREE from 'three';
import { AILMENTS, canBirdFly } from '../data/ailments';
import { WEATHER_LOOKS, type WeatherPreset } from './weatherSystem';
import { BALANCE } from '../data/balance';
import { getCatalogItem, PALETTES, type RoomPalette } from '../data/catalog';
import { dayKey, formatClock } from '../state/clock';
import { bowlWorldCenter, cellCenter, itemWorldCenter, spanCenter } from '../state/grid';
import { isQuarantined, quarantineSlotCount, SANITIZE_STEP_LABELS } from '../systems/contagion';
import { needsFinalCheck } from '../systems/genetics';
import { BATH_TIME_POOL_ID } from '../systems/bathTime';
import { ACHIEVEMENT_DEFS } from '../systems/draws';
import type { LightingState } from './lightingSystem';
import type { LooseProp, Nest, Pigeon, RoomState, RoomZoneId, SaveState, WallSide } from '../state/types';
import {
  ADOPT_GOODBYE, ADOPT_WALK, adoptGroundedTimeline, adoptHeartPoint, adoptLoopPoint, adoptStartAngle, adoptTimeline, adoptWalkPoint,
  benchActFor, canJoinWeatherJoy, eggNearHatch, eggWobbleRock, faceYaw, isNearTap, needsFirstHop, partyDancerCount, PERCH_Y, rainLineUp, RELEASE_FLIGHT, releaseLoopPoint, releaseSkyPoint, releaseStartAngle, releaseTimeline, ROOM_FUN,
  SOCIAL_EMOJI, socialKindForAnim, squabPeekWait, STAGE_FUN, STAGE_JOY_EMOJI, sunSway, swingRock,
  TOY_EMOJI, TOY_FUN, toySpotAt, WEATHER_FUN, WEATHER_JOY_EMOJI, weatherJoyForPreset, weatherJoySec,
  type AdoptTimeline, type ReleaseTimeline, type SocialMomentKind, type ToyKind, type ToySpot, type WeatherJoyKind,
} from '../systems/roomFun';
import { MeshBuilder, P } from './meshBuilder';
import { ParticlePool } from './particles';
import { PigeonRig, makeRigForBird } from './pigeonRig';
import { buildCrateMesh, buildFurnitureMesh, buildLoosePropMesh } from './propFactory';
import { canvasTexture, disposeTree, flatMat, getGradientMap, INK_OUTLINE_MATERIAL, PALETTE } from './toonMaterials';
import { floorDroppingView } from '../ui/droppingInspector';

type AnimHint =
  | 'idle' | 'walk' | 'hop_limp' | 'peck' | 'drink' | 'wing_bath_flop' | 'pancake_loaf'
  | 'bow_spin' | 'wing_slap' | 'carry_twig' | 'perch_sleep' | 'perch_wing_dry' | 'squab_beg' | 'triage_hold' | 'fly_loop'
  | 'quirk_tilt' | 'happy_dance' | 'rename_hop'
  | 'preen' | 'shoulder_nudge' | 'food_share' | 'tug_play' | 'spar_play' | 'hideout_peek' | 'window_peek'
  | 'rain_bathe' | 'sunbathe' | 'snow_puff'
  | 'squab_peek' | 'first_hop'
  | 'bench_flinch' | 'bench_relaxed' | 'bench_proud';

// v1.15 toy reactions: AI anims that give way to a small toy moment (swing, pool, hideout, window).
const TOY_REACT_HINTS = new Set(['idle', 'peck', 'pancake_loaf', 'perch_sleep', 'perch_wing_dry', 'bow_spin', 'wing_bath_flop']);

// v1.9 idle antics: each bird gets one stable random quirk from its id.
type QuirkId = 'peck' | 'shake' | 'tilt' | 'nap';
const QUIRK_IDS: QuirkId[] = ['peck', 'shake', 'tilt', 'nap'];
const QUIRK_ANIM: Record<QuirkId, AnimHint> = { peck: 'peck', shake: 'wing_slap', tilt: 'quirk_tilt', nap: 'pancake_loaf' };
function quirkForBird(id: string): QuirkId {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return QUIRK_IDS[h % QUIRK_IDS.length];
}
function quirkSeed(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 33) + id.charCodeAt(i)) >>> 0;
  return (h % 400) / 100;
}

export const BENCH_ANCHOR = { x: -4.23, y: 1.075, z: -3.96 };
export const DOOR_ANCHOR = { x: 4.0, y: 2.35, z: -4.72 };
export const CRATE_LANDING = { x: 4.0, z: -3.12 };
/** v1.14: the little portable radio by the back wall (indoor rooms and the aviary). Tap it for a dance party. */
export const RADIO_ANCHOR = { x: 1.88, y: 0, z: -4.55 };
const ROOM_HALF = 5;

const COL = {
  wood: 0xc98d5c, woodDark: 0x9c6a44, woodLight: 0xe2b385,
  cream: 0xfff6e8, white: 0xfffbf4, coral: 0xff8066, coralDeep: 0xe86750,
  yellow: 0xffd166, gold: 0xffbd45, teal: 0x45b6a5, tealDeep: 0x2f9789, sky: 0x8ecae6,
  water: 0x86d9ea, leaf: 0x6fbf73, leafDeep: 0x3f9460, seed: 0xd9b26f, dark: 0x4a362c,
  pink: 0xffb7cc, purple: 0xc9b8f0, paper: 0xffe9d2, tan: 0xd7b074,
};

const PANE_MATS = [0xfff3e0, 0xffe4c9, 0xf3e6d4, 0xfff7ee, 0xffeed8, 0xfff1e2];

/** Wave 3: daytime sky colour behind the Outdoor Aviary. */
const AVIARY_SKY = 0xa9dcf5;

export interface RoomLabel {
  id: string;
  text: string;
  sub?: string;
  world: { x: number; y: number; z: number };
  tone?: 'info' | 'good' | 'warn' | 'bad';
  kind?: 'hotspot' | 'alert' | 'checkin' | 'crate' | 'egg' | 'recover' | 'isolate' | 'bath' | 'feather';
}

interface RigRuntime {
  rig: PigeonRig;
  visualSig: string;
  mode: 'floor' | 'pending' | 'quarantine' | 'nest';
  x: number; y: number; z: number;
  tx: number; ty: number; tz: number;
  yaw: number;
  targetYaw: number | null;
  snap: boolean;
  fixedAnim: AnimHint | null;
  scaleOverride: number | null;
  wiggleUntil: number;
  funUntil: number;
  funAnim: AnimHint | null;
  quirkUntil: number;
  quirkAnim: AnimHint | null;
  nextQuirkAt: number;
  quirk: QuirkId;
  heldTwig: THREE.Group | null;
  birdId: string;
  // v1.14 room fun: follow-the-finger look/stare and radio dance party timing.
  lookX: number; lookZ: number; lookUntil: number; stareUntil: number;
  partyAt: number; partyUntil: number;
  // v1.15 bird-to-bird moments and toy reactions.
  socialKind: SocialMomentKind | null; socialBubbleUntil: number;
  toyKind: ToyKind | null; toyUntil: number; toyFxAccum: number; toySeed: number;
  // v1.18 weather joy: rain bathe line-up, sunbathing and snow puff-up.
  weatherKind: WeatherJoyKind | null; weatherUntil: number; weatherBubbleUntil: number; weatherNextAt: number; weatherY: number;
  // v1.19 egg and squab cuteness: squab peek and fledgling first-hop timing.
  squabPeekStart: number; squabPeekUntil: number; squabPeekNextAt: number; firstHopUntil: number; firstHopDone: boolean; firstHopFx: boolean;
}

// v1.22 release flight: a take-off loop with feather sparkles, out through the window, then a moment in the sky.
interface ReleaseAnim {
  rig: PigeonRig;
  t: number;
  reduced: boolean;
  from: THREE.Vector3;
  ang0: number;
  /** Out through the window, or up into the open aviary sky. */
  target: THREE.Vector3;
  timeline: ReleaseTimeline;
  resolve: () => void;
  featherAccum: number;
  sparkAccum: number;
  /** Continuous heading, so the loop never snaps a full turn. */
  yaw: number;
  /** Sky view lane once the bird has moved into the shared sky view. */
  skyLane: number;
  inSky: boolean;
}

/** v1.22 release flight: one shared sky view that the released bird (or pair) flies across. */
interface ReleaseSky {
  root: THREE.Group;
  panel: THREE.Mesh;
  panelMat: THREE.MeshBasicMaterial;
  openedAt: number;
  closeAt: number;
  fadeSec: number;
  laneCount: number;
}

/** Rounded rectangle path for canvas textures (works on every mobile browser). */
function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Keep a turned heading continuous (nearest angle) so a flying bird never snaps a full turn. */
function unwrapNear(angle: number, ref: number): number {
  let d = angle - ref;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return ref + d;
}

// v1.21 adoption goodbye: one happy lap, land on the adopter's picture, drop a heart.
interface AdoptAnim {
  rig: PigeonRig;
  t: number;
  reduced: boolean;
  /** v1.38: flightless resident (blind or partially blind): walks to the picture instead of flying a lap. */
  grounded: boolean;
  from: THREE.Vector3;
  ang0: number;
  timeline: AdoptTimeline;
  picture: THREE.Group;
  heart: THREE.Mesh;
  resolve: () => void;
  featherAccum: number;
  heartDropped: boolean;
}

function shade(hex: string, pct: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + pct)));
  return `#${c.getHexString()}`;
}

function totePos(index: number): { x: number; z: number } {
  return { x: -4.42, z: -2.28 + Math.min(index, 7) * 0.82 };
}

/** Visual nest spot: if the nest tile lies inside a hideout, nudge the mound toward the camera so it stays readable. */
export function nestVisualPos(room: RoomState, nest: Nest): { x: number; z: number } {
  const tx = cellCenter(nest.x);
  const tz = cellCenter(nest.y);
  for (const f of room.furniture) {
    const def = getCatalogItem(f.itemId);
    if (!def?.hideout) continue;
    const swap = f.rotation === 90 || f.rotation === 270;
    const w = swap ? def.d : def.w;
    const d = swap ? def.w : def.d;
    if (nest.x >= f.x && nest.x < f.x + w && nest.y >= f.y && nest.y < f.y + d) {
      // Put the mound in front of the hideout center, clamped to the room.
      return { x: spanCenter(f.x, w), z: Math.min(4.25, spanCenter(f.y, d) + d * 0.32) };
    }
  }
  return { x: tx, z: tz };
}

export class RoomScene {
  readonly scene = new THREE.Scene();
  readonly particles = new ParticlePool();

  private roomGroup = new THREE.Group();
  private floorGrid: THREE.LineSegments;
  private wallGridGroup = new THREE.Group();
  private decorPreviewGroup = new THREE.Group();
  private dynamicRoot = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private bowlsGroup = new THREE.Group();
  private bowlsPickGroup = new THREE.Group();
  private messGroup = new THREE.Group();
  private messPickGroup = new THREE.Group();
  private propsGroup = new THREE.Group();
  private propsPickGroup = new THREE.Group();
  private nestsGroup = new THREE.Group();
  private nestsPickGroup = new THREE.Group();
  private cratesGroup = new THREE.Group();
  private cratesPickGroup = new THREE.Group();
  private windowsGroup = new THREE.Group();
  private windowsSillGroup = new THREE.Group();
  private windowsFxGroup = new THREE.Group();
  private trophiesGroup = new THREE.Group();
  private totesGroup = new THREE.Group();
  private rigsGroup = new THREE.Group();
  private hotspotGroup = new THREE.Group();
  private releaseGroup = new THREE.Group();

  private floorMesh: THREE.Mesh;
  private backWallMesh: THREE.Mesh;
  private leftWallMesh: THREE.Mesh;
  private floorMat: THREE.MeshBasicMaterial;
  private wallMatBack: THREE.MeshToonMaterial;
  private wallMatLeft: THREE.MeshToonMaterial;
  private floorTexCache = new Map<string, THREE.CanvasTexture>();
  private wallTexCache = new Map<string, THREE.CanvasTexture>();
  private paletteId = '';

  private staticBuilder!: MeshBuilder;
  private baseGroup = new THREE.Group();
  private hotspotMat: THREE.MeshBasicMaterial;
  private pickMat: THREE.MeshBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private patchMat: THREE.MeshBasicMaterial;
  private scaleCanvas: HTMLCanvasElement;
  private scaleTex: THREE.CanvasTexture;
  private scaleGrams: number | null = null;
  private scaleSub = '';

  private rigs = new Map<string, RigRuntime>();
  private birdsById = new Map<string, Pigeon>();
  private benchRig: PigeonRig | null = null;
  private benchRigSig = '';
  private benchBirdId: string | null = null;
  private benchWiggleUntil = 0;
  // v1.20 Care Bench acting: flinch before treatment, relaxed settle after, proud pose on the outcome.
  private benchActAnim: AnimHint | null = null;
  private benchActUntil = 0;

  private flaggedRings: THREE.Mesh[] = [];
  private eggRings: THREE.Mesh[] = [];
  private crateRings: THREE.Mesh[] = [];
  private freshFurniture: Array<{ x: number; z: number }> = [];
  private freshProps: Array<{ x: number; z: number }> = [];
  private bathSpots: Array<{ x: number; z: number }> = [];
  /** v1.6: bath furniture (splash pans, fountains, Bath Time Pool) gets gentle bubbles too. */
  private bathItemSpots: Array<{ x: number; z: number }> = [];
  /** v1.6: Bath Time splash bursts at the pool while a session runs. */
  private bathFxPool: { x: number; z: number } | null = null;
  private bathFxUntil = 0;
  private bathFxAccum = 0;
  // Wave 3: Outdoor Aviary shell + sunny backdrop (hidden while an indoor Rescue Room is shown).
  private isAviary = false;
  private roomStyleReady = false;
  private aviaryGroup = new THREE.Group();
  private aviaryBackdrop = new THREE.Group();
  private aviaryScreenTex: THREE.CanvasTexture | null = null;
  // Wave 3 weather: recoloured backdrop materials, the sun group and cosmetic rain/snow particles.
  private weatherPreset: WeatherPreset | null = null;
  private fxReduced = false;
  private aviarySunGroup = new THREE.Group();
  private aviaryMats: {
    sunHalo: THREE.MeshBasicMaterial; sunDisc: THREE.MeshBasicMaterial; sunGlow: THREE.MeshBasicMaterial;
    cloud: THREE.MeshBasicMaterial; hillLight: THREE.MeshBasicMaterial; hillDark: THREE.MeshBasicMaterial;
    treeLight: THREE.MeshBasicMaterial; treeMid: THREE.MeshBasicMaterial; treeDark: THREE.MeshBasicMaterial;
  } | null = null;
  private weatherGroup = new THREE.Group();
  private weatherRain: THREE.LineSegments | null = null;
  private weatherSnow: THREE.Points | null = null;
  private rainPos = new Float32Array(0);
  private rainSpeed = new Float32Array(0);
  private snowPos = new Float32Array(0);
  private snowBaseX = new Float32Array(0);
  private snowSpeed = new Float32Array(0);
  private snowPhase = new Float32Array(0);
  /** v1.7 drag-to-move: the picked-up piece follows the finger and lifts off the floor. */
  private decorDragMesh: THREE.Group | null = null;
  private decorDragUid: string | null = null;
  private decorDragBase: { x: number; z: number; rotY: number } | null = null;
  private decorDragTarget: { x: number; z: number; valid: boolean } | null = null;

  // v1.14 room fun: the portable radio, its dance party, and window-tap sun patch sway.
  private radioGroup = new THREE.Group();
  private radioPartyUntil = 0;
  private radioFxAccum = 0;
  private sunFx: Array<{
    wall: WallSide; col: number; row: number;
    patch: THREE.Mesh; beam: THREE.Mesh;
    patchBase: THREE.Vector3; beamBase: THREE.Vector3; panePos: THREE.Vector3;
  }> = [];
  private sunStart = 0;
  private sunUntil = 0;
  private sunDir = 1;
  private sunDirty = false;
  // v1.15 bird-to-bird moments and toy reactions.
  private toySpots: ToySpot[] = [];
  private funSounds: string[] = [];
  private funSfxGapUntil = 0;
  // v1.18 weather joy: birds the main loop should hold still while their weather mood lasts.
  private funHolds: Array<{ id: string; sec: number }> = [];
  // v1.19: incubating egg groups that can wobble in their last seconds before hatching.
  private nestEggs: Array<{ nestId: string; group: THREE.Group; baseY: number; seed: number; lastTapAt: number }> = [];

  private sigs: Record<string, string> = {};
  private lastState: SaveState | null = null;
  private lastRoomId: RoomZoneId = 'room_1';
  private time = 0;
  private sparkleAccum = 0;
  /** Apply real-clock or Lock Daylight lighting. Night stays bright: warm pendant key plus gentle blue fill. */
  applyLighting(l: LightingState): void {
    this.lightState = l;
    if (this.isAviary) {
      // Wave 3: the Outdoor Aviary keeps a bright open-sky look. A picked weather look sets sky, light and particles.
      // Without weather, evening turns the sky deep blue but stays cozy and readable.
      const look = this.weatherPreset ? WEATHER_LOOKS[this.weatherPreset] : null;
      (this.scene.background as THREE.Color).setHex(this.aviarySkyHex());
      if (look) {
        this.hemi.color.setHex(look.hemiSky);
        this.hemi.groundColor.setHex(look.hemiGround);
        this.hemi.intensity = look.hemiIntensity;
        this.keyLight.color.setHex(look.sunColor);
        this.keyLight.intensity = look.sunIntensity + (this.inspectFill ? 0.35 : 0);
        this.fillLight.color.setHex(look.particle === 'rain' ? 0xdfe8f0 : 0xe6f2ff);
        this.fillLight.intensity = (this.inspectFill ? 1.0 : 0.4) + 0.1 * look.ambientWarmth;
        this.ambientLight.intensity = 0.22 * look.ambientWarmth + 0.06;
        this.beamMat.color.setHex(0xdfe8f0);
        this.beamMat.opacity = 0.06;
        this.patchMat.color.setHex(0xdfe8f0);
        this.patchMat.opacity = 0.07;
      } else {
        this.hemi.color.setHex(l.isNight ? 0xcdd9ff : 0xffffff);
        this.hemi.groundColor.setHex(l.isNight ? 0x6f8a66 : 0xcfe6b8);
        this.hemi.intensity = 1.22;
        this.keyLight.color.setHex(l.isNight ? 0xdbe6ff : 0xfff3d6);
        this.keyLight.intensity = (l.isNight ? 1.15 : 1.55) + (this.inspectFill ? 0.35 : 0);
        this.fillLight.color.setHex(l.isNight ? 0xbfd4ff : 0xdff2ff);
        this.fillLight.intensity = (this.inspectFill ? 1.0 : 0.4) + (l.isNight ? 0.1 : 0);
        this.ambientLight.intensity = 0.26;
        this.beamMat.color.setHex(l.beamColor);
        this.beamMat.opacity = l.beamOpacity * 0.6;
        this.patchMat.color.setHex(l.beamColor);
        this.patchMat.opacity = l.patchOpacity * 0.6;
      }
      return;
    }
    (this.scene.background as THREE.Color).setHex(l.roomBg);
    this.hemi.color.setHex(l.isNight ? 0xffe9c9 : l.hemiSky);
    this.hemi.groundColor.setHex(l.isNight ? 0x8d86a8 : 0xd8c4a8);
    this.hemi.intensity = l.isNight ? 1.08 : 1.1 + 0.15 * (l.hemiIntensity / 1.2);
    this.keyLight.color.setHex(l.isNight ? 0xffd9a0 : l.sunColor);
    this.keyLight.intensity = (l.isNight ? 0.95 : 1.3) + (this.inspectFill ? 0.35 : 0);
    this.fillLight.color.setHex(l.isNight ? 0xbfd4ff : 0xdff2ff);
    this.fillLight.intensity = (this.inspectFill ? 1.05 : 0.45) + (l.isNight ? 0.15 : 0);
    this.ambientLight.intensity = l.ambientIntensity + 0.08;
    this.beamMat.color.setHex(l.beamColor);
    this.beamMat.opacity = l.beamOpacity;
    this.patchMat.color.setHex(l.beamColor);
    this.patchMat.opacity = l.patchOpacity;
  }

  /** Gentle bright key light while inspecting a bird at the Care Bench so injury cues stay readable at any hour. */
  setInspectionFill(on: boolean): void {
    this.inspectFill = on;
    if (this.lightState) this.applyLighting(this.lightState);
    else this.fillLight.intensity = on ? 1.05 : 0.45;
  }

  private bathAccum = 0;
  /** v1.22 release flight: active release birds and the shared sky view they cross. */
  private releaseAnims: ReleaseAnim[] = [];
  private releaseSky: ReleaseSky | null = null;
  // v1.21 adoption goodbye cutscene.
  private adoptGroup = new THREE.Group();
  private adoptAnim: AdoptAnim | null = null;
  private decorateMode = false;
  private hemi!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private ambientLight!: THREE.AmbientLight;
  private lightState: LightingState | null = null;
  private inspectFill = false;

  constructor() {
    const s = this.scene;
    s.background = new THREE.Color(0xe9f4ee);
    const hemi = new THREE.HemisphereLight(0xfff8ec, 0xd8c4a8, 1.25);
    s.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1d6, 1.55);
    key.position.set(5.5, 10, 7);
    s.add(key);
    const fill = new THREE.DirectionalLight(0xdff2ff, 0.45);
    fill.position.set(-6, 5, 4);
    s.add(fill);
    const ambient = new THREE.AmbientLight(0xffffff, 0.22);
    s.add(ambient);
    this.hemi = hemi;
    this.keyLight = key;
    this.fillLight = fill;
    this.ambientLight = ambient;

    // Static architecture merged builder
    this.staticBuilder = new MeshBuilder();
    this.staticBuilder.add(P.cyl(7.6, 7.8, 0.22, 28), 0x7f9d92, { pos: [0, -0.68, 0], outline: 0.02 });
    this.staticBuilder.add(P.box(10.4, 0.36, 10.4), COL.woodDark, { pos: [0, -0.36, 0], outline: 0.03 });
    this.staticBuilder.add(P.box(12.2, 0.2, 12.2), COL.cream, { pos: [0, -0.46, 0], outline: 0.025 });

    this.buildBenchParts();
    this.buildDoorParts();
    this.buildWallTrimParts();
    const base = this.staticBuilder.build();
    base.traverse((o) => { o.raycast = () => {}; });
    this.baseGroup.add(base);
    s.add(this.baseGroup);

    // Wave 3: build the Outdoor Aviary shell and sunny backdrop once; sync() shows them for room `aviary_1`.
    this.buildAviaryShell();
    this.buildAviaryBackdrop();
    this.buildAviaryWeatherFx(s);
    this.aviaryGroup.visible = false;
    this.aviaryBackdrop.visible = false;
    this.weatherGroup.visible = false;
    s.add(this.aviaryBackdrop, this.aviaryGroup, this.weatherGroup);

    // Floor
    this.floorMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), this.floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(0, 0.004, 0);
    this.floorMesh.userData.hotspot = 'floor';
    s.add(this.floorMesh);

    // Walls (tile-painted planes on thick slabs)
    this.wallMatBack = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: getGradientMap(), transparent: true, opacity: 1 });
    this.wallMatLeft = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: getGradientMap(), transparent: true, opacity: 1 });
    this.backWallMesh = new THREE.Mesh(new THREE.BoxGeometry(10.3, 3.22, 0.22), this.wallMatBack);
    this.backWallMesh.position.set(0, 1.61, -5.06);
    this.leftWallMesh = new THREE.Mesh(new THREE.BoxGeometry(10.3, 3.22, 0.22), this.wallMatLeft);
    this.leftWallMesh.position.set(-5.06, 1.61, 0);
    this.leftWallMesh.rotation.y = Math.PI / 2;
    this.backWallMesh.userData.hotspot = 'wall';
    this.leftWallMesh.userData.hotspot = 'wall';
    s.add(this.backWallMesh, this.leftWallMesh);

    // Care bench digital scale display
    this.scaleCanvas = document.createElement('canvas');
    this.scaleCanvas.width = 160;
    this.scaleCanvas.height = 72;
    this.scaleTex = new THREE.CanvasTexture(this.scaleCanvas);
    this.scaleTex.colorSpace = THREE.SRGBColorSpace;
    const scaleScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.155), new THREE.MeshBasicMaterial({ map: this.scaleTex }));
    scaleScreen.position.set(-4.16, 0.985, -3.765);
    scaleScreen.rotation.x = -0.42;
    scaleScreen.userData.noPick = true;
    scaleScreen.raycast = () => {};
    s.add(scaleScreen);
    this.drawScale();

    // Shared materials
    // Pick helpers never need to render: invisible materials still raycast, so hiding them saves ~14 draw calls.
    this.hotspotMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    this.hotspotMat.visible = false;
    this.pickMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide });
    this.pickMat.visible = false;
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe9a8, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.beamMat.userData.shared = true;
    this.patchMat = new THREE.MeshBasicMaterial({
      color: 0xffe08a, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.patchMat.userData.shared = true;

    // Invisible click hotspots for bench + front door
    this.addHotspot(2.5, 1.7, 1.85, -3.65, 0.9, -4.02, { hotspot: 'bench' });
    this.addHotspot(2.15, 2.4, 1.9, 4.0, 1.2, -4.02, { hotspot: 'door' });
    // v1.14: the portable radio by the back wall (same spot in the indoor rooms and the aviary).
    this.addHotspot(0.78, 0.58, 0.3, RADIO_ANCHOR.x, 0.32, RADIO_ANCHOR.z - 0.03, { hotspot: 'radio' });
    s.add(this.hotspotGroup);
    this.buildRadio();
    s.add(this.radioGroup);

    // Floor grid (decorate mode)
    const gridPts: number[] = [];
    for (let i = 0; i <= 10; i++) {
      const v = -5 + i;
      gridPts.push(v, 0.03, -5, v, 0.03, 5, -5, 0.03, v, 5, 0.03, v);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
    this.floorGrid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62, depthWrite: false }));
    this.floorGrid.visible = false;
    this.floorGrid.raycast = () => {};
    s.add(this.floorGrid);

    // Wall grid / window-cut pick tiles
    for (const wall of ['back', 'left'] as const) {
      for (let col = 0; col < 10; col++) {
        for (let row = 0; row < 3; row++) {
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), this.pickMat);
          if (wall === 'back') {
            mesh.position.set(col - 4.5, row + 0.5, -4.9);
          } else {
            mesh.position.set(-4.9, row + 0.5, col - 4.5);
            mesh.rotation.y = Math.PI / 2;
          }
          mesh.userData.hotspot = 'wallTile';
          mesh.userData.wallTile = { wall, col, row };
          mesh.visible = false;
          this.wallGridGroup.add(mesh);
        }
      }
    }
    s.add(this.wallGridGroup, this.decorPreviewGroup);

    s.add(
      this.windowsGroup, this.windowsSillGroup, this.windowsFxGroup, this.trophiesGroup, this.totesGroup,
      this.furnitureGroup, this.bowlsGroup, this.bowlsPickGroup, this.messGroup, this.messPickGroup,
      this.propsGroup, this.propsPickGroup, this.nestsGroup, this.nestsPickGroup, this.cratesGroup,
      this.cratesPickGroup, this.rigsGroup, this.releaseGroup, this.adoptGroup,
    );
    this.dynamicRoot.add(this.particles.points);
    s.add(this.dynamicRoot);

    // Mark helper pick groups non-pick by direct mesh raycast? Keep pickable (they are hotspots with userData).
    for (const g of [this.bowlsPickGroup, this.messPickGroup, this.propsPickGroup, this.nestsPickGroup, this.cratesPickGroup]) {
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.userData.noPick = true; });
    }
    // Dynamic rigs & hotspots: ensure pickable; particles excluded.
    this.particles.points.userData.noPick = true;
  }

  // ---- Static builders ----------------------------------------------------------------

  private addHotspot(w: number, h: number, d: number, x: number, y: number, z: number, data: Record<string, unknown>): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.hotspotMat);
    mesh.position.set(x, y, z);
    Object.assign(mesh.userData, data);
    this.hotspotGroup.add(mesh);
    return mesh;
  }

  private addHelperBox(w: number, h: number, d: number, x: number, y: number, z: number, data: Record<string, unknown>, group: THREE.Group): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.hotspotMat);
    mesh.position.set(x, y, z);
    Object.assign(mesh.userData, data);
    mesh.userData.noPick = false; // helper boxes are real picking targets for their parent hotspot
    mesh.raycast = THREE.Mesh.prototype.raycast;
    // colorWrite false material keeps them invisible; raycaster still hits them.
    group.add(mesh);
    return mesh;
  }

  /** v1.14 room taps: a little portable radio by the back wall. Tap it for a short bird dance party. */
  private buildRadio(): void {
    const b = new MeshBuilder();
    // Feet
    for (const sx of [-1, 1]) b.add(P.box(0.12, 0.06, 0.2), COL.woodDark, { pos: [sx * 0.22, 0.03, 0], outline: 0.04 });
    // Body + carry handle
    b.add(P.box(0.68, 0.4, 0.26), COL.teal, { pos: [0, 0.26, 0], outline: 0.055 });
    b.add(P.torus(0.15, 0.03, 6, 14, Math.PI), COL.woodLight, { pos: [0, 0.45, 0], outline: 0.04 });
    // Cream face + coral stripe
    b.add(P.box(0.58, 0.3, 0.03), COL.cream, { pos: [0, 0.26, 0.135], kind: 'flat', noOutline: true });
    b.add(P.box(0.58, 0.035, 0.035), COL.coral, { pos: [0, 0.145, 0.14], kind: 'flat', noOutline: true });
    // Speaker
    b.add(P.cyl(0.115, 0.115, 0.045, 16), COL.dark, { pos: [-0.15, 0.27, 0.15], rot: [Math.PI / 2, 0, 0], outline: 0.035 });
    b.add(P.cyl(0.065, 0.065, 0.05, 14), COL.woodLight, { pos: [-0.15, 0.27, 0.155], rot: [Math.PI / 2, 0, 0], noOutline: true });
    b.add(P.sph(0.028, 8, 6), COL.cream, { pos: [-0.15, 0.27, 0.185], noOutline: true });
    // Tuning dial + pointer
    b.add(P.cyl(0.08, 0.08, 0.045, 14), COL.yellow, { pos: [0.15, 0.32, 0.15], rot: [Math.PI / 2, 0, 0], outline: 0.035 });
    b.add(P.box(0.02, 0.07, 0.02), COL.dark, { pos: [0.15, 0.345, 0.178], kind: 'flat', noOutline: true });
    // Knobs
    for (const sx of [0.08, 0.22]) b.add(P.cyl(0.035, 0.035, 0.05, 10), COL.coral, { pos: [sx, 0.17, 0.15], rot: [Math.PI / 2, 0, 0], outline: 0.03 });
    // Antenna + tip
    b.add(P.cyl(0.012, 0.012, 0.46, 6), 0xdfe5ea, { pos: [0.3, 0.65, -0.03], rot: [0, 0, -0.32], noOutline: true });
    b.add(P.sph(0.03, 8, 6), COL.coral, { pos: [0.372, 0.868, -0.03], outline: 0.035 });
    const g = b.build();
    g.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
    this.radioGroup.add(g);
    this.radioGroup.position.set(RADIO_ANCHOR.x, 0, RADIO_ANCHOR.z);
  }

  private buildBenchParts(): void {
    const b = this.staticBuilder;
    const topY = 0.9;
    // Triage table
    b.add(P.box(2.25, 0.11, 1.15), COL.woodLight, { pos: [-3.65, topY, -4.02], outline: 0.055 });
    b.add(P.box(2.05, 0.05, 0.98), 0xffe6c8, { pos: [-3.65, topY + 0.065, -4.02], kind: 'flat', noOutline: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.add(P.box(0.12, 0.86, 0.12), COL.wood, { pos: [-3.65 + sx * 0.95, 0.43, -4.02 + sz * 0.43], outline: 0.05 });
    }
    b.add(P.box(1.9, 0.06, 0.86), COL.wood, { pos: [-3.65, 0.35, -4.02], outline: 0.05 });
    // Towel basket on shelf
    b.add(P.box(0.7, 0.24, 0.5), COL.tan, { pos: [-3.3, 0.49, -4.02], outline: 0.05 });
    b.add(P.sph(0.17, 9, 7), COL.cream, { pos: [-3.42, 0.64, -4.02], scale: [1.2, 0.6, 1], noOutline: true });
    b.add(P.sph(0.16, 9, 7), COL.pink, { pos: [-3.15, 0.64, -4.03], scale: [1.2, 0.55, 1], noOutline: true });

    // Digital gram scale body + weighing bowl
    b.add(P.box(0.46, 0.1, 0.4), 0xf2f0ea, { pos: [-4.23, 0.96, -3.98], outline: 0.055 });
    b.add(P.box(0.36, 0.035, 0.09), 0x2f4a4a, { pos: [-4.23, 1.012, -3.82], kind: 'flat', noOutline: true });
    b.add(P.cyl(0.3, 0.2, 0.1, 16), COL.teal, { pos: [-4.23, 1.06, -3.98], outline: 0.055 });
    b.add(P.cyl(0.255, 0.255, 0.02, 16), COL.cream, { pos: [-4.23, 1.105, -3.98], kind: 'flat', noOutline: true });
    // Scissors, loupe, spray bottle, plus tiny tool cup
    b.add(P.box(0.2, 0.025, 0.04), 0xdfe5ea, { pos: [-3.5, 0.955, -3.66], rot: [0, 0.5, 0], outline: 0.04 });
    b.add(P.box(0.2, 0.025, 0.04), 0xdfe5ea, { pos: [-3.5, 0.955, -3.62], rot: [0, -0.5, 0], outline: 0.04 });
    b.add(P.torus(0.085, 0.035, 6, 14), COL.yellow, { pos: [-3.18, 0.975, -3.7], rot: [Math.PI / 2, 0, 0], outline: 0 });
    b.add(P.cyl(0.025, 0.025, 0.22, 6), COL.coral, { pos: [-3.1, 0.965, -3.6], rot: [Math.PI / 2, 0, 0.6], outline: 0.04 });
    // Vinegar spray bottle
    b.add(P.cyl(0.075, 0.085, 0.25, 10), 0xbfe6ee, { pos: [-2.86, 1.03, -3.68], outline: 0.05 });
    b.add(P.cyl(0.04, 0.055, 0.09, 8), COL.coral, { pos: [-2.86, 1.2, -3.68], outline: 0.04 });
    b.add(P.box(0.13, 0.045, 0.06), COL.coralDeep, { pos: [-2.8, 1.22, -3.62], noOutline: true });
    b.add(P.box(0.012, 0.09, 0.03), 0xfff6e8, { pos: [-2.86, 1.02, -3.605], kind: 'flat', noOutline: true });
    // Tool cup with wrapped treats
    b.add(P.cyl(0.09, 0.075, 0.2, 10), COL.sky, { pos: [-2.75, 1.0, -4.35], outline: 0.05 });
    b.add(P.cyl(0.018, 0.018, 0.3, 5), COL.yellow, { pos: [-2.78, 1.13, -4.35], rot: [0.15, 0, 0.2], noOutline: true });
    b.add(P.cyl(0.018, 0.018, 0.28, 5), COL.coral, { pos: [-2.73, 1.12, -4.33], rot: [-0.15, 0, -0.15], noOutline: true });

    // Wall shelf above bench + towel rail + little jars
    b.add(P.box(1.85, 0.08, 0.28), COL.woodLight, { pos: [-3.65, 2.28, -4.8], outline: 0.05 });
    for (const sx of [-1, 1]) b.add(P.box(0.08, 0.22, 0.22), COL.wood, { pos: [-3.65 + sx * 0.75, 2.14, -4.8], outline: 0.04 });
    const jarCols = [COL.teal, COL.coral, COL.yellow, COL.purple, COL.cream];
    for (let i = 0; i < 5; i++) {
      b.add(P.cyl(0.075, 0.085, 0.2 + (i % 2) * 0.05, 8), jarCols[i], { pos: [-4.35 + i * 0.3, 2.44 + (i % 2) * 0.02, -4.8], outline: 0.045 });
      b.add(P.cyl(0.085, 0.085, 0.045, 8), COL.wood, { pos: [-4.35 + i * 0.3, 2.57 + (i % 2) * 0.02, -4.8], noOutline: true });
    }
    b.add(P.cyl(0.035, 0.035, 1.35, 8), COL.wood, { pos: [-3.65, 1.9, -4.86], rot: [0, 0, Math.PI / 2], outline: 0.05 });
    const towels = [COL.teal, COL.coral, COL.yellow, COL.pink];
    for (let i = 0; i < 4; i++) {
      b.add(P.box(0.24, 0.36, 0.055), towels[i], { pos: [-4.14 + i * 0.32, 1.72, -4.82], outline: 0.045 });
      b.add(P.box(0.2, 0.06, 0.065), 0xffffff, { pos: [-4.14 + i * 0.32, 1.8, -4.82], kind: 'flat', noOutline: true });
    }
    // Hanging round wall clock (cute, at right of bench)
    b.add(P.cyl(0.22, 0.22, 0.06, 16), COL.wood, { pos: [-2.55, 2.15, -4.9], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
    b.add(P.cyl(0.18, 0.18, 0.02, 16), COL.cream, { pos: [-2.55, 2.15, -4.86], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
    b.add(P.box(0.025, 0.12, 0.02), COL.dark, { pos: [-2.55, 2.19, -4.84], kind: 'flat', noOutline: true });
    b.add(P.box(0.085, 0.025, 0.02), COL.dark, { pos: [-2.51, 2.15, -4.84], kind: 'flat', noOutline: true });
  }

  private buildDoorParts(): void {
    const b = this.staticBuilder;
    const z = -4.9;
    // Frame
    for (const sx of [-1, 1]) {
      b.add(P.box(0.15, 2.35, 0.18), COL.wood, { pos: [4.0 + sx * 0.68, 1.175, z], outline: 0.05 });
    }
    b.add(P.box(1.62, 0.16, 0.2), COL.wood, { pos: [4.0, 2.36, z], outline: 0.055 });
    // Arched coral door panel
    b.add(P.box(1.2, 1.95, 0.12), COL.coral, { pos: [4.0, 0.98, z + 0.02], outline: 0.055 });
    b.add(P.cyl(0.6, 0.6, 0.12, 20), COL.coral, { pos: [4.0, 1.95, z + 0.02], rot: [Math.PI / 2, 0, 0], outline: 0.055 });
    b.add(P.box(0.94, 0.09, 0.05), COL.coralDeep, { pos: [4.0, 1.12, z + 0.1], noOutline: true });
    b.add(P.box(0.94, 0.09, 0.05), COL.coralDeep, { pos: [4.0, 0.42, z + 0.1], noOutline: true });
    // Little round door window
    b.add(P.torus(0.23, 0.055, 7, 20), COL.cream, { pos: [4.0, 1.68, z + 0.09], outline: 0 });
    b.add(P.circle(0.2, 20), 0xa9def2, { pos: [4.0, 1.68, z + 0.1], kind: 'flat', noOutline: true });
    b.add(P.box(0.04, 0.36, 0.02), COL.cream, { pos: [4.0, 1.68, z + 0.11], kind: 'flat', noOutline: true });
    b.add(P.box(0.36, 0.04, 0.02), COL.cream, { pos: [4.0, 1.68, z + 0.11], kind: 'flat', noOutline: true });
    // Knob + mail slot
    b.add(P.sph(0.075, 10, 8), COL.yellow, { pos: [4.48, 1.02, z + 0.12], outline: 0.05 });
    b.add(P.box(0.42, 0.1, 0.04), COL.wood, { pos: [4.0, 0.83, z + 0.1], outline: 0.04 });
    // Welcome mat
    b.add(P.box(1.45, 0.035, 0.8), 0xf1d7b8, { pos: [4.0, 0.025, -4.05], outline: 0.03 });
    for (let i = 0; i < 3; i++) b.add(P.box(1.2, 0.012, 0.09), COL.coral, { pos: [4.0, 0.047, -4.28 + i * 0.23], kind: 'flat', noOutline: true });
    // Toy bin beside the door
    b.add(P.cyl(0.4, 0.33, 0.48, 14), COL.tan, { pos: [2.72, 0.24, -4.42], outline: 0.055 });
    b.add(P.torus(0.39, 0.055, 7, 18), COL.wood, { pos: [2.72, 0.48, -4.42], rot: [Math.PI / 2, 0, 0], outline: 0.045 });
    b.add(P.sph(0.16, 9, 7), COL.coral, { pos: [2.62, 0.56, -4.38], outline: 0.05 });
    b.add(P.torus(0.17, 0.04, 6, 16), COL.teal, { pos: [2.85, 0.55, -4.44], rot: [0.5, 0.4, 0], outline: 0 });
    b.add(P.sph(0.12, 8, 6), COL.yellow, { pos: [2.8, 0.62, -4.3], outline: 0.05 });
    b.add(P.box(0.55, 0.035, 0.07), COL.woodLight, { pos: [2.72, 0.42, -4.02], rot: [0.4, 0, 0.2], noOutline: true });
    // Hooks with a leash + sign "TOYS"
    b.add(P.box(0.72, 0.24, 0.05), COL.cream, { pos: [2.72, 1.35, -4.9], outline: 0.04 });
    b.add(P.box(0.5, 0.07, 0.02), COL.teal, { pos: [2.72, 1.37, -4.86], kind: 'flat', noOutline: true });
    b.add(P.box(0.5, 0.055, 0.02), COL.coral, { pos: [2.72, 1.28, -4.86], kind: 'flat', noOutline: true });
  }

  private buildWallTrimParts(): void {
    const b = this.staticBuilder;
    // Top beams
    b.add(P.box(10.5, 0.18, 0.34), COL.woodLight, { pos: [0, 3.29, -5.04], outline: 0.045 });
    b.add(P.box(0.34, 0.18, 10.5), COL.woodLight, { pos: [-5.04, 3.29, 0], outline: 0.045 });
    // Corner post
    b.add(P.box(0.26, 3.3, 0.26), COL.woodLight, { pos: [-4.92, 1.65, -4.92], outline: 0.05 });
    // Baseboards (interactive windows sit above y=0.1; baseboard stays below)
    b.add(P.box(10.05, 0.16, 0.1), COL.cream, { pos: [0, 0.08, -4.92], outline: 0.035 });
    b.add(P.box(0.1, 0.16, 10.05), COL.cream, { pos: [-4.92, 0.08, 0], outline: 0.035 });
  }

  // ---- Wave 3: Outdoor Aviary shell ------------------------------------------------------

  /** Builds the screened outdoor flight aviary that replaces the indoor walls for room `aviary_1`. */
  private buildAviaryShell(): void {
    const b = new MeshBuilder();
    const white = 0xfff7ea;
    const whiteShade = 0xf0e4d0;
    // Diorama base (the indoor base is merged into baseGroup, which hides in the aviary).
    b.add(P.cyl(7.6, 7.8, 0.22, 28), 0x7db36a, { pos: [0, -0.68, 0], outline: 0.02 });
    b.add(P.box(10.4, 0.36, 10.4), COL.woodDark, { pos: [0, -0.36, 0], outline: 0.03 });
    b.add(P.box(12.2, 0.2, 12.2), COL.cream, { pos: [0, -0.46, 0], outline: 0.025 });

    // Low painted curb walls, wood cap rails, tall screen posts and top beams on the back and left edges.
    for (const side of ['back', 'left'] as const) {
      const isBack = side === 'back';
      const cx = isBack ? 0 : -4.95;
      const cz = isBack ? -4.95 : 0;
      b.add(P.box(isBack ? 10.4 : 0.18, 0.62, isBack ? 0.18 : 10.4), white, { pos: [cx, 0.31, cz], outline: 0.05 });
      b.add(P.box(isBack ? 10.6 : 0.26, 0.1, isBack ? 0.26 : 10.6), COL.woodLight, { pos: [cx, 0.67, cz], outline: 0.045 });
      b.add(P.box(isBack ? 10.6 : 0.22, 0.16, isBack ? 0.22 : 10.6), white, { pos: [cx, 2.86, cz], outline: 0.05 });
      for (const p of [-4.9, -2.5, 0, 2.5, 4.9]) {
        b.add(P.box(0.2, 2.86, 0.2), white, { pos: [isBack ? p : -4.9, 1.43, isBack ? -4.9 : p], outline: 0.05 });
      }
      // Corner knee braces so the frame reads as a sturdy outdoor flight cage.
      b.add(P.box(0.14, 0.95, 0.14), whiteShade, { pos: [isBack ? -4.55 : -4.9, 2.42, isBack ? -4.9 : -4.55], rot: [isBack ? 0 : 0.78, 0, isBack ? 0.78 : 0], outline: 0.04 });
      b.add(P.box(0.14, 0.95, 0.14), whiteShade, { pos: [isBack ? 4.55 : -4.9, 2.42, isBack ? -4.9 : 4.55], rot: [isBack ? 0 : -0.78, 0, isBack ? -0.78 : 0], outline: 0.04 });
    }
    b.add(P.box(0.3, 3.0, 0.3), white, { pos: [-4.92, 1.5, -4.92], outline: 0.05 });

    // Aviary gate in the same corner as the indoor front door: white frame, mesh gate leaf, round sun sign.
    b.add(P.box(0.16, 2.35, 0.2), white, { pos: [3.25, 1.175, -4.88], outline: 0.05 });
    b.add(P.box(0.16, 2.35, 0.2), white, { pos: [4.75, 1.175, -4.88], outline: 0.05 });
    b.add(P.box(1.72, 0.18, 0.22), white, { pos: [4.0, 2.4, -4.88], outline: 0.055 });
    b.add(P.box(1.34, 1.9, 0.08), 0xe9d7bd, { pos: [4.0, 1.0, -4.88], outline: 0.045 });
    for (let i = 0; i < 5; i++) b.add(P.box(0.05, 1.86, 0.04), whiteShade, { pos: [3.45 + i * 0.275, 1.0, -4.82], noOutline: true });
    for (let i = 0; i < 4; i++) b.add(P.box(1.3, 0.05, 0.04), whiteShade, { pos: [4.0, 0.28 + i * 0.48, -4.82], noOutline: true });
    b.add(P.cyl(0.3, 0.3, 0.06, 18), COL.yellow, { pos: [4.0, 2.02, -4.76], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
    b.add(P.cyl(0.2, 0.2, 0.028, 16), 0xfff3c4, { pos: [4.0, 2.02, -4.72], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
    b.add(P.sph(0.075, 8, 6), COL.yellow, { pos: [4.0, 2.02, -4.7], noOutline: true });
    b.add(P.sph(0.07, 10, 8), COL.teal, { pos: [3.48, 1.02, -4.8], outline: 0.05 });
    for (let i = 0; i < 3; i++) b.add(P.cyl(0.3, 0.3, 0.035, 14), i % 2 ? 0xe6dcc6 : 0xf2ead8, { pos: [4.0 + (i - 1) * 0.28, 0.022, -4.2 + Math.abs(i - 1) * 0.3], outline: 0.03 });

    // Toy basket beside the gate.
    b.add(P.cyl(0.4, 0.33, 0.48, 14), COL.tan, { pos: [2.55, 0.24, -4.4], outline: 0.055 });
    b.add(P.torus(0.39, 0.055, 7, 18), COL.wood, { pos: [2.55, 0.48, -4.4], rot: [Math.PI / 2, 0, 0], outline: 0.045 });
    b.add(P.sph(0.16, 9, 7), COL.coral, { pos: [2.45, 0.56, -4.36], outline: 0.05 });
    b.add(P.torus(0.17, 0.04, 6, 16), COL.teal, { pos: [2.66, 0.55, -4.42], rot: [0.5, 0.4, 0], outline: 0 });
    b.add(P.sph(0.12, 8, 6), COL.yellow, { pos: [2.62, 0.62, -4.28], outline: 0.05 });

    // Outdoor care table at the same spot and height as the indoor Care Bench, so BENCH_ANCHOR and the bench flow still fit.
    b.add(P.box(2.25, 0.11, 1.15), COL.woodLight, { pos: [-3.65, 0.9, -4.02], outline: 0.055 });
    b.add(P.box(2.05, 0.05, 0.98), 0xffe6c8, { pos: [-3.65, 0.965, -4.02], kind: 'flat', noOutline: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(P.box(0.12, 0.86, 0.12), COL.wood, { pos: [-3.65 + sx * 0.95, 0.43, -4.02 + sz * 0.43], outline: 0.05 });
    b.add(P.box(1.9, 0.06, 0.86), COL.wood, { pos: [-3.65, 0.35, -4.02], outline: 0.05 });
    b.add(P.box(0.44, 0.3, 0.3), 0xfff7ea, { pos: [-3.16, 1.05, -4.18], outline: 0.05 });
    b.add(P.box(0.22, 0.07, 0.02), COL.tealDeep, { pos: [-3.16, 1.05, -4.02], kind: 'flat', noOutline: true });
    b.add(P.box(0.07, 0.22, 0.02), COL.tealDeep, { pos: [-3.16, 1.05, -4.02], kind: 'flat', noOutline: true });
    b.add(P.cyl(0.11, 0.11, 0.46, 10), COL.pink, { pos: [-3.62, 1.04, -4.2], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
    b.add(P.cyl(0.11, 0.11, 0.46, 10), COL.cream, { pos: [-3.34, 1.04, -4.2], rot: [Math.PI / 2, 0, 0], outline: 0.05 });
    b.add(P.cyl(0.075, 0.085, 0.25, 10), 0xbfe6ee, { pos: [-2.86, 1.03, -3.68], outline: 0.05 });
    b.add(P.cyl(0.04, 0.055, 0.09, 8), COL.coral, { pos: [-2.86, 1.2, -3.68], outline: 0.04 });
    b.add(P.box(0.7, 0.24, 0.5), COL.tan, { pos: [-2.7, 0.5, -4.02], outline: 0.05 });
    b.add(P.cyl(0.1, 0.08, 0.16, 10), COL.coral, { pos: [-4.5, 1.03, -4.4], outline: 0.045 });
    b.add(P.sph(0.11, 8, 6), 0x63b060, { pos: [-4.5, 1.16, -4.4], scale: [1.1, 0.85, 1.1], outline: 0.045 });

    // Bunting flags along the top beams.
    const flagCols = [COL.coral, COL.yellow, COL.teal, COL.pink, 0x8ecae6];
    for (let i = 0; i < 9; i++) {
      b.add(P.box(0.17, 0.22, 0.035), flagCols[i % flagCols.length], { pos: [-4.3 + i * 0.82, 2.62 - Math.abs(i - 4) * 0.035, -4.8], rot: [0, 0, Math.PI / 4], outline: 0.035 });
    }
    for (let i = 0; i < 5; i++) {
      b.add(P.box(0.17, 0.22, 0.035), flagCols[(i + 2) % flagCols.length], { pos: [-4.8, 2.62 - Math.abs(i - 2) * 0.05, -1.8 + i * 0.88], rot: [0, Math.PI / 2, Math.PI / 4], outline: 0.035 });
    }

    const group = b.build();
    group.traverse((o) => { o.raycast = () => {}; o.userData.noPick = true; });
    group.userData.noPick = true;
    this.aviaryGroup.add(group);

    // See-through wire mesh screens on the back and left walls.
    const screenMat = new THREE.MeshBasicMaterial({ map: this.getScreenTexture(), transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide });
    const backScreen = new THREE.Mesh(new THREE.PlaneGeometry(10.3, 2.12), screenMat);
    backScreen.position.set(0, 1.74, -4.97);
    const leftScreen = new THREE.Mesh(new THREE.PlaneGeometry(10.3, 2.12), screenMat);
    leftScreen.position.set(-4.97, 1.74, 0);
    leftScreen.rotation.y = Math.PI / 2;
    for (const m of [backScreen, leftScreen]) {
      m.userData.noPick = true;
      m.raycast = () => {};
      this.aviaryGroup.add(m);
    }
  }

  /** Sunny meadow sky behind and around the aviary: sun, clouds, hills and trees. Nothing here is pickable. */
  private buildAviaryBackdrop(): void {
    const g = this.aviaryBackdrop;
    const mat = (color: number) => new THREE.MeshBasicMaterial({ color });
    const base = WEATHER_LOOKS.morning;
    const mats = {
      sunHalo: mat(base.sunHalo), sunDisc: mat(base.sunDisc), sunGlow: mat(base.sunGlow),
      cloud: mat(base.clouds), hillLight: mat(base.hillLight), hillDark: mat(base.hillDark),
      treeLight: mat(base.treeLight), treeMid: mat(base.treeMid), treeDark: mat(base.treeDark),
    };
    this.aviaryMats = mats;
    const trunkMat = mat(0x9c6b45);
    const ball = (m: THREE.Material, r: number, x: number, y: number, z: number, sy = 1) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), m);
      mesh.position.set(x, y, z);
      mesh.scale.y = sy;
      g.add(mesh);
      return mesh;
    };
    const disc = (m: THREE.Material, r: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 26), m);
      mesh.position.set(x, y, z);
      this.aviarySunGroup.add(mesh);
    };
    // Sun (with a soft halo and inner glow). The whole sun hides on rainy days.
    disc(mats.sunHalo, 0.86, -3.3, 4.35, -9.4);
    disc(mats.sunDisc, 0.62, -3.3, 4.35, -9.25);
    disc(mats.sunGlow, 0.4, -3.3, 4.35, -9.1);
    g.add(this.aviarySunGroup);
    // Clouds behind the back screen.
    const cloud = (x: number, y: number, z: number, s: number) => {
      ball(mats.cloud, 0.52 * s, x, y, z, 0.72);
      ball(mats.cloud, 0.4 * s, x - 0.5 * s, y - 0.08 * s, z, 0.72);
      ball(mats.cloud, 0.36 * s, x + 0.5 * s, y - 0.1 * s, z, 0.72);
      ball(mats.cloud, 0.3 * s, x + 0.12 * s, y + 0.26 * s, z, 0.72);
    };
    cloud(0.9, 4.3, -9.8, 1.0);
    cloud(5.4, 3.75, -9.4, 0.82);
    cloud(-7.6, 4.5, -8.6, 0.9);
    cloud(-8.8, 4.1, 1.6, 0.85);
    cloud(2.6, 3.4, -9.6, 0.55);
    // Gentle hills far behind.
    ball(mats.hillLight, 4.2, -5.6, -0.5, -11.4, 0.42);
    ball(mats.hillDark, 4.6, 1.4, -0.6, -12.0, 0.4);
    ball(mats.hillLight, 3.8, 7.4, -0.5, -11.4, 0.42);
    ball(mats.hillDark, 4.0, -11.4, -0.5, 0.8, 0.4);
    ball(mats.hillLight, 3.6, -11.0, -0.5, -6.4, 0.42);
    // Trees just outside the screen walls.
    const tree = (x: number, z: number, h: number, r: number) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, h, 8), trunkMat);
      trunk.position.set(x, h / 2 - 0.5, z);
      g.add(trunk);
      ball(mats.treeMid, r, x, h + r * 0.42 - 0.2, z, 0.95);
      ball(mats.treeLight, r * 0.74, x - r * 0.62, h + r * 0.12 - 0.2, z + 0.1, 0.95);
      ball(mats.treeDark, r * 0.7, x + r * 0.6, h + r * 0.2 - 0.2, z - 0.1, 0.95);
    };
    tree(-6.9, -7.4, 2.6, 1.3);
    tree(6.9, -7.8, 2.7, 1.15);
    tree(-8.2, 3.4, 2.3, 1.05);
    tree(-8.4, -2.8, 2.4, 1.1);
    tree(3.6, -8.6, 2.2, 0.95);
    g.traverse((o) => { o.raycast = () => {}; o.userData.noPick = true; });
    g.userData.noPick = true;
  }

  /** Wave 3 weather: cosmetic rain streaks and snowflakes that drift inside the aviary. Never pickable. */
  private buildAviaryWeatherFx(scene: THREE.Scene): void {
    // Soft rain: thin streaks that fall and wrap around.
    const RAIN = 220;
    this.rainPos = new Float32Array(RAIN * 6);
    this.rainSpeed = new Float32Array(RAIN);
    for (let i = 0; i < RAIN; i++) {
      const x = -4.7 + Math.random() * 9.2;
      const y = 0.2 + Math.random() * 4.6;
      const z = -4.6 + Math.random() * 8.0;
      this.rainPos.set([x, y, z, x - 0.05, y - 0.34, z + 0.02], i * 6);
      this.rainSpeed[i] = 7.5 + Math.random() * 4.5;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xe4f3ff, transparent: true, opacity: 0.62, depthWrite: false });
    this.weatherRain = new THREE.LineSegments(rainGeo, rainMat);
    this.weatherRain.frustumCulled = false;
    this.weatherRain.visible = false;
    this.weatherGroup.add(this.weatherRain);

    // Gentle snow: round white flakes that fall slowly and sway.
    const SNOW = 240;
    this.snowPos = new Float32Array(SNOW * 3);
    this.snowBaseX = new Float32Array(SNOW);
    this.snowSpeed = new Float32Array(SNOW);
    this.snowPhase = new Float32Array(SNOW);
    for (let i = 0; i < SNOW; i++) {
      const x = -4.7 + Math.random() * 9.2;
      const y = 0.1 + Math.random() * 4.6;
      const z = -4.6 + Math.random() * 8.0;
      this.snowPos.set([x, y, z], i * 3);
      this.snowBaseX[i] = x;
      this.snowSpeed[i] = 0.55 + Math.random() * 0.55;
      this.snowPhase[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3).setUsage(THREE.DynamicDrawUsage));
    const flakeTex = canvasTexture(32, 32, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.95)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
      ctx.fill();
    });
    const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, map: flakeTex, transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true });
    this.weatherSnow = new THREE.Points(snowGeo, snowMat);
    this.weatherSnow.frustumCulled = false;
    this.weatherSnow.visible = false;
    this.weatherGroup.add(this.weatherSnow);

    this.weatherGroup.traverse((o) => { o.raycast = () => {}; o.userData.noPick = true; });
    this.weatherGroup.userData.noPick = true;
    this.weatherGroup.visible = false;
    scene.add(this.weatherGroup);
  }

  /** Wave 3: repaint the aviary backdrop and show the right sky particles for a weather look (null = normal day/night sky). */
  private applyWeatherLook(preset: WeatherPreset | null): void {
    const m = this.aviaryMats;
    if (m) {
      const look = WEATHER_LOOKS[preset ?? 'morning'];
      m.sunHalo.color.setHex(look.sunHalo);
      m.sunDisc.color.setHex(look.sunDisc);
      m.sunGlow.color.setHex(look.sunGlow);
      m.cloud.color.setHex(look.clouds);
      m.hillLight.color.setHex(look.hillLight);
      m.hillDark.color.setHex(look.hillDark);
      m.treeLight.color.setHex(look.treeLight);
      m.treeMid.color.setHex(look.treeMid);
      m.treeDark.color.setHex(look.treeDark);
      this.aviarySunGroup.visible = look.particle !== 'rain';
    }
    const kind = preset ? WEATHER_LOOKS[preset].particle : 'none';
    if (this.weatherRain) this.weatherRain.visible = this.isAviary && kind === 'rain';
    if (this.weatherSnow) this.weatherSnow.visible = this.isAviary && kind === 'snow';
    this.weatherGroup.visible = this.isAviary && kind !== 'none';
  }

  /** Wave 3: show an aviary weather look, or null to return to the normal day/night sky. */
  setWeather(preset: WeatherPreset | null): void {
    if (this.weatherPreset === preset) return;
    this.weatherPreset = preset;
    // v1.18: turning the weather off ends any weather mood at once.
    if (!preset) {
      for (const rt of this.rigs.values()) { rt.weatherKind = null; rt.weatherUntil = 0; rt.weatherBubbleUntil = 0; }
    }
    this.applyWeatherLook(preset);
    if (this.lightState) this.applyLighting(this.lightState);
  }

  /** Reduced motion: rain and snow fall slower without sway. */
  setFxReducedMotion(flag: boolean): void {
    this.fxReduced = flag;
  }

  /** Sky colour behind the aviary: weather look first, else day/night. */
  private aviarySkyHex(): number {
    if (this.weatherPreset) return WEATHER_LOOKS[this.weatherPreset].skyColor;
    return this.lightState?.isNight ? 0x4a6491 : AVIARY_SKY;
  }

  private updateWeatherFx(dt: number): void {
    if (!this.isAviary || !this.weatherPreset) return;
    const kind = WEATHER_LOOKS[this.weatherPreset].particle;
    if (kind === 'rain' && this.weatherRain) {
      const fall = this.fxReduced ? 0.4 : 1;
      const drift = this.fxReduced ? 0 : 0.45 * dt;
      const pos = this.rainPos;
      const attr = this.weatherRain.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.rainSpeed.length; i++) {
        let x = pos[i * 6] - drift;
        let y = pos[i * 6 + 1] - this.rainSpeed[i] * fall * dt;
        if (y < 0.05) {
          y = 4.7 + Math.random() * 0.4;
          x = -4.7 + Math.random() * 9.2;
        }
        if (x < -4.75) x += 9.3;
        pos[i * 6] = x; pos[i * 6 + 1] = y;
        pos[i * 6 + 3] = x - 0.05; pos[i * 6 + 4] = y - 0.34;
      }
      attr.needsUpdate = true;
    } else if (kind === 'snow' && this.weatherSnow) {
      const fall = this.fxReduced ? 0.4 : 1;
      const sway = this.fxReduced ? 0 : 0.32;
      const pos = this.snowPos;
      const attr = this.weatherSnow.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.snowSpeed.length; i++) {
        let y = pos[i * 3 + 1] - this.snowSpeed[i] * fall * dt;
        if (y < 0.02) y = 4.6 + Math.random() * 0.3;
        pos[i * 3] = this.snowBaseX[i] + Math.sin(this.time * 0.9 + this.snowPhase[i]) * sway;
        pos[i * 3 + 1] = y;
      }
      attr.needsUpdate = true;
    }
  }

  /** Wire-mesh netting texture for the aviary screens (transparent canvas with white diamond netting). */
  private getScreenTexture(): THREE.CanvasTexture {
    if (this.aviaryScreenTex) return this.aviaryScreenTex;
    const tex = canvasTexture(256, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.62)';
      ctx.lineWidth = 1.4;
      for (let i = -h; i < w + h; i += 9) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke();
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 2);
    this.aviaryScreenTex = tex;
    return tex;
  }

  /** Sunny meadow floor for the aviary: two-tone grass checker, tufts and little daisies. */
  private getAviaryFloorTexture(): THREE.CanvasTexture {
    const key = 'aviary_meadow';
    let tex = this.floorTexCache.get(key);
    if (tex) return tex;
    tex = canvasTexture(512, 512, (ctx, w, h) => {
      const s = w / 10;
      const greens = ['#8ccf6c', '#82c663'];
      for (let ty = 0; ty < 10; ty++) {
        for (let tx = 0; tx < 10; tx++) {
          ctx.fillStyle = greens[(tx + ty) % 2];
          ctx.fillRect(tx * s, ty * s, s, s);
          // Grass tufts
          ctx.strokeStyle = 'rgba(52,110,50,0.28)';
          ctx.lineWidth = 2;
          for (let k = 0; k < 5; k++) {
            const gx = tx * s + (((tx * 37 + ty * 53 + k * 29) % 40) / 40) * s * 0.8 + s * 0.1;
            const gy = ty * s + (((tx * 71 + ty * 17 + k * 41) % 40) / 40) * s * 0.8 + s * 0.15;
            ctx.beginPath();
            ctx.moveTo(gx, gy + 5); ctx.lineTo(gx + 2, gy);
            ctx.moveTo(gx + 3, gy + 5); ctx.lineTo(gx + 4, gy + 1);
            ctx.stroke();
          }
          // Tiny daisies on a few tiles
          if ((tx * 3 + ty * 5) % 7 === 0) {
            const fx = tx * s + s * 0.62, fy = ty * s + s * 0.36;
            ctx.fillStyle = '#fffbe8';
            for (let k = 0; k < 5; k++) {
              ctx.beginPath();
              ctx.arc(fx + Math.cos(k * 1.256) * 3.4, fy + Math.sin(k * 1.256) * 3.4, 2.4, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = '#ffd34d';
            ctx.beginPath(); ctx.arc(fx, fy, 2.2, 0, Math.PI * 2); ctx.fill();
          }
          // Soft tile border
          ctx.strokeStyle = 'rgba(48,104,46,0.22)';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(tx * s + 1.25, ty * s + 1.25, s - 2.5, s - 2.5);
        }
      }
      // Warm sun wash across the meadow
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, 'rgba(255,246,190,0.20)');
      g.addColorStop(0.45, 'rgba(255,246,190,0.02)');
      g.addColorStop(1, 'rgba(255,246,190,0.12)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    tex.anisotropy = 4;
    this.floorTexCache.set(key, tex);
    return tex;
  }

  // ---- Palette textures ---------------------------------------------------------------

  private getFloorTexture(paletteId: string): THREE.CanvasTexture {
    let tex = this.floorTexCache.get(paletteId);
    if (tex) return tex;
    const pal: RoomPalette = PALETTES[paletteId] ?? PALETTES.honey;
    tex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = pal.floorBase;
      ctx.fillRect(0, 0, w, h);
      const s = w / 10;
      for (let ty = 0; ty < 10; ty++) {
        for (let tx = 0; tx < 10; tx++) {
          ctx.fillStyle = (tx + ty) % 2 === 0 ? pal.floorBase : pal.floorAlt;
          ctx.fillRect(tx * s, ty * s, s, s);
          // Soft plank highlight
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(tx * s + 3, ty * s + 3, s - 6, 5);
          // Tiny wood-grain dashes
          ctx.strokeStyle = 'rgba(120,80,40,0.08)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          const yy = ty * s + s * 0.68;
          ctx.moveTo(tx * s + s * 0.18, yy);
          ctx.lineTo(tx * s + s * 0.6, yy);
          ctx.stroke();
          // Tile border
          ctx.strokeStyle = pal.floorLine;
          ctx.lineWidth = 3;
          ctx.strokeRect(tx * s + 1.5, ty * s + 1.5, s - 3, s - 3);
        }
      }
      // Outer wall shadow vignette
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.22);
      g.addColorStop(0, 'rgba(90,60,30,0.16)');
      g.addColorStop(1, 'rgba(90,60,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h * 0.22);
      const gl = ctx.createLinearGradient(0, 0, w * 0.14, 0);
      gl.addColorStop(0, 'rgba(90,60,30,0.13)');
      gl.addColorStop(1, 'rgba(90,60,30,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(0, 0, w * 0.14, h);
    });
    tex.anisotropy = 4;
    this.floorTexCache.set(paletteId, tex);
    return tex;
  }

  private getWallTexture(paletteId: string): THREE.CanvasTexture {
    let tex = this.wallTexCache.get(paletteId);
    if (tex) return tex;
    const pal: RoomPalette = PALETTES[paletteId] ?? PALETTES.honey;
    tex = canvasTexture(512, 164, (ctx, w, h) => {
      ctx.fillStyle = pal.wallBase;
      ctx.fillRect(0, 0, w, h);
      const s = w / 10;
      const rowH = h / 3.2;
      // Rows from top: row index 2 (top) .. 0 (bottom)
      for (let row = 0; row < 3; row++) {
        const yTop = h - (row + 1) * rowH;
        ctx.fillStyle = row === 0 ? pal.wallLow : row === 1 ? shade(pal.wallBase, 0.015) : pal.wallBase;
        ctx.fillRect(0, yTop, w, rowH);
        // Tile grid lines
        for (let col = 0; col < 10; col++) {
          ctx.strokeStyle = row === 0 ? shade(pal.wallLow, -0.08) : shade(pal.wallBase, -0.07);
          ctx.lineWidth = 2;
          ctx.strokeRect(col * s + 1, yTop + 1, s - 2, rowH - 2);
          // Tiny motif on some tiles
          if ((row + col) % 3 === 0 && row > 0) {
            ctx.fillStyle = shade(pal.wallBase, -0.045);
            ctx.beginPath();
            ctx.arc(col * s + s / 2, yTop + rowH / 2, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      // Wainscot trim line between rows 0 and 1
      ctx.fillStyle = pal.wallTrim;
      ctx.fillRect(0, h - rowH - 4, w, 8);
      ctx.fillStyle = shade(pal.wallLow, -0.12);
      ctx.fillRect(0, h - rowH + 4, w, 2);
      // Baseboard
      ctx.fillStyle = pal.wallTrim;
      ctx.fillRect(0, h - 12, w, 12);
      ctx.fillStyle = shade(pal.wallLow, -0.16);
      ctx.fillRect(0, h - 14, w, 2);
      // Top crown trim
      ctx.fillStyle = pal.wallTrim;
      ctx.fillRect(0, 0, w, 8);
      // Accent diamonds along row 1 center
      ctx.fillStyle = pal.accent;
      for (let col = 0; col < 10; col++) {
        if ((col * 7 + 3) % 4 === 0) {
          const cx = col * s + s / 2;
          const cy = h - rowH * 1.5;
          ctx.globalAlpha = 0.28;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 7);
          ctx.lineTo(cx + 7, cy);
          ctx.lineTo(cx, cy + 7);
          ctx.lineTo(cx - 7, cy);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    });
    tex.anisotropy = 4;
    this.wallTexCache.set(paletteId, tex);
    return tex;
  }

  private applyPalette(paletteId: string): void {
    const id = this.isAviary ? 'aviary_meadow' : paletteId;
    if (this.paletteId === id) return;
    this.paletteId = id;
    const pal = PALETTES[paletteId] ?? PALETTES.honey;
    const floorTex = this.isAviary ? this.getAviaryFloorTexture() : this.getFloorTexture(paletteId);
    const wallTex = this.getWallTexture(paletteId);
    this.floorMat.map = floorTex;
    this.floorMat.needsUpdate = true;
    this.wallMatBack.map = wallTex;
    this.wallMatBack.needsUpdate = true;
    this.wallMatLeft.map = wallTex;
    this.wallMatLeft.needsUpdate = true;
    // Give the wall slabs a palette-matched side tint
    this.wallMatBack.color.set(0xffffff);
    this.wallMatLeft.color.set(0xffffff);
    if (this.isAviary) {
      (this.scene.background as THREE.Color).setHex(this.aviarySkyHex());
    } else {
      const bg = new THREE.Color(pal.wallLow).lerp(new THREE.Color(0xbfe0dc), 0.55);
      (this.scene.background as THREE.Color).copy(bg);
    }
  }

  /** Wave 3: switch the room shell between an indoor Rescue Room and the outdoor Aviary. */
  private applyRoomStyle(aviary: boolean): void {
    this.isAviary = aviary;
    this.roomStyleReady = true;
    this.baseGroup.visible = !aviary;
    this.backWallMesh.visible = !aviary;
    this.leftWallMesh.visible = !aviary;
    this.aviaryGroup.visible = aviary;
    this.aviaryBackdrop.visible = aviary;
    this.wallGridGroup.visible = !aviary && this.decorateMode;
    this.totesGroup.visible = !aviary; // quarantine totes stay in the indoor Rescue Rooms
    this.applyWeatherLook(this.weatherPreset); // sky particles show only while the aviary is on screen
    this.paletteId = ''; // force the next applyPalette to repaint the floor and background for this room style
    if (this.lightState) this.applyLighting(this.lightState);
  }

  // ---- Sync API -----------------------------------------------------------------------

  setDecorateMode(on: boolean): void {
    this.decorateMode = on;
    this.floorGrid.visible = on;
    this.wallGridGroup.visible = on && !this.isAviary;
    if (!on) {
      this.clearPreview();
      this.clearDecorDrag();
    }
  }

  /** v1.7 drag-to-move: lift the picked-up piece and glide it toward the finger's tile. */
  setDecorDrag(uid: string, x: number, z: number, valid: boolean): void {
    if (this.decorDragUid !== uid || !this.decorDragMesh) {
      const g = this.furnitureGroup.children.find((c) => c.userData?.uid === uid) as THREE.Group | undefined;
      if (!g) return;
      this.restoreDecorDrag();
      this.decorDragMesh = g;
      this.decorDragUid = uid;
      this.decorDragBase = { x: g.position.x, z: g.position.z, rotY: g.rotation.y };
    }
    this.decorDragTarget = { x, z, valid };
  }

  /** Put the carried piece back and stop following the pointer (cancel, drop, or leaving Decorate). */
  clearDecorDrag(): void {
    this.restoreDecorDrag();
    this.decorDragMesh = null;
    this.decorDragUid = null;
    this.decorDragBase = null;
    this.decorDragTarget = null;
  }

  private restoreDecorDrag(): void {
    const g = this.decorDragMesh;
    const b = this.decorDragBase;
    if (g && b) {
      g.position.set(b.x, 0, b.z);
      g.rotation.set(0, b.rotY, 0);
      g.scale.setScalar(1);
    }
  }

  setDecorPreview(valid: boolean, cells: Array<[number, number]>, entry?: { tx: number; ty: number; rotation: 0 | 90 | 180 | 270 }): void {
    this.clearPreview();
    if (!cells.length) return;
    const b = new MeshBuilder();
    const col = valid ? 0x54d38c : 0xff6a5a;
    for (const [tx, ty] of cells) {
      b.add(P.box(0.92, 0.035, 0.92), col, { pos: [cellCenter(tx), 0.045, cellCenter(ty)], kind: 'glass', noOutline: true });
    }
    // v1.3: directional front-entry arrow for hideouts (cubby / tunnel) so openings never sit flat against a wall.
    if (entry) {
      const yaw = -THREE.MathUtils.degToRad(entry.rotation);
      const ex = cellCenter(entry.tx);
      const ez = cellCenter(entry.ty);
      const arrowCol = 0xffd13b;
      const ax = Math.cos(yaw), az = -Math.sin(yaw); // local +x in world
      const fx = Math.sin(yaw), fz = Math.cos(yaw); // local +z in world
      const at = (lx: number, lz: number): [number, number] => [ex + lx * ax + lz * fx, ez + lx * az + lz * fz];
      const shaft = at(0, 0.10);
      b.add(P.box(0.12, 0.05, 0.34), arrowCol, { pos: [shaft[0], 0.1, shaft[1]], rot: [0, yaw, 0], outline: 0.05 });
      for (const sgn of [-1, 1]) {
        const arm = at(sgn * 0.09, -0.07);
        b.add(P.box(0.11, 0.05, 0.34), arrowCol, { pos: [arm[0], 0.1, arm[1]], rot: [0, yaw + sgn * 0.68, 0], outline: 0.05 });
      }
    }
    const g = b.build();
    g.traverse((o) => {
      o.userData.noPick = true;
      o.raycast = () => {};
    });
    g.userData.noPick = true;
    this.decorPreviewGroup.add(g);
  }

  private clearPreview(): void {
    for (const c of [...this.decorPreviewGroup.children]) {
      this.decorPreviewGroup.remove(c);
      this.disposeDynamic(c);
    }
  }

  private disposeDynamic(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m === INK_OUTLINE_MATERIAL || m === this.hotspotMat || m === this.pickMat || m === this.beamMat || m === this.patchMat) continue;
          if (m.userData?.shared) continue;
          const mm = m as THREE.MeshBasicMaterial;
          if (mm.map && (mm.map as THREE.CanvasTexture).isCanvasTexture) mm.map.dispose();
          m.dispose();
        }
      }
    });
    obj.clear();
  }

  private clearGroup(group: THREE.Group): void {
    for (const c of [...group.children]) {
      group.remove(c);
      this.disposeDynamic(c);
    }
  }

  /** v1.11: draw earned achievement plaques and trophies on the room wall tiles. */
  private rebuildTrophies(room: RoomState): void {
    this.clearGroup(this.trophiesGroup);
    if (room.id === 'aviary_1') return;
    for (const t of room.wallTrophies ?? []) {
      const def = ACHIEVEMENT_DEFS.find((d) => d.id === t.achievementId);
      if (!def) continue;
      const isTrophy = def.kind === 'trophy';
      const tex = canvasTexture(256, 256, (ctx) => {
      const rr = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      };
      // Wooden backing plaque.
      ctx.fillStyle = isTrophy ? '#7a4a22' : '#4c6b63';
      rr(10, 10, 236, 236, 44);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#1f2a2c';
      rr(10, 10, 236, 236, 44);
      ctx.stroke();
      // Medal disc.
      ctx.fillStyle = isTrophy ? '#ffe08a' : '#c9efe0';
      ctx.beginPath();
      ctx.arc(128, 102, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1f2a2c';
      ctx.stroke();
      // Ribbon with the award name.
      ctx.fillStyle = isTrophy ? '#f4b63f' : '#7fc7b5';
      rr(26, 176, 204, 50, 16);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#1f2a2c';
      rr(26, 176, 204, 50, 16);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '92px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
      ctx.fillText(def.emoji, 128, 106);
      ctx.fillStyle = '#1f2a2c';
      const label = def.name.length > 18 ? `${def.name.slice(0, 17)}…` : def.name;
      ctx.font = 'bold 24px "Nunito", "Trebuchet MS", sans-serif';
      ctx.fillText(label, 128, 201);
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      const cx = t.col - 4.5;
      const cy = t.row + 0.5;
      if (t.wall === 'back') {
        mesh.position.set(cx, cy, -4.86);
      } else {
        mesh.position.set(-4.86, cy, cx);
        mesh.rotation.y = Math.PI / 2;
      }
      mesh.userData.trophyUid = t.uid;
      this.trophiesGroup.add(mesh);
    }
  }

  private computeSigs(state: SaveState, roomId: RoomZoneId): Record<string, string> {
    const room = state.rooms[roomId];
    const slots = Math.min(8, quarantineSlotCount(state, roomId));
    return {
      palette: `${roomId === 'aviary_1' ? 'aviary' : 'indoor'}|${room.floorTheme}|${room.wallTheme}`,
      totes: `${roomId}|${slots}`,
      windows: JSON.stringify([room.windows.map((w) => [w.wall, w.col, w.row]), Math.min(3, state.releasedAlumni.length), room.wallTheme]),
      trophies: JSON.stringify([(room.wallTrophies ?? []).map((t) => [t.uid, t.achievementId, t.wall, t.col, t.row]), room.wallTheme]),
      furniture: JSON.stringify(room.furniture.map((f) => [f.uid, f.itemId, f.x, f.y, f.rotation, f.noveltySec > 0 ? 1 : 0])),
      bowls: JSON.stringify([room.bowls.map((b) => [b.id, b.kind, b.x, b.y, Math.round(b.fill * 20), b.flagged ? 1 : 0, b.sanitizeStep, b.isBath ? 1 : 0]), state.ownedTools.includes('oversized_splash_tray') ? 1 : 0]),
      // v1.12: dropping type + Show Floor Droppings toggle change the floor mess visuals.
      messes: JSON.stringify([room.messes.map((m) => [m.id, m.kind, m.x, m.y, m.contaminated ? 1 : 0, m.droppingType ?? '']), state.settings.showFloorDroppings !== false ? 1 : 0]),
      props: JSON.stringify(room.props.map((p) => [p.id, p.kind, p.x, p.y, Math.round(p.yaw * 10), p.carriedBy ?? '', (p.noveltySec ?? 0) > 0 ? 1 : 0])),
      nests: JSON.stringify(room.nests.map((n) => [n.id, n.x, n.y, n.twigs, n.eggState])),
      crates: JSON.stringify(state.pendingCrates.filter((c) => c.roomId === roomId).map((c) => [c.id, c.itemId])),
    };
  }

  sync(state: SaveState, roomId: RoomZoneId): void {
    const room = state.rooms[roomId];
    if (!room) return;
    this.lastState = state;
    const prevRoom = this.lastRoomId;
    this.lastRoomId = roomId;
    if (prevRoom !== roomId) {
      // v1.14: a radio party belongs to the room where it started; stop it when the room changes.
      this.radioPartyUntil = 0;
      this.radioGroup.rotation.z = 0;
      this.radioGroup.position.y = 0;
      this.radioGroup.scale.setScalar(1);
      this.funSounds.length = 0;
      this.funSfxGapUntil = 0;
      this.funHolds.length = 0;
    }

    // Wrap pending triage birds safely inside the room if a save has odd coordinates.
    // Wave 3: swap between the indoor Rescue Room shell and the Outdoor Aviary shell when the active room changes.
    const wantAviary = roomId === 'aviary_1';
    if (!this.roomStyleReady || wantAviary !== this.isAviary) this.applyRoomStyle(wantAviary);
    const sigs = this.computeSigs(state, roomId);
    if (sigs.palette !== this.sigs.palette) this.applyPalette(room.floorTheme);
    if (sigs.totes !== this.sigs.totes) this.rebuildTotes(state, roomId);
    if (sigs.windows !== this.sigs.windows) this.rebuildWindows(state, room);
    if (sigs.trophies !== this.sigs.trophies) this.rebuildTrophies(room);
    if (sigs.furniture !== this.sigs.furniture) this.rebuildFurniture(room);
    if (sigs.bowls !== this.sigs.bowls) this.rebuildBowls(state, room);
    if (sigs.messes !== this.sigs.messes) this.rebuildMesses(room, state.settings.showFloorDroppings !== false);
    if (sigs.props !== this.sigs.props) this.rebuildProps(room);
    if (sigs.nests !== this.sigs.nests) this.rebuildNests(room);
    if (sigs.crates !== this.sigs.crates) this.rebuildCrates(state, roomId);
    this.sigs = sigs;
    this.rebuildToySpots(room);

    // v1.6: keep the Bath Time splash going after a reload, and stop it when the session ends.
    if (this.bathFxPool) {
      const left = ((room.bathTimeUntil ?? 0) - Date.now()) / 1000;
      this.bathFxUntil = left > 0 ? this.time + left : 0;
    }

    this.syncRigs(state, roomId);
    if (this.benchBirdId) {
      const b = state.birds.find((x) => x.id === this.benchBirdId);
      if (!b) this.setBenchBird(null);
    }
  }

  private rebuildTotes(state: SaveState, roomId: RoomZoneId): void {
    this.clearGroup(this.totesGroup);
    if (this.isAviary) return; // the aviary is a healthy-only flight space: no quarantine totes there
    // Only the 2 permanent clear totes are physical. Extra overflow totes live on the virtual Quarantine Shelf
    // in the Care Bench UI, so a fully furnished 10x10 floor never blocks an outbreak.
    const slots = Math.min(BALANCE.QUARANTINE_BASE_SLOTS, quarantineSlotCount(state, roomId));
    const b = new MeshBuilder();
    const cols = [0xbfe4f5, 0xbde8dd, 0xffd9e2, 0xe6dcfa, 0xfff0c4, 0xd5edc6, 0xffe0cc, 0xd3e9f0];
    for (let i = 0; i < slots; i++) {
      const p = totePos(i);
      const color = cols[i % cols.length];
      b.add(P.box(0.96, 0.14, 0.74), color, { pos: [p.x, 0.07, p.z], outline: 0.045 });
      b.add(P.box(0.96, 0.3, 0.07), color, { pos: [p.x, 0.27, p.z - 0.335], outline: 0.045 });
      b.add(P.box(0.07, 0.3, 0.74), color, { pos: [p.x - 0.445, 0.27, p.z], outline: 0.045 });
      b.add(P.box(0.07, 0.22, 0.74), color, { pos: [p.x + 0.445, 0.23, p.z], outline: 0.045 });
      b.add(P.box(0.9, 0.2, 0.06), color, { pos: [p.x, 0.16, p.z + 0.35], outline: 0.04 });
      b.add(P.box(0.74, 0.07, 0.54), COL.cream, { pos: [p.x, 0.18, p.z + 0.02], outline: 0.035 });
      b.add(P.torus(0.3, 0.045, 6, 14, Math.PI), COL.cream, { pos: [p.x, 0.44, p.z - 0.32], outline: 0.04 });
      b.add(P.circle(0.11, 14), COL.white, { pos: [p.x + 0.24, 0.28, p.z + 0.388], kind: 'flat', noOutline: true });
      b.add(P.box(0.035, 0.1, 0.01), COL.dark, { pos: [p.x + 0.24, 0.28, p.z + 0.392], kind: 'flat', noOutline: true });
    }
    const g = b.build();
    g.userData.noPick = true;
    g.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
    this.totesGroup.add(g);
  }

  private makeWindowTexture(pal: RoomPalette, showAlumni: boolean, variant: number): THREE.CanvasTexture {
    return canvasTexture(256, 256, (ctx, w, h) => {
      // Sky
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#8fd2f0');
      sky.addColorStop(0.62, '#c3ebfa');
      sky.addColorStop(1, '#e9f8dc');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      // Clouds + sun glow
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      for (const [cx, cy, cr] of [[60 + variant * 16, 70, 24], [92 + variant * 16, 62, 19], [196 - variant * 10, 100, 20], [222 - variant * 10, 96, 15]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,244,190,0.5)';
      ctx.beginPath();
      ctx.arc(200, 40, 34, 0, Math.PI * 2);
      ctx.fill();
      // Distant tree/hill silhouette
      ctx.fillStyle = '#9ed7a3';
      ctx.beginPath();
      ctx.arc(36, 250, 56, 0, Math.PI * 2);
      ctx.arc(120, 262, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7fc58d';
      ctx.beginPath();
      ctx.arc(224, 252, 44, 0, Math.PI * 2);
      ctx.fill();
      // Alumni silhouette perched outside on the sill
      if (showAlumni) {
        ctx.fillStyle = 'rgba(58,62,78,0.88)';
        ctx.beginPath();
        ctx.ellipse(174, 196, 25, 17, -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(198, 176, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(208, 176); ctx.lineTo(222, 180); ctx.lineTo(208, 183); ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(152, 198); ctx.lineTo(126, 214); ctx.lineTo(160, 210); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(58,62,78,0.88)';
        ctx.fillRect(168, 210, 4, 12);
        ctx.fillRect(180, 210, 4, 12);
      }
      // Charcoal safety mesh (diamond lattice)
      ctx.strokeStyle = 'rgba(44,48,58,0.62)';
      ctx.lineWidth = 3;
      const step = 24;
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke();
      }
      // Inner frame + crossbars
      const frame = pal.accent;
      ctx.strokeStyle = frame;
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, w - 40, h - 40);
      ctx.strokeStyle = frame;
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(w / 2, 14); ctx.lineTo(w / 2, h - 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(14, h * 0.48); ctx.lineTo(w - 14, h * 0.48); ctx.stroke();
      // Little latch detail
      ctx.fillStyle = '#fff6e8';
      ctx.beginPath(); ctx.arc(w / 2, h * 0.48, 7, 0, Math.PI * 2); ctx.fill();
    });
  }

  private rebuildWindows(state: SaveState, room: RoomState): void {
    this.clearGroup(this.windowsGroup);
    this.clearGroup(this.windowsSillGroup);
    this.clearGroup(this.windowsFxGroup);
    this.sunFx = [];
    this.sunDirty = false;
    this.sunUntil = 0;
    // Wave 3: the aviary is screened all around, so it shows no cut windows.
    if (room.id === 'aviary_1') return;
    const pal = PALETTES[room.wallTheme] ?? PALETTES.honey;
    const sillB = new MeshBuilder();
    const alumniCount = Math.min(3, state.releasedAlumni.length);
    room.windows.forEach((win, idx) => {
      const cx = win.col - 4.5;
      const cy = win.row + 0.5;
      const isBack = win.wall === 'back';
      const showAlumni = idx < alumniCount;
      const tex = this.makeWindowTexture(pal, showAlumni, idx);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), new THREE.MeshBasicMaterial({ map: tex }));
      if (isBack) {
        pane.position.set(cx, cy, -4.93);
      } else {
        pane.position.set(-4.93, cy, cx);
        pane.rotation.y = Math.PI / 2;
      }
      pane.userData.noPick = true;
      pane.raycast = () => {};
      this.windowsGroup.add(pane);

      // Sill
      // Sill perches live only on row 1 (height = row * 1.2 + 0.15). Row 2 stays a skylight window.
      if (win.row === WINDOW_PERCH_ROW) {
        if (isBack) sillB.add(P.box(1.0, 0.07, 0.2), COL.cream, { pos: [cx, windowSillY(win.row), -4.86], outline: 0.045 });
        else sillB.add(P.box(0.2, 0.07, 1.0), COL.cream, { pos: [-4.86, windowSillY(win.row), cx], outline: 0.045 });
      }

      // Angled warm sunbeam shaft
      const beamLen = 2.25;
      const tilt = -1.05;
      const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.82, beamLen), this.beamMat);
      beam.rotation.x = tilt;
      if (isBack) {
        beam.position.set(cx, Math.max(0.35, cy - 0.68), -4.88 + 1.16);
        beam.userData.noPick = true;
        this.windowsFxGroup.add(beam);
        // Floor sunny patch where the beam lands
        const patch = new THREE.Mesh(new THREE.CircleGeometry(0.62, 22), this.patchMat);
        patch.rotation.x = -Math.PI / 2;
        patch.scale.set(1.45, 1, 1.0);
        patch.position.set(cx - 0.05, 0.035, -2.55);
        patch.userData.noPick = true;
        this.windowsFxGroup.add(patch);
        this.sunFx.push({
          wall: win.wall, col: win.col, row: win.row, patch, beam,
          patchBase: patch.position.clone(), beamBase: beam.position.clone(), panePos: new THREE.Vector3(cx, cy, -4.84),
        });
      } else {
        const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
        beam.quaternion.copy(qy.multiply(qx));
        beam.position.set(-4.88 + 1.16, Math.max(0.35, cy - 0.68), cx);
        beam.userData.noPick = true;
        this.windowsFxGroup.add(beam);
        const patch = new THREE.Mesh(new THREE.CircleGeometry(0.62, 22), this.patchMat);
        patch.rotation.x = -Math.PI / 2;
        patch.scale.set(1.0, 1, 1.45);
        patch.position.set(-2.55, 0.035, cx + 0.05);
        patch.userData.noPick = true;
        this.windowsFxGroup.add(patch);
        this.sunFx.push({
          wall: win.wall, col: win.col, row: win.row, patch, beam,
          patchBase: patch.position.clone(), beamBase: beam.position.clone(), panePos: new THREE.Vector3(-4.84, cy, cx),
        });
      }
    });
    const sill = sillB.build();
    sill.userData.noPick = true;
    sill.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
    this.windowsSillGroup.add(sill);
  }

  private rebuildFurniture(room: RoomState): void {
    this.clearGroup(this.furnitureGroup);
    this.decorDragMesh = null;
    this.decorDragUid = null;
    this.decorDragBase = null;
    this.decorDragTarget = null;
    this.freshFurniture = [];
    this.bathItemSpots = [];
    this.bathFxPool = null;
    for (const item of room.furniture) {
      const g = buildFurnitureMesh(item);
      g.traverse((o) => {
        // Keep meshes pickable via ancestors (group has userData uid).
        if (o.userData.noPick === undefined) o.userData.noPick = false;
      });
      this.furnitureGroup.add(g);
      const fdef = getCatalogItem(item.itemId);
      if (fdef?.bath) {
        const [bx, bz] = itemWorldCenter(item);
        this.bathItemSpots.push({ x: bx, z: bz });
        if (item.itemId === BATH_TIME_POOL_ID) this.bathFxPool = { x: bx, z: bz };
      }
      if (item.noveltySec > 0) {
        const def = getCatalogItem(item.itemId);
        if (def) {
          const swap = item.rotation === 90 || item.rotation === 270;
          const w = swap ? def.d : def.w;
          const d = swap ? def.w : def.d;
          this.freshFurniture.push({ x: spanCenter(item.x, w), z: spanCenter(item.y, d) });
        }
      }
    }
  }

  /** v1.15 toy reactions: floor spots at swings, pools, hideouts and cut windows where birds act out a toy moment. */
  private rebuildToySpots(room: RoomState): void {
    const spots: ToySpot[] = [];
    for (const f of room.furniture) {
      const def = getCatalogItem(f.itemId);
      if (!def || def.kind !== 'furniture') continue;
      const swap = f.rotation === 90 || f.rotation === 270;
      const w = swap ? def.d : def.w;
      const d = swap ? def.w : def.d;
      const cx = spanCenter(f.x, w);
      const cz = spanCenter(f.y, d);
      if (def.activity === 'swing' && def.elevated && !def.hideout) {
        const y = (PERCH_Y[def.render] ?? 0.6) + (def.render.includes('fountain') ? 0.15 : 0);
        spots.push({ kind: 'swing', x: cx, z: cz, yMin: Math.max(0.25, y - 0.3), yMax: y + 0.45, r: 0.65 });
      }
      if (def.bath) {
        spots.push({ kind: 'pool', x: cx, z: cz, yMin: 0.03, yMax: 0.24, r: Math.max(w, d) / 2 + 0.05 });
      }
      if (def.hideout) {
        spots.push({ kind: 'hideout', x: cx, z: cz + d * 0.28, yMin: -0.02, yMax: 0.2, r: Math.max(0.95, Math.min(1.25, w * 0.6)), yaw: 0 });
      }
    }
    for (const b of room.bowls) {
      if (!b.isBath) continue;
      spots.push({ kind: 'pool', x: spanCenter(b.x, 2), z: spanCenter(b.y, 2), yMin: 0.03, yMax: 0.24, r: 1.05 });
    }
    for (const win of room.windows) {
      if (win.row !== WINDOW_PERCH_ROW) continue;
      if (win.wall === 'back') spots.push({ kind: 'window', x: win.col - 4.5, z: -4.15, yMin: -0.02, yMax: 0.2, r: 0.85, yaw: Math.PI });
      else spots.push({ kind: 'window', x: -4.05, z: win.col - 4.5, yMin: -0.02, yMax: 0.2, r: 0.85, yaw: -Math.PI / 2 });
    }
    this.toySpots = spots;
  }

  private rebuildBowls(state: SaveState, room: RoomState): void {
    this.clearGroup(this.bowlsGroup);
    this.clearGroup(this.bowlsPickGroup);
    this.flaggedRings = [];
    this.bathSpots = [];
    const hasOversized = state.ownedTools.includes('oversized_splash_tray');
    for (const bowl of room.bowls) {
      const [wx, wz] = bowlWorldCenter(bowl);
      const b = new MeshBuilder();
      if (bowl.isBath) {
        const size = hasOversized ? 1.82 : 1.68;
        b.add(P.box(size, 0.13, size), 0xf4e6d0, { pos: [0, 0.065, 0], outline: 0.05 });
        for (const s of [-1, 1]) {
          b.add(P.box(size + 0.04, 0.2, 0.12), COL.teal, { pos: [0, 0.13, s * (size / 2 - 0.03)], outline: 0.05 });
          b.add(P.box(0.12, 0.2, size + 0.04), COL.teal, { pos: [s * (size / 2 - 0.03), 0.13, 0], outline: 0.05 });
        }
        const wf = Math.max(0, Math.min(1, bowl.fill));
        if (wf > 0.03) {
          const ws = (size - 0.24) * (0.55 + 0.45 * Math.sqrt(wf));
          const wcol = wf < 0.3 ? 0xb9d4d8 : COL.water;
          b.add(P.box(ws, 0.035, ws), wcol, { pos: [0, 0.145, 0], kind: 'glass', noOutline: true });
          // Floating leaf / ripples
          b.add(P.sph(0.11, 8, 5), COL.leaf, { pos: [ws * 0.2, 0.175, -ws * 0.18], scale: [1.2, 0.25, 0.9], noOutline: true });
          b.add(P.torus(0.2, 0.018, 5, 16), 0xffffff, { pos: [-ws * 0.18, 0.172, ws * 0.16], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
        } else {
          b.add(P.circle(0.35, 16), 0xc9b8a6, { pos: [0, 0.138, 0], rot: [-Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
        }
      } else {
        const isSeed = bowl.kind === 'seed';
        const bodyCol = isSeed ? COL.coral : COL.sky;
        b.add(P.cyl(0.36, 0.24, 0.24, 16), bodyCol, { pos: [0, 0.13, 0], outline: 0.055 });
        b.add(P.cyl(0.3, 0.3, 0.04, 16), isSeed ? 0xfbe9c8 : 0xd9f1f8, { pos: [0, 0.248, 0], kind: 'flat', noOutline: true });
        const wf = Math.max(0, Math.min(1, bowl.fill));
        if (wf > 0.04) {
          if (isSeed) {
            const sc = 0.55 + 0.45 * Math.sqrt(wf);
            b.add(P.cyl(0.27 * sc, 0.24 * sc, 0.05 + 0.05 * wf, 14), COL.seed, { pos: [0, 0.27 + 0.02 * wf, 0], noOutline: true });
            for (let i = 0; i < 6; i++) {
              const a = i * 1.05;
              b.add(P.sph(0.035, 6, 4), i % 2 ? 0xb98b4f : 0xe6c386, { pos: [Math.cos(a) * 0.13 * sc, 0.3 + 0.03 * wf, Math.sin(a) * 0.13 * sc], noOutline: true });
            }
          } else {
            b.add(P.cyl(0.275, 0.275, 0.028, 16), wf < 0.3 ? 0xb9d4d8 : COL.water, { pos: [0, 0.275, 0], kind: 'glass', noOutline: true });
          }
        }
      }
      const g = b.build();
      g.position.set(wx, 0, wz);
      g.userData.hotspot = 'bowl';
      g.userData.bowlId = bowl.id;
      this.bowlsGroup.add(g);

      if (bowl.flagged) {
        const rad = bowl.isBath ? 1.18 : 0.56;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.055, 6, 36), flatMat(0xffb347, { transparent: true, opacity: 0.85, depthWrite: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(wx, 0.06, wz);
        ring.userData.noPick = true;
        ring.raycast = () => {};
        ring.renderOrder = 3;
        this.bowlsGroup.add(ring);
        this.flaggedRings.push(ring);
      }
      if (bowl.kind === 'water' && bowl.isBath && bowl.fill > 0.15) {
        this.bathSpots.push({ x: wx, z: wz });
      }
      const pickSize = bowl.isBath ? 1.9 : 0.95;
      const pick = this.addHelperBox(pickSize, 0.5, pickSize, wx, 0.25, wz, { hotspot: 'bowl', bowlId: bowl.id }, this.bowlsPickGroup);
      pick.userData.noPick = false;
    }
  }

  private rebuildMesses(room: RoomState, showFloorDroppings = true): void {
    this.clearGroup(this.messGroup);
    this.clearGroup(this.messPickGroup);
    for (const mess of room.messes) {
      const wx = cellCenter(mess.x);
      const wz = cellCenter(mess.y);
      const b = new MeshBuilder();
      // v1.12: stylized clay-style dropping clues, or neutral tidy sparkle-towel sweep markers when the toggle is OFF.
      const view = floorDroppingView(mess, showFloorDroppings);
      if (view.render === 'droplet') {
        const col = parseInt(view.color.slice(1), 16);
        b.add(P.sph(0.115, 10, 6), col, { pos: [0, 0.075, 0], scale: [1.25, 0.72, 1], noOutline: true });
        b.add(P.sph(0.07, 8, 5), col, { pos: [0.09, 0.07, -0.05], scale: [1.1, 0.6, 0.9], noOutline: true });
        // Pale badge disc under the micro-icon keeps the icon readable against every droplet color.
        b.add(P.sph(0.075, 10, 5), 0xfff7e6, { pos: [-0.03, 0.135, 0.02], scale: [1, 0.32, 1], noOutline: true });
        const iconCol = 0x2b2129;
        switch (view.iconId) {
          case 'coil':
            b.add(P.torus(0.042, 0.017, 5, 12), iconCol, { pos: [-0.03, 0.16, 0.02], rot: [Math.PI / 2, 0, 0], noOutline: true });
            break;
          case 'bubble':
            b.add(P.sph(0.026, 6, 4), iconCol, { pos: [-0.055, 0.16, 0.02], noOutline: true });
            b.add(P.sph(0.02, 6, 4), iconCol, { pos: [0, 0.165, -0.01], noOutline: true });
            break;
          case 'alert-drop':
            b.add(P.sph(0.036, 6, 4), iconCol, { pos: [-0.03, 0.165, 0.02], scale: [0.8, 1.3, 0.8], noOutline: true });
            break;
          case 'water-wave':
            b.add(P.torus(0.04, 0.013, 5, 12), iconCol, { pos: [-0.03, 0.16, 0.02], rot: [Math.PI / 2, 0, 0], scale: [1.3, 1, 1], noOutline: true });
            break;
          case 'seed':
            for (let i = -1; i <= 1; i++) b.add(P.sph(0.018, 6, 4), iconCol, { pos: [-0.03 + i * 0.034, 0.16, 0.02], scale: [1.3, 1, 1], noOutline: true });
            break;
          case 'empty-bowl':
            b.add(P.torus(0.036, 0.014, 5, 12), iconCol, { pos: [-0.03, 0.16, 0.02], rot: [Math.PI / 2, 0, 0], noOutline: true });
            break;
          default:
            b.add(P.sph(0.026, 6, 4), iconCol, { pos: [-0.03, 0.16, 0.02], noOutline: true });
        }
      } else if (view.render === 'tidy') {
        // Show Floor Droppings OFF: zero floor-poop visuals. A neutral folded towel + sparkle sweep marker.
        b.add(P.sph(0.24, 10, 6), 0xe4efe8, { pos: [0, 0.03, 0], scale: [1.2, 0.14, 0.95], kind: 'flat', noOutline: true });
        b.add(P.sph(0.15, 8, 5), 0xf4fbf6, { pos: [0.08, 0.055, -0.04], scale: [1.2, 0.18, 0.9], noOutline: true });
        b.add(P.sph(0.05, 6, 4), 0xfff3b0, { pos: [-0.11, 0.09, 0.07], scale: [0.6, 1, 0.6], noOutline: true });
        b.add(P.sph(0.035, 6, 4), 0xfff3b0, { pos: [0.15, 0.085, 0.1], scale: [0.6, 1, 0.6], noOutline: true });
        b.add(P.sph(0.03, 6, 4), 0x7db89a, { pos: [-0.02, 0.085, -0.14], noOutline: true });
      } else if (view.render === 'splash') {
        b.add(P.torus(0.3, 0.055, 5, 20), 0x9fe3ef, { pos: [0, 0.035, 0], rot: [Math.PI / 2, 0, 0], kind: 'glass', noOutline: true });
        b.add(P.circle(0.24, 18), 0xbfeaf2, { pos: [0.04, 0.03, 0.03], rot: [-Math.PI / 2, 0, 0], kind: 'glass', noOutline: true });
        b.add(P.sph(0.07, 6, 4), 0xffffff, { pos: [-0.18, 0.06, 0.14], scale: [1.4, 0.4, 1], noOutline: true });
      } else {
        b.add(P.sph(0.28, 10, 6), 0xf1f6f4, { pos: [0, 0.035, 0], scale: [1.25, 0.2, 1.0], kind: 'glass', noOutline: true });
        b.add(P.sph(0.14, 8, 5), 0xffffff, { pos: [0.14, 0.075, -0.05], scale: [1.1, 0.45, 1], noOutline: true });
        b.add(P.sph(0.1, 8, 5), 0xd7e7e2, { pos: [-0.16, 0.07, 0.1], scale: [1.2, 0.45, 1], noOutline: true });
      }
      if (mess.contaminated) {
        b.add(P.torus(0.36, 0.032, 5, 22), 0xffb347, { pos: [0, 0.045, 0], rot: [Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
      }
      const g = b.build();
      g.position.set(wx, 0, wz);
      g.userData.hotspot = 'mess';
      g.userData.messId = mess.id;
      g.userData.contaminated = mess.contaminated;
      this.messGroup.add(g);
      const pick = this.addHelperBox(0.82, 0.34, 0.82, wx, 0.16, wz, { hotspot: 'mess', messId: mess.id, contaminated: mess.contaminated }, this.messPickGroup);
      pick.userData.noPick = false;
    }
  }

  private rebuildProps(room: RoomState): void {
    this.clearGroup(this.propsGroup);
    this.clearGroup(this.propsPickGroup);
    this.freshProps = [];
    for (const prop of room.props) {
      if (prop.carriedBy) continue;
      const wx = cellCenter(prop.x);
      const wz = cellCenter(prop.y);
      const g = buildLoosePropMesh(prop.kind);
      g.position.set(wx, 0, wz);
      g.rotation.y = prop.yaw;
      g.userData.hotspot = 'prop';
      g.userData.propId = prop.id;
      this.propsGroup.add(g);
      const pick = this.addHelperBox(0.62, 0.45, 0.62, wx, 0.22, wz, { hotspot: 'prop', propId: prop.id }, this.propsPickGroup);
      pick.userData.noPick = false;
      if ((prop.noveltySec ?? 0) > 0) this.freshProps.push({ x: wx, z: wz });
    }
  }

  private rebuildNests(room: RoomState): void {
    this.clearGroup(this.nestsGroup);
    this.clearGroup(this.nestsPickGroup);
    this.eggRings = [];
    this.nestEggs = [];
    for (const nest of room.nests) {
      const pos = nestVisualPos(room, nest);
      const b = new MeshBuilder();
      const twigs = Math.max(0, Math.min(8, nest.twigs));
      const moundR = 0.36 + twigs * 0.025;
      b.add(P.cyl(moundR, moundR + 0.12, 0.1 + twigs * 0.018, 14), 0xb8865a, { pos: [0, 0.06 + twigs * 0.008, 0], outline: 0.05 });
      b.add(P.circle(moundR * 0.7, 14), 0x8d6544, { pos: [0, 0.115 + twigs * 0.018, 0], rot: [-Math.PI / 2, 0, 0], kind: 'flat', noOutline: true });
      const strands = 7 + twigs;
      for (let i = 0; i < strands; i++) {
        const a = (i / strands) * Math.PI * 2 + nest.x * 0.7;
        b.add(P.cyl(0.022, 0.028, 0.42 + (i % 3) * 0.06, 5), i % 2 ? 0xa87a52 : 0x8d6544, {
          pos: [Math.cos(a) * (moundR - 0.04), 0.135 + (i % 2) * 0.025, Math.sin(a) * (moundR - 0.04)],
          rot: [Math.PI / 2 - 0.1, -a + 0.5, 0],
          noOutline: true,
        });
      }
      if (nest.eggState === 'fegg_cooldown') {
        b.add(P.sph(0.14, 12, 9), 0xfff1cd, { pos: [0, 0.26, 0], scale: [1, 1.25, 1], outline: 0.055 });
        b.add(P.sph(0.035, 6, 4), COL.leaf, { pos: [0.06, 0.33, 0.1], noOutline: true });
        b.add(P.sph(0.03, 6, 4), COL.pink, { pos: [-0.07, 0.25, 0.1], noOutline: true });
        b.add(P.cone(0.05, 0.13, 5), COL.leafDeep, { pos: [0, 0.43, 0], noOutline: true });
      }
      const g = b.build();
      g.position.set(pos.x, 0, pos.z);
      if (nest.eggState === 'incubating') {
        // v1.19: the egg gets its own group so it can wobble in the last seconds before hatching.
        const eb = new MeshBuilder();
        eb.add(P.sph(0.14, 12, 9), 0xfff8ec, { pos: [0, 0, 0], scale: [1, 1.25, 1], outline: 0.055 });
        eb.add(P.sph(0.03, 6, 4), 0xe8d9c2, { pos: [0.05, 0.07, 0.09], noOutline: true });
        eb.add(P.sph(0.024, 6, 4), 0xe8d9c2, { pos: [-0.06, -0.02, 0.11], noOutline: true });
        const egg = eb.build();
        egg.position.set(0, 0.26, 0);
        g.add(egg);
        this.nestEggs.push({ nestId: nest.id, group: egg, baseY: 0.26, seed: (nest.x * 3.7 + nest.y * 5.1) % STAGE_FUN.eggWobbleEverySec, lastTapAt: 0 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 6, 30), flatMat(0xffb347, { transparent: true, opacity: 0.9, depthWrite: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.05;
        ring.userData.noPick = true;
        ring.raycast = () => {};
        g.add(ring);
        this.eggRings.push(ring);
      }
      g.userData.hotspot = 'nest';
      g.userData.nestId = nest.id;
      g.userData.eggState = nest.eggState;
      this.nestsGroup.add(g);
      const pick = this.addHelperBox(0.95, 0.62, 0.95, pos.x, 0.3, pos.z, { hotspot: 'nest', nestId: nest.id, eggState: nest.eggState }, this.nestsPickGroup);
      pick.userData.noPick = false;
    }
  }

  private rebuildCrates(state: SaveState, roomId: RoomZoneId): void {
    this.clearGroup(this.cratesGroup);
    this.clearGroup(this.cratesPickGroup);
    this.crateRings = [];
    const crates = state.pendingCrates.filter((c) => c.roomId === roomId);
    const offsets: Array<[number, number]> = [[0, 0], [-1.0, 0.18], [0.85, 0.3], [-1.75, 0.45], [0.5, 0.9]];
    crates.forEach((crate, i) => {
      const [ox, oz] = offsets[i % offsets.length];
      const x = CRATE_LANDING.x + ox;
      const z = CRATE_LANDING.z + oz;
      const accent = [0xff8066, 0x45b6a5, 0xffc857, 0xc9b8f0, 0xff9fc0][i % 5];
      const g = buildCrateMesh(crate.id, accent);
      g.position.set(x, 0, z);
      g.rotation.y = -0.25 + i * 0.35;
      g.userData.hotspot = 'crate';
      g.userData.crateId = crate.id;
      this.cratesGroup.add(g);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 6, 28), flatMat(0xffd166, { transparent: true, opacity: 0.8, depthWrite: false }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 0.055, z);
      ring.userData.noPick = true;
      ring.raycast = () => {};
      this.cratesGroup.add(ring);
      this.crateRings.push(ring);
      const pick = this.addHelperBox(1.25, 1.15, 1.25, x, 0.55, z, { hotspot: 'crate', crateId: crate.id }, this.cratesPickGroup);
      pick.userData.noPick = false;
    });
  }

  private visualSigFor(bird: Pigeon): string {
    return `${bird.morph}|${bird.lifeStage}|${bird.ailment}|${bird.treatmentStage}|${bird.wrapStyleId ?? ''}|${bird.hasPermanentDisability}|${bird.disabilityType ?? ''}|${bird.isContagious}|${bird.idBandColor ?? ''}|${bird.hasRescueLegBand}|${bird.sipShave ? 1 : 0}|${bird.sex ?? ''}|${bird.paintColor ?? ''}`;
  }

  private syncRigs(state: SaveState, roomId: RoomZoneId): void {
    const room = state.rooms[roomId];
    this.birdsById.clear();
    const wanted = new Map<string, { bird: Pigeon; mode: RigRuntime['mode']; tx: number; ty: number; tz: number; targetYaw: number | null; fixedAnim: AnimHint | null; scaleOverride: number | null }>();
    const quaran = state.birds.filter((b) => isQuarantined(b) && (b.qRoomId ?? b.homeRoomId) === roomId);
    const qIndex = new Map(quaran.map((b, i) => [b.id, i]));
    for (const bird of state.birds) {
      if (bird.id === this.benchBirdId) continue;
      if (bird.roomId === roomId && !bird.pendingTriage && bird.lifeStage !== 'egg') {
        const nest = room.nests.find((n) => n.youngBirdId === bird.id);
        if (nest) {
          const pos = nestVisualPos(room, nest);
          wanted.set(bird.id, {
            bird, mode: 'nest', tx: pos.x, ty: 0.13, tz: pos.z, targetYaw: 0,
            fixedAnim: bird.lifeStage === 'squab' ? 'squab_beg' : 'hop_limp', scaleOverride: null,
          });
          continue;
        }
        if (bird.lifeStage === 'squab') continue;
        wanted.set(bird.id, {
          bird, mode: 'floor', tx: bird.pos[0], ty: bird.pos[1], tz: bird.pos[2], targetYaw: null, fixedAnim: null, scaleOverride: null,
        });
      } else if (bird.pendingTriage && bird.roomId === roomId) {
        const tx = Math.max(-4.2, Math.min(4.2, bird.pos[0] || -3.0));
        const tz = Math.max(-2.9, Math.min(4.2, bird.pos[2] || -1.5));
        wanted.set(bird.id, { bird, mode: 'pending', tx, ty: 0, tz, targetYaw: 0.4, fixedAnim: 'idle', scaleOverride: null });
      } else if (quaran.some((q) => q.id === bird.id)) {
        const qi = qIndex.get(bird.id) ?? 0;
        // Slot 2+ sits on the virtual Quarantine Shelf (not rendered as a floor mesh).
        if (qi >= BALANCE.QUARANTINE_BASE_SLOTS) continue;
        const tp = totePos(qi);
        wanted.set(bird.id, { bird, mode: 'quarantine', tx: tp.x, ty: 0.2, tz: tp.z, targetYaw: Math.PI / 2, fixedAnim: 'pancake_loaf', scaleOverride: 0.55 });
      }
    }

    for (const [id, rt] of [...this.rigs]) {
      if (!wanted.has(id)) {
        this.rigsGroup.remove(rt.rig.root);
        rt.rig.dispose();
        this.rigs.delete(id);
      }
    }

    for (const [id, w] of wanted) {
      this.birdsById.set(id, w.bird);
      let rt = this.rigs.get(id);
      const sig = this.visualSigFor(w.bird);
      if (!rt || rt.rig.morph !== w.bird.morph) {
        if (rt) {
          this.rigsGroup.remove(rt.rig.root);
          rt.rig.dispose();
        }
        const rig = makeRigForBird(w.bird);
        rig.root.userData.birdId = id;
        const held = buildLoosePropMesh('twig');
        held.scale.setScalar(0.75);
        held.position.set(0.02, 0.66, 0.5);
        held.rotation.set(0.25, 0, 1.15);
        held.visible = false;
        held.traverse((o) => {
          o.userData.noPick = true;
          o.raycast = () => {};
        });
        rig.root.add(held);
        this.rigsGroup.add(rig.root);
        rt = {
          rig, visualSig: sig, mode: w.mode, x: w.tx, y: w.ty, z: w.tz, tx: w.tx, ty: w.ty, tz: w.tz,
          yaw: w.targetYaw ?? 0, targetYaw: w.targetYaw, snap: true, fixedAnim: w.fixedAnim, scaleOverride: w.scaleOverride,
          wiggleUntil: 0, heldTwig: held, birdId: id,
          funUntil: 0, funAnim: null, quirkUntil: 0, quirkAnim: null,
          nextQuirkAt: this.time + 2 + quirkSeed(id), quirk: quirkForBird(id),
          lookX: 0, lookZ: 0, lookUntil: 0, stareUntil: 0, partyAt: 0, partyUntil: 0,
          socialKind: null, socialBubbleUntil: 0, toyKind: null, toyUntil: 0, toyFxAccum: 0, toySeed: quirkSeed(id) * 2.4,
          weatherKind: null, weatherUntil: 0, weatherBubbleUntil: 0, weatherNextAt: this.time + 3 + quirkSeed(id) * 4, weatherY: 0,
          squabPeekStart: 0, squabPeekUntil: 0, squabPeekNextAt: this.time + 2.5 + quirkSeed(id) * 4, firstHopUntil: 0, firstHopDone: false, firstHopFx: false,
        };
        this.rigs.set(id, rt);
      } else if (rt.visualSig !== sig) {
        rt.visualSig = sig;
        rt.rig.setBird(w.bird);
      }
      rt.mode = w.mode;
      rt.tx = w.tx; rt.ty = w.ty; rt.tz = w.tz;
      rt.targetYaw = w.targetYaw;
      rt.fixedAnim = w.fixedAnim;
      rt.scaleOverride = w.scaleOverride;
      if (rt.scaleOverride != null) rt.rig.root.scale.setScalar(rt.scaleOverride);
      else rt.rig.setLifeStage(w.bird.lifeStage);
      rt.rig.root.position.set(rt.x, rt.y, rt.z);
      rt.rig.root.rotation.y = rt.yaw;
      rt.rig.root.visible = true;
    }
  }

  /** Show (or clear) the close-up Care Bench bird in the weighing bowl. */
  setBenchBird(bird: Pigeon | null): void {
    if (!bird) {
      this.benchBirdId = null;
      this.benchRigSig = '';
      this.benchActAnim = null;
      this.benchActUntil = 0;
      this.benchWiggleUntil = 0;
      if (this.benchRig) {
        this.rigsGroup.remove(this.benchRig.root);
        this.benchRig.dispose();
        this.benchRig = null;
      }
      return;
    }
    this.benchBirdId = bird.id;
    this.benchActAnim = null;
    this.benchActUntil = 0;
    this.benchWiggleUntil = 0;
    const sig = this.visualSigFor(bird);
    if (!this.benchRig || this.benchRig.morph !== bird.morph) {
      if (this.benchRig) {
        this.rigsGroup.remove(this.benchRig.root);
        this.benchRig.dispose();
      }
      const rig = makeRigForBird(bird);
      rig.root.userData.birdId = bird.id;
      this.rigsGroup.add(rig.root);
      this.benchRig = rig;
      this.benchRigSig = sig;
    } else if (this.benchRigSig !== sig) {
      this.benchRigSig = sig;
      this.benchRig.setBird(bird);
    }
    this.benchRig.root.scale.setScalar(1.02);
    this.benchRig.root.position.set(BENCH_ANCHOR.x, BENCH_ANCHOR.y, BENCH_ANCHOR.z);
    this.benchRig.root.rotation.y = 0.12;
    this.benchRig.setAnimState('triage_hold');
    this.benchRig.setPaintFade(1); // v1.30: a freshly opened Care Bench shows full event paint
    // Remove any floor duplicate right away.
    const dupe = this.rigs.get(bird.id);
    if (dupe) {
      this.rigsGroup.remove(dupe.rig.root);
      dupe.rig.dispose();
      this.rigs.delete(bird.id);
    }
  }

  /** v1.30: fade the bench bird's event paint as the gentle wash cleans each patch (1 = full paint, 0 = washed off). */
  setBenchPaintFade(remaining: number): void {
    this.benchRig?.setPaintFade(remaining);
  }

  wiggleBench(): void {
    this.benchWiggleUntil = this.time + 0.75;
    if (this.benchRig) {
      const p = { x: BENCH_ANCHOR.x, y: BENCH_ANCHOR.y + 0.5, z: BENCH_ANCHOR.z };
      this.particles.burst('feathers', p.x, p.y, p.z, 4);
    }
  }

  /** v1.20 Care Bench acting: a quick, gentle flinch just before a treatment step starts. */
  benchFlinch(): void {
    this.startBenchAct('before_treat');
  }

  /** v1.20: after a treatment step the bird settles with a relaxed sigh (the Care Bench plays the soft chirp). */
  benchRelax(): void {
    this.startBenchAct('after_treat');
  }

  /** v1.20: proud pose for a finished splint or wrap and the step-5 outcome. */
  benchProud(): void {
    this.startBenchAct('outcome');
  }

  private startBenchAct(moment: 'before_treat' | 'after_treat' | 'outcome'): void {
    if (!this.benchRig) return;
    const act = benchActFor(moment);
    const anim: AnimHint = act.kind === 'flinch' ? 'bench_flinch' : act.kind === 'relaxed' ? 'bench_relaxed' : 'bench_proud';
    this.benchActAnim = anim;
    this.benchActUntil = this.time + act.sec;
    this.benchWiggleUntil = 0;
    const p = { x: BENCH_ANCHOR.x, y: BENCH_ANCHOR.y + 0.5, z: BENCH_ANCHOR.z };
    if (act.kind === 'flinch') this.particles.burst('feathers', p.x, p.y, p.z, 2);
    else if (act.kind === 'relaxed') this.particles.burst('hearts', p.x, p.y, p.z, 3);
    else {
      this.particles.burst('sparkle', p.x, p.y, p.z, 5);
      this.particles.burst('hearts', p.x, p.y, p.z, 3);
    }
  }

  setScaleDisplay(grams: number | null, sub = ''): void {
    this.scaleGrams = grams;
    this.scaleSub = sub;
    this.drawScale();
  }

  private drawScale(): void {
    const ctx = this.scaleCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.scaleCanvas.width;
    const h = this.scaleCanvas.height;
    ctx.fillStyle = '#263f3f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#7fe0cf';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#b9f7ea';
    ctx.font = 'bold 40px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.scaleGrams == null ? '-- g' : `${Math.round(this.scaleGrams)} g`, w / 2, h * 0.44);
    ctx.fillStyle = '#7fe0cf';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(this.scaleSub || (this.scaleGrams == null ? 'TAP TARE' : 'WEIGHED'), w / 2, h * 0.82);
    this.scaleTex.needsUpdate = true;
  }

  // ---- Release flight cutscene (v1.22) --------------------------------------------------

  /**
   * v1.22 release flight: a short take-off loop above the room with feather sparkles, out through the
   * window, then the bird crosses a sky view for a moment. Resolves when the flight ends or is skipped.
   */
  playRelease(bird: Pigeon, reducedMotion: boolean): Promise<void> {
    return new Promise((resolve) => {
      const rig = makeRigForBird(bird);
      rig.root.userData.noPick = true;
      rig.root.traverse((o) => { o.raycast = () => {}; });
      rig.setAnimState(reducedMotion ? 'idle' : 'release_takeoff');
      const from = new THREE.Vector3(
        Math.max(-3.6, Math.min(3.8, bird.pos[0])),
        Math.max(0.25, bird.pos[1] + 0.15),
        Math.max(-2.6, Math.min(4.0, bird.pos[2])),
      );
      const room = this.lastState?.rooms[this.lastRoomId];
      // The way out: a cut window in an indoor room, or the open sky in the Outdoor Aviary.
      const target = new THREE.Vector3(0.0, 2.3, -4.6);
      if (this.isAviary) {
        target.set(RELEASE_FLIGHT.aviarySkyX, RELEASE_FLIGHT.aviarySkyY - 0.62, RELEASE_FLIGHT.aviarySkyZ + 0.2);
      } else if (room && room.windows.length > 0) {
        const win = room.windows.find((w) => w.wall === 'back') ?? room.windows[0];
        if (win.wall === 'back') target.set(win.col - 4.5, win.row + 0.6, -4.55);
        else target.set(-4.55, win.row + 0.6, win.col - 4.5);
      }
      rig.root.position.copy(from);
      rig.root.rotation.y = Math.atan2(target.x - from.x, target.z - from.z);
      rig.root.scale.setScalar(0.82);
      this.releaseGroup.add(rig.root);
      this.particles.burst('feathers', from.x, from.y + 0.4, from.z, 9);
      this.particles.burst('sparkle', from.x, from.y + 0.5, from.z, 6);
      this.releaseAnims.push({
        rig, t: 0, reduced: reducedMotion, from, ang0: releaseStartAngle(from.x, from.z), target,
        timeline: releaseTimeline(reducedMotion), resolve, featherAccum: 0, sparkAccum: 0,
        yaw: rig.root.rotation.y, skyLane: 0, inSky: false,
      });
    });
  }

  /** v1.22: skip the release flight (a tap anywhere) and settle every flying bird at once. */
  skipRelease(): boolean {
    if (this.releaseAnims.length === 0 && !this.releaseSky) return false;
    for (const a of [...this.releaseAnims]) this.finishRelease(a);
    this.closeReleaseSky();
    return true;
  }

  private finishRelease(a: ReleaseAnim): void {
    const idx = this.releaseAnims.indexOf(a);
    if (idx >= 0) this.releaseAnims.splice(idx, 1);
    if (a.rig.root.parent) a.rig.root.parent.remove(a.rig.root);
    a.rig.dispose();
    a.resolve();
  }

  /** v1.22: where the sky view opens: over the window the bird left through, or high in the aviary sky. */
  private releaseSkyAnchor(): { x: number; y: number; z: number; rotY: number } {
    if (this.isAviary) {
      return { x: RELEASE_FLIGHT.aviarySkyX, y: RELEASE_FLIGHT.aviarySkyY, z: RELEASE_FLIGHT.aviarySkyZ, rotY: 0 };
    }
    const room = this.lastState?.rooms[this.lastRoomId];
    const win = room?.windows.find((w) => w.wall === 'back') ?? room?.windows[0];
    if (win && win.wall === 'left') {
      return { x: -4.86, y: Math.max(1.05, win.row + 0.5), z: Math.max(-3.2, Math.min(3.2, win.col - 4.5)), rotY: Math.PI / 2 };
    }
    if (win) {
      return { x: Math.max(-3.3, Math.min(3.3, win.col - 4.5)), y: Math.max(1.05, win.row + 0.5), z: -4.86, rotY: 0 };
    }
    return { x: 0, y: 2.1, z: -4.86, rotY: 0 };
  }

  /** v1.22: build the framed sky view: blue sky, warm sun, soft clouds and far hills. Nothing here is pickable. */
  private buildReleaseSky(fadeSec: number): ReleaseSky {
    const anchor = this.releaseSkyAnchor();
    const root = new THREE.Group();
    root.position.set(anchor.x, anchor.y, anchor.z);
    root.rotation.y = anchor.rotY;
    const W = 512;
    const H = 320;
    const tex = canvasTexture(W, H, (ctx) => {
      ctx.clearRect(0, 0, W, H);
      const inset = 10;
      const r = 56;
      ctx.save();
      roundedRectPath(ctx, inset, inset, W - inset * 2, H - inset * 2, r);
      ctx.clip();
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#57b8ef');
      sky.addColorStop(0.55, '#9fdcf8');
      sky.addColorStop(1, '#e9f8ff');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      // Warm sun with a soft glow.
      const glow = ctx.createRadialGradient(W * 0.78, H * 0.26, 6, W * 0.78, H * 0.26, 78);
      glow.addColorStop(0, 'rgba(255,246,196,0.95)');
      glow.addColorStop(0.35, 'rgba(255,236,160,0.55)');
      glow.addColorStop(1, 'rgba(255,236,160,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(W * 0.78 - 90, H * 0.26 - 90, 180, 180);
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(W * 0.78, H * 0.26, 30, 0, Math.PI * 2);
      ctx.fill();
      // Soft clouds.
      const cloud = (x: number, y: number, s: number) => {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.ellipse(x, y, 46 * s, 20 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(x - 34 * s, y + 6 * s, 28 * s, 15 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 36 * s, y + 7 * s, 30 * s, 14 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 4 * s, y - 14 * s, 26 * s, 18 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      cloud(W * 0.26, H * 0.34, 1);
      cloud(W * 0.58, H * 0.52, 0.7);
      cloud(W * 0.14, H * 0.64, 0.6);
      // Far hills along the bottom.
      ctx.fillStyle = '#9fd8b4';
      ctx.beginPath();
      ctx.ellipse(W * 0.24, H * 1.03, 210, 78, 0, 0, Math.PI * 2);
      ctx.ellipse(W * 0.78, H * 1.05, 230, 72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7cc3a6';
      ctx.beginPath();
      ctx.ellipse(W * 0.55, H * 1.08, 190, 58, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tiny far birds in the distance.
      ctx.strokeStyle = 'rgba(58,74,92,0.45)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      const far: Array<[number, number, number]> = [[W * 0.4, H * 0.24, 1], [W * 0.45, H * 0.2, 0.8], [W * 0.64, H * 0.32, 0.7]];
      for (const [bx, by, bs] of far) {
        ctx.beginPath();
        ctx.moveTo(bx - 12 * bs, by);
        ctx.quadraticCurveTo(bx - 5 * bs, by - 7 * bs, bx, by);
        ctx.quadraticCurveTo(bx + 5 * bs, by - 7 * bs, bx + 12 * bs, by);
        ctx.stroke();
      }
      ctx.restore();
      // Cel-style rounded frame: warm cream band with a dark ink outline.
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3a2e2a';
      ctx.lineWidth = 18;
      roundedRectPath(ctx, inset + 8, inset + 8, W - (inset + 8) * 2, H - (inset + 8) * 2, r - 4);
      ctx.stroke();
      ctx.strokeStyle = '#fff7ea';
      ctx.lineWidth = 10;
      roundedRectPath(ctx, inset + 8, inset + 8, W - (inset + 8) * 2, H - (inset + 8) * 2, r - 4);
      ctx.stroke();
    });
    const panelMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(RELEASE_FLIGHT.skyW, RELEASE_FLIGHT.skyH), panelMat);
    panel.renderOrder = 3;
    root.add(panel);
    root.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
    root.scale.setScalar(0.86);
    this.releaseGroup.add(root);
    this.particles.burst('sparkle', anchor.x, anchor.y + RELEASE_FLIGHT.skyH * 0.35, anchor.z + 0.1, 6);
    return { root, panel, panelMat, openedAt: this.time, closeAt: this.time + 1, fadeSec, laneCount: 0 };
  }

  /** v1.22: move a released bird into the shared sky view for its moment in the sky. */
  private enterReleaseSky(r: ReleaseAnim): void {
    if (r.inSky) return;
    const fade = r.reduced ? RELEASE_FLIGHT.reducedSkyFadeSec : RELEASE_FLIGHT.skyFadeSec;
    if (!this.releaseSky) this.releaseSky = this.buildReleaseSky(fade);
    const sky = this.releaseSky;
    r.inSky = true;
    r.skyLane = sky.laneCount % 3;
    sky.laneCount++;
    sky.fadeSec = Math.max(sky.fadeSec, fade);
    sky.closeAt = Math.max(sky.closeAt, this.time + (r.timeline.end - r.timeline.exitAt));
    this.releaseGroup.remove(r.rig.root);
    const p = releaseSkyPoint(0, r.skyLane);
    r.rig.root.position.set(p.x, p.y, 0.12 + r.skyLane * 0.012);
    r.rig.root.rotation.set(0, Math.PI / 2, 0);
    r.rig.root.scale.setScalar(p.scale);
    r.rig.setAnimState(r.reduced ? 'idle' : 'fly_loop');
    sky.root.add(r.rig.root);
  }

  private closeReleaseSky(): void {
    const s = this.releaseSky;
    if (!s) return;
    this.releaseSky = null;
    this.releaseGroup.remove(s.root);
    s.panelMat.map?.dispose();
    s.panelMat.dispose();
    s.panel.geometry.dispose();
    s.root.clear();
  }

  private updateRelease(dt: number): void {
    if (this.releaseAnims.length === 0 && !this.releaseSky) return;
    const wp = new THREE.Vector3();
    for (const r of [...this.releaseAnims]) {
      r.t += dt;
      const tl = r.timeline;
      const t = r.t;
      const rig = r.rig;
      let tilt = 0;
      if (t < tl.takeOffAt) {
        // Take-off: crouch, then push off and lift toward the loop.
        rig.setAnimState(r.reduced ? 'idle' : 'release_takeoff');
        const k = Math.min(1, t / Math.max(0.01, tl.takeOffAt));
        const e = k * k * (3 - 2 * k);
        const p0 = releaseLoopPoint(r.ang0, 0);
        rig.root.position.set(
          r.from.x + (p0.x - r.from.x) * e,
          r.from.y + Math.sin(k * Math.PI * 0.5) * 0.34 + (p0.y - r.from.y - 0.34) * e * e,
          r.from.z + (p0.z - r.from.z) * e,
        );
        r.yaw = Math.atan2(p0.x - r.from.x, p0.z - r.from.z);
        rig.root.rotation.set(0, r.yaw, 0);
        rig.root.scale.setScalar(0.82);
        tilt = -0.22 * e;
      } else if (t < tl.loopAt) {
        // One short happy loop above the room.
        const k = (t - tl.takeOffAt) / Math.max(0.01, tl.loopAt - tl.takeOffAt);
        const p = releaseLoopPoint(r.ang0, k);
        r.yaw = unwrapNear(p.yaw, r.yaw);
        rig.setAnimState('fly_loop');
        rig.root.position.set(p.x, p.y, p.z);
        rig.root.rotation.set(0, r.yaw, p.roll);
        rig.root.scale.setScalar(0.82);
        tilt = -0.3;
      } else if (t < tl.exitAt) {
        // Out through the window, or up into the open aviary sky.
        const k = Math.min(1, (t - tl.loopAt) / Math.max(0.01, tl.exitAt - tl.loopAt));
        const e = k * k * (3 - 2 * k);
        const p0 = releaseLoopPoint(r.ang0, 1);
        rig.root.position.set(p0.x, p0.y, p0.z).lerp(r.target, e);
        rig.root.position.y += Math.sin(e * Math.PI) * 0.3;
        r.yaw = unwrapNear(Math.atan2(r.target.x - p0.x, r.target.z - p0.z), r.yaw);
        rig.setAnimState(r.reduced ? 'idle' : 'fly_loop');
        rig.root.rotation.set(0, r.yaw, 0);
        rig.root.scale.setScalar(0.82 - e * 0.22);
        tilt = r.reduced ? -0.12 : -0.32;
      } else {
        // The sky moment: the bird crosses the sky view for a moment, then flies off.
        this.enterReleaseSky(r);
        const span = Math.max(0.01, tl.skyFlightEnd - tl.exitAt);
        const k = Math.min(1, (t - tl.exitAt) / span);
        const p = releaseSkyPoint(k, r.skyLane);
        rig.root.position.set(p.x, p.y, 0.12 + r.skyLane * 0.012);
        rig.root.rotation.set(0, Math.PI / 2, Math.sin(k * Math.PI) * 0.12);
        rig.root.scale.setScalar(p.scale);
        tilt = -0.08;
        rig.root.getWorldPosition(wp);
        if (t >= tl.skyFlightEnd) {
          this.particles.burst('sparkle', wp.x, wp.y + 0.15, wp.z, 8);
          this.particles.burst('feathers', wp.x, wp.y + 0.15, wp.z, 3);
          this.finishRelease(r);
          continue;
        }
      }
      rig.update(dt);
      // rig.update resets the visual pose every frame, so apply the flight tilt after it.
      rig.visual.rotation.x = tilt;
      if (t < tl.exitAt) rig.root.getWorldPosition(wp);
      r.featherAccum += dt;
      r.sparkAccum += dt;
      const featherEvery = r.reduced ? RELEASE_FLIGHT.featherEverySec * 2 : RELEASE_FLIGHT.featherEverySec;
      const sparkEvery = r.reduced ? RELEASE_FLIGHT.sparkleEverySec * 1.6 : RELEASE_FLIGHT.sparkleEverySec;
      if (r.featherAccum >= featherEvery) {
        r.featherAccum = 0;
        this.particles.burst('feathers', wp.x, wp.y + 0.3, wp.z, r.inSky || r.reduced ? 1 : 2);
      }
      if (r.sparkAccum >= sparkEvery) {
        r.sparkAccum = 0;
        this.particles.burst('sparkle', wp.x, wp.y + 0.32, wp.z, r.reduced ? 1 : 2);
      }
    }
    // The shared sky view pops in, sways gently while the birds cross, then fades out.
    const sky = this.releaseSky;
    if (sky) {
      const since = this.time - sky.openedAt;
      const left = sky.closeAt - this.time;
      const op = Math.min(1, since / 0.18) * Math.min(1, Math.max(0, left / Math.max(0.01, sky.fadeSec)));
      sky.panelMat.opacity = op;
      const popIn = Math.min(1, since / 0.24);
      const pop = 0.86 + 0.14 * popIn + Math.sin(Math.min(1, since / 0.4) * Math.PI) * 0.04;
      sky.root.scale.setScalar(pop);
      if (left <= 0) this.closeReleaseSky();
    }
  }

  // ---- Adoption goodbye cutscene (v1.21) ------------------------------------------------

  /**
   * v1.21 adoption goodbye: the adopted bird flies one happy lap around the room, lands on the new owner's
   * picture, and drops a heart on it. Resolves when the goodbye finishes or is skipped.
   */
  playAdoptGoodbye(bird: Pigeon, adopter: { name: string; emoji: string }, reducedMotion: boolean): Promise<void> {
    return new Promise((resolve) => {
      if (this.adoptAnim) this.finishAdoptGoodbye();
      const rig = makeRigForBird(bird);
      rig.root.userData.noPick = true;
      rig.root.traverse((o) => { o.raycast = () => {}; });
      // v1.38: a resident that cannot fly (blind or partially blind) walks to the picture instead of flying a lap.
      const grounded = !canBirdFly(bird);
      rig.setAnimState(grounded ? 'walk' : 'fly_loop');
      const from = new THREE.Vector3(
        Math.max(-4.2, Math.min(4.2, bird.pos[0])),
        grounded ? 0 : Math.max(0.25, bird.pos[1] + 0.15),
        Math.max(-4.2, Math.min(4.2, bird.pos[2])),
      );
      rig.root.position.copy(from);
      rig.root.scale.setScalar(0.82);
      this.adoptGroup.add(rig.root);
      if (grounded) this.particles.burst('sparkle', from.x, from.y + 0.25, from.z, 4);
      else this.particles.burst('feathers', from.x, from.y + 0.4, from.z, 5);

      // The new owner's picture: a small framed portrait that pops up near the front of the room.
      const picture = new THREE.Group();
      const fb = new MeshBuilder();
      fb.add(P.box(1.06, 1.16, 0.09), 0xd9a066, { pos: [0, 0.62, 0], outline: 0.05 });
      fb.add(P.box(0.9, 0.96, 0.04), 0xfff6e6, { pos: [0, 0.64, 0.05], noOutline: true });
      fb.add(P.box(0.7, 0.08, 0.26), 0xb8865a, { pos: [0, 0.04, 0], outline: 0.04 });
      picture.add(fb.build());
      const shortName = adopter.name.length > 9 ? `${adopter.name.slice(0, 8)}…` : adopter.name;
      const faceTex = canvasTexture(256, 256, (ctx) => {
        // Warm new-home scene: wall, floor, a sunny window and a little plant.
        ctx.fillStyle = '#ffe9c9'; ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#f6c48f'; ctx.fillRect(0, 186, 256, 70);
        ctx.fillStyle = '#bfe8f6'; ctx.fillRect(20, 20, 62, 54);
        ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(66, 34, 13, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#4a362c'; ctx.lineWidth = 5; ctx.strokeRect(20, 20, 62, 54);
        ctx.fillStyle = '#6fbf73'; ctx.beginPath(); ctx.ellipse(224, 164, 16, 26, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c98d5c'; ctx.fillRect(212, 186, 24, 22);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '92px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        ctx.fillText(adopter.emoji, 128, 104);
        ctx.fillStyle = '#4a362c';
        ctx.font = 'bold 30px "Nunito", "Trebuchet MS", sans-serif';
        ctx.fillText(shortName, 128, 186);
        ctx.fillStyle = '#d9675a';
        ctx.font = 'bold 20px "Nunito", "Trebuchet MS", sans-serif';
        ctx.fillText('my new home ♥', 128, 220);
      });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.86), new THREE.MeshBasicMaterial({ map: faceTex, transparent: true }));
      face.position.set(0, 0.65, 0.075);
      picture.add(face);
      picture.position.set(ADOPT_GOODBYE.pictureX, 0, ADOPT_GOODBYE.pictureZ);
      picture.scale.setScalar(0.2);
      picture.traverse((o) => { o.userData.noPick = true; o.raycast = () => {}; });
      this.adoptGroup.add(picture);
      this.particles.burst('sparkle', ADOPT_GOODBYE.pictureX, 1.0, ADOPT_GOODBYE.pictureZ + 0.2, 8);

      // The heart the bird drops onto the picture.
      const heartTex = canvasTexture(64, 64, (ctx) => {
        ctx.clearRect(0, 0, 64, 64);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '52px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        ctx.fillText('❤️', 32, 35);
      });
      const heart = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: heartTex, transparent: true, depthWrite: false }));
      heart.visible = false;
      heart.raycast = () => {};
      this.adoptGroup.add(heart);

      this.adoptAnim = {
        rig, t: 0, reduced: reducedMotion, grounded, from, ang0: adoptStartAngle(from.x, from.z),
        timeline: grounded ? adoptGroundedTimeline(reducedMotion) : adoptTimeline(reducedMotion), picture, heart, resolve, featherAccum: 0, heartDropped: false,
      };
    });
  }

  /** v1.21: skip the adoption goodbye cutscene (a tap anywhere) and jump straight to the thank-you card. */
  skipAdoptGoodbye(): boolean {
    if (!this.adoptAnim) return false;
    this.finishAdoptGoodbye();
    return true;
  }

  /** Free one picture or heart piece: dispose its canvas texture, then its meshes and materials. */
  private disposeAdoptPiece(root: THREE.Object3D): void {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (m && m.map) m.map.dispose();
    });
    disposeTree(root);
  }

  private finishAdoptGoodbye(): void {
    const a = this.adoptAnim;
    if (!a) return;
    this.adoptAnim = null;
    this.adoptGroup.remove(a.rig.root);
    a.rig.dispose();
    this.adoptGroup.remove(a.picture);
    this.disposeAdoptPiece(a.picture);
    this.adoptGroup.remove(a.heart);
    this.disposeAdoptPiece(a.heart);
    a.resolve();
  }

  private updateAdopt(dt: number): void {
    const a = this.adoptAnim;
    if (!a) return;
    const tl = a.timeline;
    a.t += dt;
    const t = a.t;
    const land = a.grounded
      ? new THREE.Vector3(ADOPT_WALK.spotX, 0, ADOPT_WALK.spotZ)
      : new THREE.Vector3(ADOPT_GOODBYE.pictureX, ADOPT_GOODBYE.frameTopY, ADOPT_GOODBYE.pictureZ);
    // The picture pops in with a little overshoot, then sways gently.
    const popIn = Math.min(1, t / 0.32);
    const pop = 0.2 + 0.8 * popIn + Math.sin(Math.min(1, t / 0.45) * Math.PI) * 0.08;
    a.picture.scale.setScalar(t < tl.landAt ? pop : Math.min(pop, 1));
    a.picture.rotation.y = Math.sin(t * 3.2) * 0.03 * (t < tl.landAt ? 1 : 0.3);

    if (t < tl.landAt && a.grounded) {
      // v1.38 grounded goodbye: a flightless resident walks to the picture with two small hops and never lifts off.
      a.rig.setAnimState('walk');
      a.rig.visual.rotation.x = 0;
      const k = Math.min(1, t / tl.landAt);
      const wp = adoptWalkPoint({ x: a.from.x, z: a.from.z }, k);
      a.rig.root.position.set(wp.x, a.reduced ? 0 : wp.y, wp.z);
      a.rig.root.rotation.y = wp.yaw;
      a.rig.root.scale.setScalar(0.82);
    } else if (t < tl.landAt) {
      // Flying: rise and join the lap, fly one lap around the room, then glide down to the picture.
      a.rig.setAnimState('fly_loop');
      a.rig.visual.rotation.x = -0.32;
      let pos: THREE.Vector3;
      let yaw: number;
      if (a.reduced) {
        const k = t / tl.landAt;
        const e = k * k * (3 - 2 * k);
        pos = a.from.clone().lerp(land, e);
        pos.y += Math.sin(e * Math.PI) * 0.3;
        yaw = 0;
      } else if (t < ADOPT_GOODBYE.riseSec) {
        const k = t / ADOPT_GOODBYE.riseSec;
        const e = k * k * (3 - 2 * k);
        const p0 = adoptLoopPoint(a.ang0, 0);
        pos = a.from.clone().lerp(new THREE.Vector3(p0.x, p0.y, p0.z), e);
        yaw = p0.yaw;
      } else if (t < ADOPT_GOODBYE.riseSec + ADOPT_GOODBYE.loopSec) {
        const k = (t - ADOPT_GOODBYE.riseSec) / ADOPT_GOODBYE.loopSec;
        const p = adoptLoopPoint(a.ang0, k);
        pos = new THREE.Vector3(p.x, p.y, p.z);
        yaw = p.yaw;
      } else {
        const k = Math.min(1, (t - (ADOPT_GOODBYE.riseSec + ADOPT_GOODBYE.loopSec)) / ADOPT_GOODBYE.glideSec);
        const e = k * k * (3 - 2 * k);
        const p0 = adoptLoopPoint(a.ang0, 1);
        const start = new THREE.Vector3(p0.x, p0.y, p0.z);
        pos = start.clone().lerp(land, e);
        pos.y += Math.sin(e * Math.PI) * 0.25;
        // Turn to face the room front (the camera) as the bird settles onto the frame.
        let diff = 0 - p0.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yaw = p0.yaw + diff * e;
      }
      a.rig.root.position.copy(pos);
      a.rig.root.rotation.y = yaw;
      a.rig.root.scale.setScalar(0.82);
      a.featherAccum += dt;
      if (a.featherAccum > 0.2) {
        a.featherAccum = 0;
        this.particles.burst('feathers', pos.x, pos.y + 0.3, pos.z, 1);
      }
    } else {
      // Perched on top of the picture: look down at it, then drop a heart onto the frame.
      a.rig.root.position.copy(land);
      let diff = 0 - a.rig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.rig.root.rotation.y += diff * Math.min(1, dt * 10);
      a.rig.root.scale.setScalar(0.82);
      a.rig.visual.rotation.x = 0.14;
      a.rig.setAnimState('quirk_tilt');
      if (t >= tl.heartAt) {
        const k = Math.min(1, (t - tl.heartAt) / Math.max(0.01, tl.heartHit - tl.heartAt));
        const hp = adoptHeartPoint(k);
        a.heart.visible = true;
        a.heart.position.set(hp.x, hp.y, hp.z);
        a.heart.rotation.z = Math.sin(k * Math.PI * 3) * 0.22;
        a.heart.scale.setScalar(0.5 + 0.5 * Math.min(1, k * 4));
        if (!a.heartDropped && t >= tl.heartHit) {
          a.heartDropped = true;
          this.particles.burst('hearts', ADOPT_GOODBYE.pictureX + 0.12, 0.9, ADOPT_GOODBYE.pictureZ + 0.25, 6);
          this.particles.burst('sparkle', ADOPT_GOODBYE.pictureX, 0.95, ADOPT_GOODBYE.pictureZ + 0.2, 6);
        }
      }
      if (t >= tl.end) {
        this.finishAdoptGoodbye();
        return;
      }
    }
    a.rig.update(dt);
  }

  // ---- Per-frame update ---------------------------------------------------------------

  private cutawayBack = 1;
  private cutawayLeft = 1;

  /** v1.3 auto-cutaway: fade whichever wall slab sits between the orbiting camera and the room. */
  updateCutaway(camera: THREE.Camera): void {
    if (this.isAviary) return; // the aviary walls are low screens: nothing to fade
    const p = camera.position;
    const targetBack = p.z < -4.72 ? 0.1 : 1;
    const targetLeft = p.x < -4.72 ? 0.1 : 1;
    this.cutawayBack += (targetBack - this.cutawayBack) * 0.2;
    this.cutawayLeft += (targetLeft - this.cutawayLeft) * 0.2;
    this.wallMatBack.opacity = this.cutawayBack;
    this.wallMatLeft.opacity = this.cutawayLeft;
    this.wallMatBack.depthWrite = this.cutawayBack > 0.95;
    this.wallMatLeft.depthWrite = this.cutawayLeft > 0.95;
  }

  update(dt: number, animProvider?: (birdId: string) => string | undefined): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.time += step;
    this.particles.update(step);
    this.updateWeatherFx(step);

    // v1.7 drag-to-move ghost: the carried piece lifts, bobs, and follows the finger; it wobbles over a bad spot.
    if (this.decorDragMesh && this.decorDragTarget) {
      const g = this.decorDragMesh;
      const t = this.decorDragTarget;
      const k = Math.min(1, step * 16);
      g.position.x += (t.x - g.position.x) * k;
      g.position.z += (t.z - g.position.z) * k;
      const lift = t.valid ? 0.34 + Math.sin(this.time * 7) * 0.035 : 0.08;
      g.position.y += (lift - g.position.y) * Math.min(1, step * 14);
      g.rotation.x = t.valid ? 0 : Math.sin(this.time * 32) * 0.035;
      g.rotation.z = t.valid ? 0 : Math.sin(this.time * 27) * 0.03;
      g.scale.setScalar(1.04);
    }

    // Pulsing rings
    for (const ring of this.flaggedRings) {
      const s = 1 + Math.sin(this.time * 4.6) * 0.055;
      ring.scale.setScalar(s);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.62 + Math.sin(this.time * 4.6) * 0.25;
    }
    for (const ring of this.eggRings) {
      const s = 1 + Math.sin(this.time * 5.2) * 0.07;
      ring.scale.setScalar(s);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(this.time * 5.2) * 0.28;
    }
    // v1.19 egg wobble near hatching: an egg in its last 90 active seconds rocks in short bursts with a soft tap.
    if (this.nestEggs.length > 0) {
      const nestRoom = this.lastState?.rooms[this.lastRoomId];
      for (const ne of this.nestEggs) {
        const nest = nestRoom?.nests.find((n) => n.id === ne.nestId);
        const near = !!nest && nest.eggState === 'incubating' && eggNearHatch(nest.eggTimerSec);
        const rock = near && nest ? eggWobbleRock(nest.eggTimerSec, ne.seed) : 0;
        ne.group.rotation.set(rock * STAGE_FUN.eggWobbleAmp * 0.45, 0, rock * STAGE_FUN.eggWobbleAmp);
        ne.group.position.y = ne.baseY + Math.abs(rock) * 0.018;
        if (near && nest && nestRoom && Math.abs(rock) > 0.8 && this.time - ne.lastTapAt > STAGE_FUN.eggTapGapSec) {
          ne.lastTapAt = this.time;
          const np = nestVisualPos(nestRoom, nest);
          this.particles.burst('sparkle', np.x, 0.62, np.z, 1);
          this.queueFunSound('egg_tap', STAGE_FUN.eggTapGapSec);
        }
      }
    }
    for (const ring of this.crateRings) {
      const s = 1 + Math.sin(this.time * 3.4) * 0.04;
      ring.scale.setScalar(s);
      ring.rotation.z += step * 0.35;
    }

    // Fresh-toy sparkles
    this.sparkleAccum += step;
    if (this.sparkleAccum > 0.5) {
      this.sparkleAccum = 0;
      const pool = [...this.freshFurniture, ...this.freshProps];
      if (pool.length > 0) {
        const spot = pool[Math.floor(Math.random() * pool.length)];
        this.particles.burst('sparkle', spot.x + (Math.random() - 0.5) * 0.7, 0.55 + Math.random() * 0.35, spot.z + (Math.random() - 0.5) * 0.7, 2);
      }
    }
    // Gentle bath bubbles (bowls + bath furniture)
    this.bathAccum += step;
    if (this.bathAccum > 1.15) {
      this.bathAccum = 0;
      for (const b of [...this.bathSpots, ...this.bathItemSpots]) {
        this.particles.burst('bubbles', b.x + (Math.random() - 0.5) * 0.9, 0.22, b.z + (Math.random() - 0.5) * 0.9, 1);
      }
    }
    // v1.6: Bath Time! splash bursts while a session runs.
    if (this.bathFxPool && this.time < this.bathFxUntil) {
      this.bathFxAccum += step;
      if (this.bathFxAccum > 0.2) {
        this.bathFxAccum = 0;
        const ang = Math.random() * Math.PI * 2;
        const r = 0.2 + Math.random() * 0.5;
        this.particles.burst('splash', this.bathFxPool.x + Math.cos(ang) * r, 0.3, this.bathFxPool.z + Math.sin(ang) * r, 3);
        if (Math.random() < 0.6) this.particles.burst('bubbles', this.bathFxPool.x + (Math.random() - 0.5) * 1.1, 0.26, this.bathFxPool.z + (Math.random() - 0.5) * 1.1, 2);
      }
    }

    // v1.14 window tap: sun patches and beams sway across the floor for a moment.
    if (this.sunFx.length) {
      if (this.sunDirty && this.time < this.sunUntil) {
        const k = Math.min(1, Math.max(0, (this.time - this.sunStart) / ROOM_FUN.sunShiftSec));
        const off = sunSway(k) * this.sunDir;
        for (const s of this.sunFx) {
          const back = s.wall === 'back';
          s.patch.position.x = s.patchBase.x + (back ? off : off * 0.55);
          s.patch.position.z = s.patchBase.z + (back ? off * 0.55 : off);
          s.beam.position.x = s.beamBase.x + (back ? off * 0.3 : off * 0.2);
          s.beam.position.z = s.beamBase.z + (back ? off * 0.2 : off * 0.3);
        }
      } else if (this.sunDirty) {
        for (const s of this.sunFx) {
          s.patch.position.copy(s.patchBase);
          s.beam.position.copy(s.beamBase);
        }
        this.sunDirty = false;
      }
    }
    // v1.14 radio dance party: the radio bounces to the beat and pops little notes.
    if (this.time < this.radioPartyUntil) {
      const beat = Math.abs(Math.sin(this.time * 7.5));
      this.radioGroup.rotation.z = Math.sin(this.time * 7.5) * 0.06;
      this.radioGroup.scale.setScalar(1 + beat * 0.05);
      this.radioGroup.position.y = beat * 0.03;
      this.radioFxAccum += step;
      if (this.radioFxAccum > 0.32) {
        this.radioFxAccum = 0;
        const kind = ['stars', 'hearts', 'sparkle'][Math.floor(Math.random() * 3)];
        this.particles.burst(kind, RADIO_ANCHOR.x + (Math.random() - 0.5) * 0.5, 0.66, RADIO_ANCHOR.z + 0.24, 2);
      }
    } else if (this.radioGroup.rotation.z !== 0 || this.radioGroup.position.y !== 0 || this.radioGroup.scale.x !== 1) {
      this.radioGroup.rotation.z = 0;
      this.radioGroup.position.y = 0;
      this.radioGroup.scale.setScalar(1);
    }

    this.updateRelease(step);
    this.updateAdopt(step);

    // v1.15: read each room bird's AI anim once so social partners can face each other.
    const hintById = new Map<string, string | undefined>();
    if (animProvider) for (const id of this.rigs.keys()) hintById.set(id, animProvider(id));

    // Rigs
    for (const rt of this.rigs.values()) {
      const dx = rt.tx - rt.x;
      const dy = rt.ty - rt.y;
      const dz = rt.tz - rt.z;
      const dist = Math.hypot(dx, dz);
      if (rt.snap || dist > 2.4) {
        rt.x = rt.tx; rt.y = rt.ty; rt.z = rt.tz;
        rt.snap = false;
        if (rt.mode === 'floor' && dist > 0.08) rt.yaw = Math.atan2(dx, dz);
        else if (rt.targetYaw != null) rt.yaw = rt.targetYaw;
      } else {
        const k = 1 - Math.exp(-8.5 * step);
        rt.x += dx * k;
        rt.y += dy * (1 - Math.exp(-10 * step));
        rt.z += dz * k;
      }
      // v1.14 radio party: a dancer starts its happy dance on the beat.
      if (rt.partyAt > 0 && this.time >= rt.partyAt) {
        rt.partyAt = 0;
        rt.quirkUntil = 0;
        rt.lookUntil = 0;
        rt.stareUntil = 0;
        rt.rig.setDanceStyle(this.birdsById.get(rt.birdId)?.attitude ?? 'chill');
        rt.funAnim = 'happy_dance';
        rt.funUntil = rt.partyUntil;
      }
      const rawMoving = Math.hypot(rt.tx - rt.x, rt.tz - rt.z) > 0.035;
      const hint = hintById.get(rt.birdId) ?? animProvider?.(rt.birdId);
      const bird = this.birdsById.get(rt.birdId);
      const canLook = rt.mode === 'floor' && this.time >= rt.wiggleUntil && this.time >= rt.funUntil;
      const looking = canLook && rt.lookUntil > this.time;
      const staring = canLook && rt.stareUntil > this.time;
      const moving = rawMoving && !staring;
      // v1.15 bird-to-bird moments: a social AI anim shows its emoji and turns the bird to its partner.
      const socialKind = socialKindForAnim(hint);
      if (socialKind) {
        if (rt.socialKind !== socialKind) this.beginSocialFx(rt, socialKind);
        rt.socialKind = socialKind;
        rt.socialBubbleUntil = this.time + TOY_FUN.bubbleSec;
      }
      const socialPartner = socialKind && rt.mode === 'floor' && !rawMoving ? this.nearestSocialPartner(rt, hintById) : null;
      // v1.15 toy reactions: a calm bird standing at a swing, pool, hideout or cut window acts out a small moment.
      const toyCalm = rt.mode === 'floor' && !rawMoving && !socialKind && !looking && !rt.weatherKind && this.time >= rt.wiggleUntil && this.time >= rt.funUntil
        && this.time >= rt.stareUntil && rt.partyAt === 0 && (hint == null || TOY_REACT_HINTS.has(hint));
      const toySpot = toyCalm ? toySpotAt(rt.x, rt.y, rt.z, this.toySpots) : null;
      const toy = toySpot?.kind ?? null;
      if (toy) {
        if (rt.toyKind !== toy) this.beginToyReaction(rt, toy);
        rt.toyKind = toy;
        rt.toyUntil = this.time + TOY_FUN.bubbleSec;
        rt.toyFxAccum += step;
        if (toy === 'pool' && rt.toyFxAccum >= TOY_FUN.poolFxSec) {
          rt.toyFxAccum = 0;
          this.particles.burst('splash', rt.x, rt.y + 0.25, rt.z, 2);
          this.particles.burst('bubbles', rt.x, 0.26, rt.z, 1);
          this.queueFunSound('splash', 1.1);
        } else if (toy === 'swing' && rt.toyFxAccum >= 1.15) {
          rt.toyFxAccum = 0;
          this.particles.burst('hearts', rt.x, rt.y + 0.55, rt.z, 1);
        }
      } else {
        rt.toyKind = null;
      }
      // v1.18 weather joy: in the aviary with weather on, calm birds bathe in rain, sun themselves or puff up in snow.
      const joyKind = this.currentWeatherJoy();
      if (rt.weatherKind) {
        const offFloor = rt.ty > 0.12 || Math.abs(rt.y - rt.weatherY) > 0.12;
        if (rt.weatherKind !== joyKind || rawMoving || socialKind || looking || staring || offFloor || this.time >= rt.weatherUntil) rt.weatherKind = null;
        else rt.weatherBubbleUntil = this.time + WEATHER_FUN.bubbleSec;
      }
      if (joyKind && !rt.weatherKind && toyCalm && !toy && canJoinWeatherJoy(rt.y, rt.ty, rt.mode) && this.time >= rt.weatherNextAt) {
        if (this.weatherBatherCount() < WEATHER_FUN.maxBathers && Math.random() < WEATHER_FUN.chance) {
          this.startWeatherJoy(rt, joyKind, hintById);
        }
        rt.weatherNextAt = this.time + WEATHER_FUN.gapMinSec + Math.random() * (WEATHER_FUN.gapMaxSec - WEATHER_FUN.gapMinSec);
      }
      if (looking && !rawMoving) {
        // v1.14 follow your finger: face the spot you tapped.
        const goalYaw = faceYaw(rt.x, rt.z, rt.lookX, rt.lookZ);
        let diff = goalYaw - rt.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rt.yaw += diff * Math.min(1, step * 10);
      } else if (socialPartner) {
        // v1.15: face the bird you share the moment with.
        const goalYaw = faceYaw(rt.x, rt.z, socialPartner.x, socialPartner.z);
        let diff = goalYaw - rt.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rt.yaw += diff * Math.min(1, step * 8);
      } else if (toySpot && toySpot.yaw != null && rt.mode === 'floor' && !rawMoving) {
        // v1.15: hideout and window peeks look out the right way.
        let diff = toySpot.yaw - rt.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rt.yaw += diff * Math.min(1, step * 7);
      } else if (rt.weatherKind === 'rain' && rt.mode === 'floor' && !rawMoving) {
        // v1.18: rain bathers line up facing the same way, wings spread to the sky.
        let diff = 0 - rt.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rt.yaw += diff * Math.min(1, step * 6);
      } else if (rt.mode === 'floor' && moving) {
        const goalYaw = Math.atan2(rt.tx - rt.x, rt.tz - rt.z);
        let diff = goalYaw - rt.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rt.yaw += diff * Math.min(1, step * 9);
      } else if (rt.mode !== 'floor' && rt.targetYaw != null) {
        let diff = rt.targetYaw - rt.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rt.yaw += diff * Math.min(1, step * 7);
      }
      // v1.15: a bird on a swing rocks gently side to side (reduced motion keeps it still).
      let rootX = rt.x;
      let rootZ = rt.z;
      let rootTilt = 0;
      if (toy === 'swing' && !this.fxReduced) {
        const rock = swingRock(this.time + rt.toySeed);
        rootX += Math.cos(rt.yaw) * rock * TOY_FUN.swingAmp;
        rootZ -= Math.sin(rt.yaw) * rock * TOY_FUN.swingAmp;
        rootTilt = -rock * 0.16;
      }
      rt.rig.root.position.set(rootX, rt.y, rootZ);
      rt.rig.root.rotation.y = rt.yaw;
      rt.rig.root.rotation.z = rootTilt;
      const calmIdle = (hint == null || hint === 'idle') && !rt.fixedAnim && !moving && !looking && !staring && !toy && !rt.weatherKind && rt.mode === 'floor';
      // v1.9 idle antics: an idle room bird shows its quirk now and then.
      if (calmIdle && bird && bird.lifeStage !== 'squab' && bird.lifeStage !== 'egg' && this.time >= rt.nextQuirkAt && this.time >= rt.funUntil && this.time >= rt.wiggleUntil) {
        rt.quirkAnim = QUIRK_ANIM[rt.quirk];
        rt.quirkUntil = this.time + (rt.quirk === 'nap' ? BALANCE.IDLE.napSec : BALANCE.IDLE.quirkSec);
        rt.nextQuirkAt = this.time + BALANCE.IDLE.everyMinSec + Math.random() * (BALANCE.IDLE.everyMaxSec - BALANCE.IDLE.everyMinSec);
      }
      let anim: AnimHint;
      if (this.time < rt.wiggleUntil) anim = 'bow_spin';
      else if (this.time < rt.funUntil && rt.funAnim) anim = rt.funAnim;
      else if (staring) anim = 'quirk_tilt';
      else if (rt.weatherKind === 'rain') anim = 'rain_bathe';
      else if (rt.weatherKind === 'sun') anim = 'sunbathe';
      else if (rt.weatherKind === 'snow') anim = 'snow_puff';
      else if (toy === 'hideout') anim = 'hideout_peek';
      else if (toy === 'window') anim = 'window_peek';
      else if (toy === 'pool') anim = 'wing_bath_flop';
      else if (calmIdle && this.time < rt.quirkUntil && rt.quirkAnim) anim = rt.quirkAnim;
      else if (hint) anim = hint as AnimHint;
      else if (rt.fixedAnim) anim = rt.fixedAnim;
      else if (moving) anim = bird && (bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' || bird.hasPermanentDisability) ? 'hop_limp' : 'walk';
      else anim = 'idle';
      // v1.19 young-bird cuteness in the nest: a squab peeks out now and then; a new fledgling wobbles through its first hops.
      if (rt.mode === 'nest' && bird) {
        if (bird.lifeStage === 'squab') {
          if (this.time >= rt.squabPeekNextAt) {
            rt.squabPeekStart = this.time;
            rt.squabPeekUntil = this.time + STAGE_FUN.squabPeekSec;
            rt.squabPeekNextAt = rt.squabPeekUntil + squabPeekWait();
          }
          if (this.time < rt.squabPeekUntil) {
            anim = 'squab_peek';
            if (this.time < rt.squabPeekStart + 0.12) this.particles.burst('feathers', rt.x, rt.y + 0.3, rt.z, 1);
          }
        } else if (needsFirstHop(bird.lifeStage, rt.mode, rt.firstHopDone)) {
          rt.firstHopDone = true;
          rt.firstHopUntil = this.time + STAGE_FUN.firstHopSec;
          rt.firstHopFx = false;
        }
        if (rt.firstHopUntil > 0) {
          if (this.time < rt.firstHopUntil) {
            anim = 'first_hop';
            if (!rt.firstHopFx) {
              rt.firstHopFx = true;
              this.particles.burst('feathers', rt.x, rt.y + 0.3, rt.z, 2);
              this.queueFunSound('chirp', STAGE_FUN.sfxGapSec);
            }
          } else {
            rt.firstHopUntil = 0;
          }
        }
      }
      rt.rig.setAnimState(anim as any);
      rt.rig.update(step);
      if (rt.heldTwig) rt.heldTwig.visible = anim === 'carry_twig';
    }

    // Bench bird
    if (this.benchRig) {
      const anim: AnimHint = this.time < this.benchActUntil && this.benchActAnim
        ? this.benchActAnim
        : this.time < this.benchWiggleUntil ? 'bow_spin' : 'triage_hold';
      this.benchRig.setAnimState(anim as any);
      this.benchRig.update(step);
    }
  }

  wiggleBird(birdId: string): void {
    const rt = this.rigs.get(birdId);
    if (rt) {
      rt.wiggleUntil = this.time + 0.7;
      this.particles.burst('feathers', rt.x, rt.y + 0.5, rt.z, 3);
    }
    if (birdId === this.benchBirdId) this.wiggleBench();
  }

  /** v1.9: short one-shot fun animation on a room bird (happy dance per attitude, or the name-call hop). */
  funBird(birdId: string, kind: 'dance' | 'rename', style?: string): void {
    const rt = this.rigs.get(birdId);
    if (!rt) return;
    if (kind === 'dance') {
      rt.rig.setDanceStyle(style ?? 'chill');
      rt.funAnim = 'happy_dance';
      rt.funUntil = this.time + 1.5;
    } else {
      // Name-call: turn to face the player (the room front is +Z), then hop.
      if (rt.mode === 'floor') { rt.yaw = 0; rt.targetYaw = 0; }
      rt.funAnim = 'rename_hop';
      rt.funUntil = this.time + 1.1;
    }
    rt.quirkUntil = 0;
    rt.nextQuirkAt = Math.max(rt.nextQuirkAt, this.time + 3);
  }

  /** v1.15: sounds raised by bird-to-bird moments and toy reactions, for the main loop to play. */
  takeFunSounds(): string[] {
    if (!this.funSounds.length) return [];
    const out = this.funSounds;
    this.funSounds = [];
    return out;
  }

  /** v1.18: birds that started a weather mood and should stand still for that time (the main loop holds them in the AI). */
  takeFunHolds(): Array<{ id: string; sec: number }> {
    if (!this.funHolds.length) return [];
    const out = this.funHolds;
    this.funHolds = [];
    return out;
  }

  /** v1.18: the weather mood for the current aviary weather, or null when weather is off or not in the aviary. */
  private currentWeatherJoy(): WeatherJoyKind | null {
    if (!this.isAviary || !this.weatherPreset) return null;
    return weatherJoyForPreset(this.weatherPreset);
  }

  private weatherBatherCount(): number {
    let n = 0;
    for (const rt of this.rigs.values()) if (rt.weatherKind) n++;
    return n;
  }

  /** v1.18: start a weather mood on a calm floor bird. In rain, calm neighbours join the line-up. */
  private startWeatherJoy(rt: RigRuntime, kind: WeatherJoyKind, hintById: Map<string, string | undefined>): void {
    const now = this.time;
    const slots = Math.max(1, WEATHER_FUN.maxBathers - this.weatherBatherCount());
    const targets: RigRuntime[] = [rt];
    if (kind === 'rain' && slots > 1) {
      const others: Array<{ id: string; x: number; z: number; calm: boolean; rt: RigRuntime }> = [];
      for (const o of this.rigs.values()) {
        if (o === rt || o.mode !== 'floor' || o.weatherKind) continue;
        const h = hintById.get(o.birdId);
        const calm = !o.fixedAnim && o.socialKind == null && now >= o.stareUntil && now >= o.lookUntil && now >= o.funUntil && now >= o.wiggleUntil
          && Math.hypot(o.tx - o.x, o.tz - o.z) <= 0.06 && canJoinWeatherJoy(o.y, o.ty, o.mode) && (h == null || TOY_REACT_HINTS.has(h));
        others.push({ id: o.birdId, x: o.x, z: o.z, calm, rt: o });
      }
      const ids = rainLineUp({ id: rt.birdId, x: rt.x, z: rt.z }, others, slots);
      for (const o of others) if (ids.includes(o.id)) targets.push(o.rt);
    }
    for (const target of targets) {
      const sec = weatherJoySec(kind, Math.random);
      target.weatherKind = kind;
      target.weatherUntil = now + sec;
      target.weatherY = target.y;
      target.weatherBubbleUntil = now + WEATHER_FUN.bubbleSec;
      target.quirkUntil = 0;
      target.toyKind = null;
      this.funHolds.push({ id: target.birdId, sec: sec + 0.25 });
    }
    if (kind !== 'rain') this.particles.burst('sparkle', rt.x, rt.y + 0.55, rt.z, 2);
    this.queueFunSound(kind === 'rain' ? 'coo' : 'chirp', WEATHER_FUN.sfxGapSec);
  }

  private queueFunSound(name: string, gapSec: number): void {
    if (this.time < this.funSfxGapUntil) return;
    this.funSfxGapUntil = this.time + gapSec;
    if (this.funSounds.length < 4) this.funSounds.push(name);
  }

  /** v1.15: opening pop when a bird starts a bird-to-bird moment. */
  private beginSocialFx(rt: RigRuntime, kind: SocialMomentKind): void {
    const y = rt.y + 0.45;
    if (kind === 'preen') this.particles.burst('hearts', rt.x, y, rt.z, 3);
    else if (kind === 'share') this.particles.burst('seeds', rt.x, y - 0.15, rt.z, 2);
    else this.particles.burst('feathers', rt.x, y, rt.z, 2);
    this.queueFunSound(kind === 'preen' ? 'coo' : 'chirp', TOY_FUN.sfxGapSec);
  }

  /** v1.15: opening pop when a calm bird starts reacting to a toy. */
  private beginToyReaction(rt: RigRuntime, kind: ToyKind): void {
    rt.toyFxAccum = 0;
    if (kind === 'swing') this.particles.burst('sparkle', rt.x, rt.y + 0.5, rt.z, 2);
    else if (kind === 'hideout') this.particles.burst('sparkle', rt.x, rt.y + 0.4, rt.z, 2);
    else if (kind === 'pool') {
      this.particles.burst('splash', rt.x, rt.y + 0.25, rt.z, 3);
      this.particles.burst('bubbles', rt.x, 0.25, rt.z, 2);
      this.queueFunSound('splash', 1.1);
    }
  }

  /** v1.15: nearest other floor bird that is in a bird-to-bird moment, so partners can face each other. */
  private nearestSocialPartner(rt: RigRuntime, hintById: Map<string, string | undefined>): RigRuntime | null {
    let best: RigRuntime | null = null;
    let bestD = 1.9;
    for (const other of this.rigs.values()) {
      if (other === rt || other.mode !== 'floor') continue;
      if (!socialKindForAnim(hintById.get(other.birdId))) continue;
      const d = Math.hypot(other.x - rt.x, other.z - rt.z);
      if (d <= bestD) { bestD = d; best = other; }
    }
    return best;
  }

  /** v1.9: little bubble shown with an idle antic (a nap shows a tiny Z bubble). */
  getAnticBubble(birdId: string): string | null {
    const rt = this.rigs.get(birdId);
    if (!rt) return null;
    // v1.14: a dancing bird hums a tune; a staring bird keeps its eye on your finger.
    if (rt.funAnim === 'happy_dance' && this.time < rt.funUntil) return '🎵';
    if (rt.stareUntil > this.time) return '👀';
    // v1.15: bird-to-bird moments and toy reactions each show their own emoji.
    if (rt.socialKind && this.time < rt.socialBubbleUntil) return SOCIAL_EMOJI[rt.socialKind];
    if (rt.toyKind && this.time < rt.toyUntil) return TOY_EMOJI[rt.toyKind];
    // v1.18: weather joy shows its own emoji (rain, sun, snow).
    if (rt.weatherKind && this.time < rt.weatherBubbleUntil) return WEATHER_JOY_EMOJI[rt.weatherKind];
    // v1.19: a peeking squab shows 🐣, a fledgling's first wobbly hops show 🐦, and a parent watching a near-hatch egg shows 🥚.
    if (rt.mode === 'nest' && this.time < rt.squabPeekUntil && this.time >= rt.squabPeekStart + 0.45) return STAGE_JOY_EMOJI.squabPeek;
    if (rt.mode === 'nest' && this.time > 0 && this.time < rt.firstHopUntil) return STAGE_JOY_EMOJI.firstHop;
    if (rt.mode === 'floor' && this.lastState) {
      const room = this.lastState.rooms[this.lastRoomId];
      const watchingEgg = room?.nests.some((n) => n.eggState === 'incubating' && n.parentAId === rt.birdId && eggNearHatch(n.eggTimerSec));
      if (watchingEgg) return STAGE_JOY_EMOJI.eggWatch;
    }
    if (rt.quirk === 'nap' && this.time < rt.quirkUntil && this.time >= rt.funUntil) return '💤';
    return null;
  }

  /**
   * v1.14 "Birds follow your finger": room birds turn to face the spot you tapped.
   * Birds near the spot stop and stare for a moment. Returns the ids of the staring birds.
   */
  focusBirdsAt(x: number, z: number): string[] {
    const now = this.time;
    const nearIds: string[] = [];
    for (const rt of this.rigs.values()) {
      if (rt.mode !== 'floor') continue;
      const near = isNearTap(rt.x, rt.z, x, z, ROOM_FUN.followRadius);
      rt.lookX = x;
      rt.lookZ = z;
      rt.lookUntil = now + (near ? ROOM_FUN.followStareSec : ROOM_FUN.followLookSec);
      rt.stareUntil = near ? now + ROOM_FUN.followStareSec : 0;
      rt.quirkUntil = 0;
      if (near) nearIds.push(rt.birdId);
    }
    this.particles.burst('sparkle', x, 0.1, z, 3);
    return nearIds;
  }

  /**
   * v1.14 room taps: tap the radio for a short bird dance party. Returns the dancer ids.
   * An empty list means the radio is already playing or no floor bird can dance.
   */
  startRadioParty(): string[] {
    const now = this.time;
    if (now < this.radioPartyUntil) return [];
    const dancers: RigRuntime[] = [];
    for (const rt of this.rigs.values()) {
      if (rt.mode !== 'floor') continue;
      const bird = this.birdsById.get(rt.birdId);
      if (!bird || bird.lifeStage === 'squab' || bird.lifeStage === 'egg') continue;
      dancers.push(rt);
    }
    const count = partyDancerCount(dancers.length);
    if (count <= 0) return [];
    // Shuffle so different birds join in each time when the room is full.
    for (let i = dancers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [dancers[i], dancers[j]] = [dancers[j], dancers[i]];
    }
    this.radioPartyUntil = now + ROOM_FUN.partySec;
    this.radioFxAccum = 0;
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const rt = dancers[i];
      rt.partyAt = now + 0.05 + i * ROOM_FUN.partyStaggerSec;
      rt.partyUntil = this.radioPartyUntil;
      rt.lookUntil = 0;
      rt.stareUntil = 0;
      rt.quirkUntil = 0;
      ids.push(rt.birdId);
    }
    return ids;
  }

  /** v1.14 room taps: tap a cut window in Play to sway the sun patches and beams for a moment. */
  nudgeSunPatches(wall: WallSide, col: number, row: number): boolean {
    if (!this.sunFx.length) return false;
    const win = this.sunFx.find((s) => s.wall === wall && s.col === col && s.row === row) ?? this.sunFx[0];
    this.particles.burst('sparkle', win.panePos.x, win.panePos.y, win.panePos.z, 10);
    this.particles.burst('sparkle', win.patchBase.x, 0.25, win.patchBase.z, 6);
    // Reduced motion: the sparkles still flash, but the light stays still.
    if (this.fxReduced) return true;
    this.sunDir = this.sunDir === 1 ? -1 : 1;
    this.sunStart = this.time;
    this.sunUntil = this.time + ROOM_FUN.sunShiftSec;
    this.sunDirty = true;
    return true;
  }

  /** v1.14 room taps: a playful splash at the pool, the bath bowl or a fresh water bowl. */
  splashPool(x: number, z: number, strength = 1): void {
    const s = Math.max(0.4, Math.min(1.4, strength));
    this.particles.burst('splash', x, 0.34, z, Math.max(3, Math.round(10 * s)));
    this.particles.burst('bubbles', x, 0.3, z, Math.max(2, Math.round(5 * s)));
  }

  /** v1.9: true while a room bird rests in its plain idle pose (used for the happy 🎵 bubble). */
  isBirdIdle(birdId: string): boolean {
    const rt = this.rigs.get(birdId);
    if (!rt) return false;
    if (this.time < rt.wiggleUntil || this.time < rt.funUntil) return false;
    const st = rt.rig.animState;
    return st === 'idle' || st === 'peck' || st === 'quirk_tilt';
  }

  burst(kind: string, x: number, y: number, z: number, count = 10, color?: number): void {
    this.particles.burst(kind, x, y, z, count, color);
  }

  getBirdWorldPos(birdId: string): { x: number; y: number; z: number } | null {
    if (birdId === this.benchBirdId) return { x: BENCH_ANCHOR.x, y: BENCH_ANCHOR.y + 0.55, z: BENCH_ANCHOR.z };
    const rt = this.rigs.get(birdId);
    if (rt) return { x: rt.x, y: rt.y + 0.5, z: rt.z };
    return null;
  }

  /** v1.6: Bath Time! Start the pool splash effects (burst + continuous droplets) for a session. */
  startBathTimeFx(x: number, z: number, ms: number): void {
    this.bathFxPool = { x, z };
    this.bathFxUntil = this.time + ms / 1000;
    this.bathFxAccum = 0;
    this.particles.burst('splash', x, 0.35, z, 12);
    this.particles.burst('bubbles', x, 0.3, z, 6);
  }

  getLabels(state: SaveState, roomId: RoomZoneId, showHotspots = true): RoomLabel[] {
    const labels: RoomLabel[] = [];
    const room = state.rooms[roomId];
    if (!room) return labels;
    if (showHotspots) {
      const aviary = roomId === 'aviary_1';
      labels.push({ id: 'hs_bench', text: aviary ? 'Care Table' : 'Care Bench', sub: aviary ? 'Check-ups & first aid' : 'Triage & check-ins', world: { x: -3.65, y: 1.92, z: -4.0 }, tone: 'info', kind: 'hotspot' });
      labels.push({ id: 'hs_door', text: aviary ? 'Aviary Gate' : 'Front Door', sub: 'Food loadout & scouting', world: { x: 4.0, y: 2.72, z: -4.6 }, tone: 'info', kind: 'hotspot' });
      // v1.6: Bath Time Pool label: tap to call every rescue in the room for a group splash.
      const poolItem = room.furniture.find((f) => f.itemId === BATH_TIME_POOL_ID);
      if (poolItem) {
        const [px, pz] = itemWorldCenter(poolItem);
        const nowMsB = Date.now();
        const splashing = (room.bathTimeUntil ?? 0) > nowMsB;
        const restLeft = Math.max(0, (room.bathTimeReadyAt ?? 0) - nowMsB);
        labels.push({
          id: 'bath_time_pool',
          text: '💦 Bath Time!',
          sub: splashing ? 'Splashing now!' : restLeft > 0 ? `Pool resting · ready in ${formatClock(restLeft)}` : 'Tap to call everyone in',
          world: { x: px, y: 1.08, z: pz },
          tone: splashing || restLeft > 0 ? 'info' : 'good',
          kind: 'bath',
        });
      }
      // v1.10: hidden golden feather — one sparkle per local day in a random unlocked room.
      const todayKey = dayKey(Date.now());
      if (state.goldenFeatherDay === todayKey && state.goldenFeatherTakenDay !== todayKey && state.goldenFeatherRoomId === roomId && state.goldenFeatherTile) {
        const [ftx, fty] = state.goldenFeatherTile;
        labels.push({
          id: 'golden_feather', text: '✨ Golden feather!', sub: 'Tap to catch it',
          world: { x: cellCenter(ftx), y: 0.62, z: cellCenter(fty) }, tone: 'warn', kind: 'feather',
        });
      }
    }
    // Flagged bowls
    for (const bowl of room.bowls) {
      if (!bowl.flagged) continue;
      const [wx, wz] = bowlWorldCenter(bowl);
      const stepLabel = SANITIZE_STEP_LABELS[Math.min(3, bowl.sanitizeStep)];
      labels.push({
        id: `bowl_${bowl.id}`, text: 'Shared Bowl Risk!', sub: `Tap bowl: ${stepLabel}`,
        world: { x: wx, y: bowl.isBath ? 0.75 : 0.6, z: wz }, tone: 'warn', kind: 'alert',
      });
    }
    // Low / empty bowls: gentle refill nudge (tap toggles a clean bowl between full and empty).
    for (const bowl of room.bowls) {
      if (bowl.flagged || bowl.fill >= 0.15) continue;
      const [wx, wz] = bowlWorldCenter(bowl);
      const title = bowl.kind === 'seed' ? 'Seed bowl empty' : bowl.isBath ? 'Bath water low' : 'Water bowl low';
      labels.push({
        id: `bowl_${bowl.id}`, text: title, sub: 'Tap to refill fresh',
        world: { x: wx, y: bowl.isBath ? 0.8 : 0.62, z: wz }, tone: 'warn', kind: 'alert',
      });
    }
    // Mouse-egg alerts, crates, check-ins
    for (const nest of room.nests) {
      if (nest.eggState === 'incubating') {
        const pos = nestVisualPos(room, nest);
        labels.push({
          id: `nest_${nest.id}`, text: 'Egg! Swap for Fegg', sub: `Hatch in ${formatClock(nest.eggTimerSec * 1000)} active`,
          world: { x: pos.x, y: 0.78, z: pos.z }, tone: 'warn', kind: 'egg',
        });
      }
    }
    for (const crate of state.pendingCrates.filter((c) => c.roomId === roomId)) {
      const idx = state.pendingCrates.filter((c) => c.roomId === roomId).indexOf(crate);
      const offs: Array<[number, number]> = [[0, 0], [-1.0, 0.18], [0.85, 0.3], [-1.75, 0.45], [0.5, 0.9]];
      const [ox, oz] = offs[idx % offs.length];
      labels.push({
        id: `crate_${crate.id}`, text: 'Open Mystery Crate', sub: 'A fancy rescue is waiting!',
        world: { x: CRATE_LANDING.x + ox, y: 1.25, z: CRATE_LANDING.z + oz }, tone: 'good', kind: 'crate',
      });
    }
    const nowMs = Date.now();
    for (const bird of state.birds) {
      if (bird.id === this.benchBirdId || bird.lifeStage === 'egg') continue;
      const inRoom = bird.roomId === roomId || (isQuarantined(bird) && (bird.qRoomId ?? bird.homeRoomId) === roomId);
      if (!inRoom) continue;
      const p = this.getBirdWorldPos(bird.id) ?? { x: bird.pos[0], y: 0.9, z: bird.pos[2] };
      if (bird.inRoomInfection && !isQuarantined(bird) && bird.roomId === roomId) {
        // Fast in-room outbreak re-triage: one tap isolates the bird and starts its water course.
        labels.push({
          id: `iso_${bird.id}`, text: `Isolate ${bird.name}`, sub: 'Tap: cozy tote + water course',
          world: { x: p.x, y: p.y + 0.62, z: p.z }, tone: 'warn', kind: 'isolate',
        });
      }
      if (needsFinalCheck(bird, nowMs)) {
        const unwrap = Boolean(bird.wrapStyleId);
        labels.push({
          id: `check_${bird.id}`, text: `${unwrap ? 'Unwrap day' : 'Check-up ready'}: ${bird.name}`,
          sub: `${AILMENTS[bird.ailment].name} · Tap to finish`, world: { x: p.x, y: p.y + 0.6, z: p.z }, tone: 'good', kind: 'checkin',
        });
      } else if (isQuarantined(bird) && bird.healCompleteAtMs != null) {
        const left = Math.max(0, bird.healCompleteAtMs - nowMs);
        labels.push({
          id: `recover_${bird.id}`, text: `${bird.name} recovering`,
          sub: `Check-up in ${formatClock(left)}`, world: { x: p.x, y: p.y + 0.5, z: p.z }, tone: 'info', kind: 'recover',
        });
      }
    }
    return labels;
  }

  dispose(): void {
    if (this.benchRig) { this.benchRig.dispose(); this.benchRig = null; }
    for (const a of this.releaseAnims) a.rig.dispose();
    this.releaseAnims = [];
    if (this.releaseSky) this.closeReleaseSky();
    if (this.adoptAnim) {
      const a = this.adoptAnim;
      this.adoptAnim = null;
      a.rig.dispose();
      this.disposeAdoptPiece(a.picture);
      this.disposeAdoptPiece(a.heart);
    }
    for (const rt of this.rigs.values()) rt.rig.dispose();
    this.rigs.clear();
    for (const grp of [
      this.windowsGroup, this.windowsSillGroup, this.windowsFxGroup, this.trophiesGroup, this.totesGroup, this.furnitureGroup,
      this.bowlsGroup, this.messGroup, this.propsGroup, this.nestsGroup, this.cratesGroup, this.decorPreviewGroup,
      this.rigsGroup, this.releaseGroup, this.adoptGroup, this.baseGroup,
    ]) {
      this.clearGroup(grp);
    }
    // Pick groups contain hotspotMat meshes; dispose geometry only.
    for (const grp of [this.bowlsPickGroup, this.messPickGroup, this.propsPickGroup, this.nestsPickGroup, this.cratesPickGroup, this.hotspotGroup]) {
      grp.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
      grp.clear();
    }
    this.floorMesh.geometry.dispose();
    this.floorMat.dispose();
    this.backWallMesh.geometry.dispose();
    this.leftWallMesh.geometry.dispose();
    this.wallMatBack.dispose();
    this.wallMatLeft.dispose();
    for (const t of this.floorTexCache.values()) t.dispose();
    for (const t of this.wallTexCache.values()) t.dispose();
    this.floorTexCache.clear();
    this.wallTexCache.clear();
    this.hotspotMat.dispose();
    this.pickMat.dispose();
    this.beamMat.dispose();
    this.patchMat.dispose();
    this.scaleTex.dispose();
    this.floorGrid.geometry.dispose();
    (this.floorGrid.material as THREE.Material).dispose();
    for (const o of [...this.wallGridGroup.children]) {
      const m = o as THREE.Mesh;
      m.geometry.dispose();
    }
    this.wallGridGroup.clear();
    this.particles.dispose();
    this.scene.clear();
  }
}
