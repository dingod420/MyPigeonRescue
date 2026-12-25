import type { RoomState, WallSide } from '../state/types';

/**
 * v1.14 room fun: tunables and pure helpers for follow-the-finger looks, room taps
 * (pool splash, window sun-patch sway, radio dance party). Kept free of Three.js so tests stay fast.
 */
export const ROOM_FUN = {
  /** A bird within this many floor units of a tap stops and stares. */
  followRadius: 1.8,
  /** Other room birds turn to look at the tap for this long. */
  followLookSec: 1.5,
  /** Birds near the tap stop and stare for this long (also the director hold time). */
  followStareSec: 2.1,
  /** Window tap: how long the sun patches sway. */
  sunShiftSec: 2.6,
  /** Window tap: peak sway distance in floor units. */
  sunShiftAmp: 0.72,
  /** Radio tap: how long the bird dance party runs. */
  partySec: 6,
  /** Radio tap: at most this many pigeons dance at once. */
  partyMaxDancers: 6,
  /** Radio tap: delay between each dancer joining in. */
  partyStaggerSec: 0.22,
} as const;

/** True when a point is close enough to a tap for a bird to stop and stare. */
export function isNearTap(fromX: number, fromZ: number, tapX: number, tapZ: number, radius: number = ROOM_FUN.followRadius): boolean {
  return Math.hypot(fromX - tapX, fromZ - tapZ) <= radius;
}

/** Rig yaw (radians) for a bird at (fromX, fromZ) to face (toX, toZ). Matches PigeonRig: yaw = atan2(dx, dz). */
export function faceYaw(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

/** True when a wall tile holds a cut window (which can be tapped for a sun-patch sway). */
export function windowAtTile(room: Pick<RoomState, 'windows'>, wall: WallSide, col: number, row: number): boolean {
  return room.windows.some((w) => w.wall === wall && w.col === col && w.row === row);
}

/**
 * Sway offset for the sun patches: 0 at the start (k = 0) and end (k = 1) of the wink,
 * swinging one way near a quarter turn and back the other way near three quarters.
 */
export function sunSway(k: number, amp: number = ROOM_FUN.sunShiftAmp): number {
  if (k <= 0 || k >= 1) return 0;
  return Math.sin(k * Math.PI * 2) * Math.sin(k * Math.PI) * amp;
}

/** How many floor birds join a radio dance party (capped, never negative). */
export function partyDancerCount(floorBirds: number, max: number = ROOM_FUN.partyMaxDancers): number {
  return Math.max(0, Math.min(Math.floor(floorBirds), max));
}

// =====================================================================================
// v1.15 bird-to-bird moments and toy reactions
// =====================================================================================

/** Perch height for elevated furniture: shared by the room AI and the toy reactions. */
export const PERCH_Y: Record<string, number> = {
  aframe_gym: 0.67, rope_swing: 0.6, plank_swing: 0.63, branch_perch: 0.7, millet_bell: 0.46, loft_gym: 0.95, sill_sunbar: 0.48, sunbeam_bed: 0.36,
};

/** A bird-to-bird moment: groom, shoulder nudge, share from a bowl, play tug, or a male play fight. */
export type SocialMomentKind = 'preen' | 'nudge' | 'share' | 'tug' | 'spar';
/** The rig animation each moment uses (matches PigeonRig and the room AI anim names). */
export type SocialAnim = 'preen' | 'shoulder_nudge' | 'food_share' | 'tug_play' | 'spar_play';

export const SOCIAL_FUN = {
  /** Two birds must stand within this many floor units to share a moment. */
  maxDist: 1.5,
  /** Chance to start a moment at each calm think. */
  chance: 0.35,
  /** Minimum gap between two bird-to-bird moments in a room. */
  gapMinSec: 5,
  gapMaxSec: 9,
  preenSec: 2.8,
  nudgeSec: 2.0,
  shareSec: 2.6,
  tugSec: 2.2,
  /** v1.16: male play fight. Wings flap and slap the air; no bird ever gets hurt. */
  sparSec: 2.4,
  /** A seed bowl must hold at least this much food for a food-share moment. */
  shareMinFill: 0.15,
  /** Both birds must stand within this distance of the seed bowl or the loose twig. */
  shareBowlRadius: 1.7,
  tugPropRadius: 1.2,
} as const;

export const SOCIAL_ANIM: Record<SocialMomentKind, SocialAnim> = { preen: 'preen', nudge: 'shoulder_nudge', share: 'food_share', tug: 'tug_play', spar: 'spar_play' };
export const SOCIAL_EMOJI: Record<SocialMomentKind, string> = { preen: '💞', nudge: '🪶', share: '🌾', tug: '🌿', spar: '🥊' };

/** Which bird-to-bird moment a rig animation belongs to, if any. */
export function socialKindForAnim(anim: string | undefined): SocialMomentKind | null {
  if (!anim) return null;
  for (const kind of Object.keys(SOCIAL_ANIM) as SocialMomentKind[]) if (SOCIAL_ANIM[kind] === anim) return kind;
  return null;
}

export interface SocialMomentPick { kind: SocialMomentKind; anim: SocialAnim; sec: number; emoji: string }

/**
 * Pick the moment for two calm birds. Bonded pairs and two females groom; birds at a bowl share,
 * birds at a twig play tug; two males spar (play fight); every other pair nudges shoulders.
 */
export function pickSocialMoment(o: { bonded: boolean; atSeedBowl?: boolean; atTwig?: boolean; bothMale?: boolean; bothFemale?: boolean }): SocialMomentPick {
  const kind: SocialMomentKind = o.bonded ? 'preen' : o.atSeedBowl ? 'share' : o.atTwig ? 'tug' : o.bothFemale ? 'preen' : o.bothMale ? 'spar' : 'nudge';
  const sec = kind === 'preen' ? SOCIAL_FUN.preenSec : kind === 'share' ? SOCIAL_FUN.shareSec : kind === 'tug' ? SOCIAL_FUN.tugSec : kind === 'spar' ? SOCIAL_FUN.sparSec : SOCIAL_FUN.nudgeSec;
  return { kind, anim: SOCIAL_ANIM[kind], sec, emoji: SOCIAL_EMOJI[kind] };
}

/** Toy reactions: swings, pool splashes, hideout peeks and window peeks. */
export type ToyKind = 'swing' | 'pool' | 'hideout' | 'window';

export const TOY_FUN = {
  /** A perched bird rocks this far across the swing, in floor units. */
  swingAmp: 0.12,
  /** Swing rock speed, in radians per second. */
  swingSpeed: 2.3,
  /** Seconds between pool splash bursts while a bird splashes. */
  poolFxSec: 0.38,
  /** How long a reaction emoji bubble stays after the last active frame. */
  bubbleSec: 0.5,
  /** Gap between social sound effects. */
  sfxGapSec: 2.4,
} as const;

export const TOY_EMOJI: Record<ToyKind, string> = { swing: '🎶', pool: '💦', hideout: '🏠', window: '👀' };

export interface ToySpot { kind: ToyKind; x: number; z: number; yMin: number; yMax: number; r: number; yaw?: number }

/** The toy spot a bird is on or in, if any. Swing wins, then pool, hideout and window. */
export function toySpotAt(x: number, y: number, z: number, spots: readonly ToySpot[]): ToySpot | null {
  for (const kind of ['swing', 'pool', 'hideout', 'window'] as const) {
    for (const s of spots) {
      if (s.kind !== kind) continue;
      if (y < s.yMin || y > s.yMax) continue;
      if (Math.hypot(x - s.x, z - s.z) <= s.r) return s;
    }
  }
  return null;
}

/** Which toy (if any) a bird at this point is reacting to. */
export function toyAt(x: number, y: number, z: number, spots: readonly ToySpot[]): ToyKind | null {
  return toySpotAt(x, y, z, spots)?.kind ?? null;
}

/** Gentle swing rock in [-1, 1]. */
export function swingRock(t: number): number {
  return Math.sin(t * TOY_FUN.swingSpeed);
}

// =====================================================================================
// v1.18 weather joy: rain line-up, sunbathing and snow puff-up
// =====================================================================================

/** Weather moods a bird can show in the Outdoor Aviary while a weather look is on. */
export type WeatherJoyKind = 'rain' | 'sun' | 'snow';

export const WEATHER_FUN = {
  /** How long one bird keeps its weather mood (seconds). */
  rainSec: 5.4,
  sunMinSec: 4.8,
  sunMaxSec: 7.2,
  snowSec: 3.4,
  /** Wait between weather-mood rolls for one bird (seconds). */
  gapMinSec: 4.5,
  gapMaxSec: 9,
  /** Chance to start a weather mood when a bird's wait is over. */
  chance: 0.6,
  /** Calm birds within this distance of a rain bather join the line-up. */
  lineUpRadius: 2.3,
  /** At most this many birds show a weather mood at the same time. */
  maxBathers: 3,
  /** How long a weather emoji bubble stays after the mood ends. */
  bubbleSec: 0.5,
  /** Gap between weather chirps and coos. */
  sfxGapSec: 3.2,
} as const;

export const WEATHER_JOY_EMOJI: Record<WeatherJoyKind, string> = { rain: '🌧️', sun: '☀️', snow: '❄️' };

/** Which weather joy a sky preset brings: rain and snow weather, sun for morning and golden hour; dusk stays calm. */
export function weatherJoyForPreset(preset: string | null | undefined): WeatherJoyKind | null {
  if (preset === 'rain') return 'rain';
  if (preset === 'snow') return 'snow';
  if (preset === 'morning' || preset === 'golden_hour') return 'sun';
  return null;
}

/** Seconds a single weather mood lasts (sun is a range, picked with rng). */
export function weatherJoySec(kind: WeatherJoyKind, rng: () => number = Math.random): number {
  if (kind === 'rain') return WEATHER_FUN.rainSec;
  if (kind === 'snow') return WEATHER_FUN.snowSec;
  return WEATHER_FUN.sunMinSec + rng() * (WEATHER_FUN.sunMaxSec - WEATHER_FUN.sunMinSec);
}

/** True when a calm floor bird is standing on the ground and can join a weather mood. */
export function canJoinWeatherJoy(y: number, ty: number, mode: string): boolean {
  return mode === 'floor' && ty <= 0.06 && Math.abs(y - ty) <= 0.12 && y <= 0.2;
}

/** Pick the birds for a rain line-up: the starter plus the nearest calm neighbours within the line-up radius, capped at max. */
export function rainLineUp(
  starter: { id: string; x: number; z: number },
  others: ReadonlyArray<{ id: string; x: number; z: number; calm: boolean }>,
  max: number = WEATHER_FUN.maxBathers,
): string[] {
  const ids = [starter.id];
  const near = others
    .filter((o) => o.id !== starter.id && o.calm && Math.hypot(o.x - starter.x, o.z - starter.z) <= WEATHER_FUN.lineUpRadius)
    .sort((a, b) => Math.hypot(a.x - starter.x, a.z - starter.z) - Math.hypot(b.x - starter.x, b.z - starter.z));
  for (const o of near) {
    if (ids.length >= max) break;
    ids.push(o.id);
  }
  return ids;
}

// =====================================================================================
// v1.19 egg and squab cuteness: egg wobble near hatching, squab peek, fledgling first hop
// =====================================================================================

export const STAGE_FUN = {
  /** An incubating egg starts to wobble in its last 90 active seconds before hatching. */
  eggWobbleSec: 90,
  /** One wobble burst length and the pause after it (seconds). */
  eggWobbleDurSec: 0.9,
  eggWobbleEverySec: 2.8,
  /** Peak egg rock in radians (gentle, a small side-to-side wobble). */
  eggWobbleAmp: 0.2,
  /** Gap between soft egg-tap sounds. */
  eggTapGapSec: 5.5,
  /** A nest squab peeks out from under a parent for this long, then hides again (seconds). */
  squabPeekSec: 1.8,
  squabPeekMinSec: 5.5,
  squabPeekMaxSec: 10,
  /** A new fledgling wobbles through its first hops for this long (seconds). */
  firstHopSec: 2.6,
  /** Gap between young-bird chirps. */
  sfxGapSec: 2.2,
} as const;

export const STAGE_JOY_EMOJI = { squabPeek: '🐣', firstHop: '🐦', eggWatch: '🥚' } as const;

/** True when an incubating egg is in its last wobble window before hatching (active seconds left). */
export function eggNearHatch(eggTimerSec: number): boolean {
  return eggTimerSec > 0 && eggTimerSec <= STAGE_FUN.eggWobbleSec;
}

/** Egg rock in [-1, 1] near hatching: short wobble bursts with a quiet pause between them. */
export function eggWobbleRock(eggTimerSec: number, seed = 0): number {
  const cyc = STAGE_FUN.eggWobbleEverySec;
  const p = (((eggTimerSec + seed) % cyc) + cyc) % cyc;
  if (p > STAGE_FUN.eggWobbleDurSec) return 0;
  const k = p / STAGE_FUN.eggWobbleDurSec;
  return Math.sin(k * Math.PI * 7) * Math.sin(k * Math.PI);
}

/** Wait before a nest squab's next peek (seconds), with a little variation per roll. */
export function squabPeekWait(rng: () => number = Math.random): number {
  return STAGE_FUN.squabPeekMinSec + rng() * (STAGE_FUN.squabPeekMaxSec - STAGE_FUN.squabPeekMinSec);
}

/** True when a nest fledgling has not done its wobbly first hop yet. */
export function needsFirstHop(lifeStage: string, mode: string, done: boolean): boolean {
  return !done && lifeStage === 'fledgling' && mode === 'nest';
}

// =====================================================================================
// v1.20 Care Bench acting: flinch before treatment, relaxed chirp after, proud pose at the outcome
// =====================================================================================

export type BenchActKind = 'flinch' | 'relaxed' | 'proud';

export const BENCH_ACT = {
  /** Quick startle flinch just before a treatment step (seconds). */
  flinchSec: 0.55,
  /** Contented settle after a treatment step, with the caller's soft chirp (seconds). */
  relaxSec: 1.3,
  /** Proud pose for a finished splint or wrap and the step-5 outcome (seconds). */
  proudSec: 1.7,
} as const;

/** Which Care Bench acting beat plays at a moment of the 5-step flow, and for how long. */
export function benchActFor(moment: 'before_treat' | 'after_treat' | 'outcome'): { kind: BenchActKind; sec: number } {
  if (moment === 'before_treat') return { kind: 'flinch', sec: BENCH_ACT.flinchSec };
  if (moment === 'after_treat') return { kind: 'relaxed', sec: BENCH_ACT.relaxSec };
  return { kind: 'proud', sec: BENCH_ACT.proudSec };
}

// =====================================================================================
// v1.21 adoption goodbye: one lap around the room, landing on the adopter's picture, a dropped heart
// =====================================================================================

export const ADOPT_GOODBYE = {
  /** One happy lap: rise to the loop, the lap, the glide down to the picture, then the heart drop (seconds). */
  riseSec: 0.5,
  loopSec: 1.7,
  glideSec: 0.55,
  holdSec: 0.25,
  heartDropSec: 0.6,
  /** Reduced motion: a short gentle glide and a quick heart, no lap. */
  reducedSec: 1.15,
  /** Lap ellipse around the room. */
  centerX: 0,
  centerZ: 0.4,
  radiusX: 2.9,
  radiusZ: 2.0,
  flyY: 1.78,
  /** Where the adopter's picture stands, and the frame top where the bird lands. */
  pictureX: 0.2,
  pictureZ: 2.6,
  frameTopY: 1.2,
} as const;

export interface AdoptTimeline {
  landAt: number;
  heartAt: number;
  heartHit: number;
  end: number;
}

/** Timings for the adoption goodbye cutscene. Reduced motion skips the lap. */
export function adoptTimeline(reduced: boolean): AdoptTimeline {
  if (reduced) return { landAt: 0.5, heartAt: 0.55, heartHit: 0.95, end: ADOPT_GOODBYE.reducedSec };
  const loopEnd = ADOPT_GOODBYE.riseSec + ADOPT_GOODBYE.loopSec;
  const landAt = loopEnd + ADOPT_GOODBYE.glideSec;
  const heartAt = landAt + 0.15;
  const heartHit = heartAt + ADOPT_GOODBYE.heartDropSec;
  return { landAt, heartAt, heartHit, end: heartHit + ADOPT_GOODBYE.holdSec };
}

/** Angle on the lap ellipse that matches a bird's current room position. */
export function adoptStartAngle(x: number, z: number): number {
  return Math.atan2((z - ADOPT_GOODBYE.centerZ) / ADOPT_GOODBYE.radiusZ, (x - ADOPT_GOODBYE.centerX) / ADOPT_GOODBYE.radiusX);
}

/** Point on the one happy lap around the room for loop progress k in [0, 1], plus the heading yaw. */
export function adoptLoopPoint(ang0: number, k: number): { x: number; y: number; z: number; yaw: number } {
  const e = k * k * (3 - 2 * k);
  const ang = ang0 + e * Math.PI * 2;
  const x = ADOPT_GOODBYE.centerX + Math.cos(ang) * ADOPT_GOODBYE.radiusX;
  const z = ADOPT_GOODBYE.centerZ + Math.sin(ang) * ADOPT_GOODBYE.radiusZ;
  const y = ADOPT_GOODBYE.flyY + Math.sin(ang * 2) * 0.22;
  const yaw = Math.atan2(-Math.sin(ang) * ADOPT_GOODBYE.radiusX, Math.cos(ang) * ADOPT_GOODBYE.radiusZ);
  return { x, y, z, yaw };
}

/** Where the dropped heart is at progress k in [0, 1]: above the bird, then down onto the picture with a small sway. */
export function adoptHeartPoint(k: number): { x: number; y: number; z: number } {
  const e = Math.min(1, Math.max(0, k));
  const x = ADOPT_GOODBYE.pictureX + 0.14 + Math.sin(e * Math.PI) * 0.16;
  const y = ADOPT_GOODBYE.frameTopY + 0.6 - (ADOPT_GOODBYE.frameTopY + 0.6 - 0.74) * e * e;
  const z = ADOPT_GOODBYE.pictureZ + 0.08 + 0.14 * e;
  return { x, y, z };
}

// =====================================================================================
// v1.38 grounded goodbye: a resident that cannot fly (blind or partially blind) walks to the picture
// beside the adopter's frame instead of flying a lap around the room.
// =====================================================================================
export const ADOPT_WALK = {
  /** A short toddling walk to the picture, then the heart drop (seconds). */
  walkSec: 0.95,
  holdSec: 0.25,
  heartDropSec: 0.6,
  /** Where the bird settles on the floor beside the adopter's picture. */
  spotX: ADOPT_GOODBYE.pictureX - 0.82,
  spotZ: ADOPT_GOODBYE.pictureZ - 0.12,
} as const;

export function adoptGroundedTimeline(reduced: boolean): AdoptTimeline {
  if (reduced) return { landAt: 0.5, heartAt: 0.55, heartHit: 0.95, end: ADOPT_GOODBYE.reducedSec };
  const landAt = ADOPT_WALK.walkSec;
  const heartAt = landAt + 0.15;
  const heartHit = heartAt + ADOPT_WALK.heartDropSec;
  return { landAt, heartAt, heartHit, end: heartHit + ADOPT_WALK.holdSec };
}

/** Floor path for a grounded goodbye, progress k in [0, 1]: a gentle walk with two small happy hops, ending facing the camera. */
export function adoptWalkPoint(from: { x: number; z: number }, k: number): { x: number; y: number; z: number; yaw: number } {
  const e = Math.min(1, Math.max(0, k));
  const s = e * e * (3 - 2 * e);
  const x = from.x + (ADOPT_WALK.spotX - from.x) * s;
  const z = from.z + (ADOPT_WALK.spotZ - from.z) * s;
  const y = Math.abs(Math.sin(e * Math.PI * 2)) * 0.09;
  return { x, y, z, yaw: 0 };
}

// =====================================================================================
// v1.22 release flight: a short take-off loop with feather sparkles, then the bird appears in the sky
// =====================================================================================

export const RELEASE_FLIGHT = {
  /** Crouch and push-off before the bird lifts (seconds). */
  takeOffSec: 0.34,
  /** One short happy loop above the room before the bird heads for the window (seconds). */
  loopSec: 0.95,
  /** Climb out through the window, or up into the open aviary sky (seconds). */
  exitSec: 0.75,
  /** The bird crosses the sky view for a moment (seconds). */
  skySec: 1.35,
  /** Fade-out time of the sky view after the bird leaves (seconds). */
  skyFadeSec: 0.3,
  /** Reduced motion: a short gentle lift and a shorter sky moment, no loop. */
  reducedTakeOffSec: 0.2,
  reducedExitSec: 0.45,
  reducedSkySec: 0.75,
  reducedSkyFadeSec: 0.2,
  /** Delay before the second bird of a bonded pair follows (seconds). */
  pairStaggerSec: 0.5,
  reducedPairStaggerSec: 0.3,
  /** Gap between feather puffs and star sparkles along the flight path. */
  featherEverySec: 0.16,
  sparkleEverySec: 0.32,
  /** The take-off loop: a gentle ellipse above the room floor. */
  loopCenterX: 0,
  loopCenterZ: 0.2,
  loopRadiusX: 2.1,
  loopRadiusZ: 1.35,
  loopY: 1.75,
  loopRoll: 0.3,
  /** Sky view panel size in world units. */
  skyW: 2.4,
  skyH: 1.5,
  /** Where the sky view opens in the Outdoor Aviary (it has no cut window). */
  aviarySkyX: 0.7,
  aviarySkyY: 3.05,
  aviarySkyZ: -4.35,
} as const;

export interface ReleaseTimeline {
  /** End of the crouch-and-push take-off, when the lift starts. */
  takeOffAt: number;
  /** End of the short loop (equals takeOffAt for reduced motion). */
  loopAt: number;
  /** End of the climb out through the window; the sky view opens. */
  exitAt: number;
  /** The bird leaves the sky view; the view begins to fade. */
  skyFlightEnd: number;
  /** Sky view is gone; the cutscene is complete. */
  end: number;
}

/** Timings for the release flight cutscene. Reduced motion skips the loop and shortens the sky moment. */
export function releaseTimeline(reduced: boolean): ReleaseTimeline {
  if (reduced) {
    const takeOffAt = RELEASE_FLIGHT.reducedTakeOffSec;
    const exitAt = takeOffAt + RELEASE_FLIGHT.reducedExitSec;
    const skyFlightEnd = exitAt + RELEASE_FLIGHT.reducedSkySec;
    return { takeOffAt, loopAt: takeOffAt, exitAt, skyFlightEnd, end: skyFlightEnd + RELEASE_FLIGHT.reducedSkyFadeSec };
  }
  const takeOffAt = RELEASE_FLIGHT.takeOffSec;
  const loopAt = takeOffAt + RELEASE_FLIGHT.loopSec;
  const exitAt = loopAt + RELEASE_FLIGHT.exitSec;
  const skyFlightEnd = exitAt + RELEASE_FLIGHT.skySec;
  return { takeOffAt, loopAt, exitAt, skyFlightEnd, end: skyFlightEnd + RELEASE_FLIGHT.skyFadeSec };
}

/** Total wait for one bird, or for a bonded pair with the second bird following behind. */
export function releaseFlightSeconds(reduced: boolean, pair = false): number {
  const stagger = reduced ? RELEASE_FLIGHT.reducedPairStaggerSec : RELEASE_FLIGHT.pairStaggerSec;
  return releaseTimeline(reduced).end + (pair ? stagger : 0);
}

/** Angle on the take-off loop ellipse that matches a bird's current room position. */
export function releaseStartAngle(x: number, z: number): number {
  return Math.atan2((z - RELEASE_FLIGHT.loopCenterZ) / RELEASE_FLIGHT.loopRadiusZ, (x - RELEASE_FLIGHT.loopCenterX) / RELEASE_FLIGHT.loopRadiusX);
}

/** Point on the short take-off loop for progress k in [0, 1], with heading yaw and a gentle bank. */
export function releaseLoopPoint(ang0: number, k: number): { x: number; y: number; z: number; yaw: number; roll: number } {
  const c = Math.min(1, Math.max(0, k));
  const e = c * c * (3 - 2 * c);
  const ang = ang0 + e * Math.PI * 2;
  const x = RELEASE_FLIGHT.loopCenterX + Math.cos(ang) * RELEASE_FLIGHT.loopRadiusX;
  const z = RELEASE_FLIGHT.loopCenterZ + Math.sin(ang) * RELEASE_FLIGHT.loopRadiusZ;
  const y = RELEASE_FLIGHT.loopY + Math.sin(ang) * 0.28;
  const yaw = Math.atan2(-Math.sin(ang) * RELEASE_FLIGHT.loopRadiusX, Math.cos(ang) * RELEASE_FLIGHT.loopRadiusZ);
  const roll = Math.sin(ang) * RELEASE_FLIGHT.loopRoll;
  return { x, y, z, yaw, roll };
}

/** Position of the released bird crossing the sky view at progress k in [0, 1]; lane 0, 1 or 2 keeps pair birds apart. */
export function releaseSkyPoint(k: number, lane = 0): { x: number; y: number; scale: number } {
  const e = Math.min(1, Math.max(0, k));
  const laneY = [0.1, -0.2, 0.32][((lane % 3) + 3) % 3];
  const x = -RELEASE_FLIGHT.skyW * 0.4 + RELEASE_FLIGHT.skyW * 0.82 * e;
  const y = laneY + Math.sin(e * Math.PI) * 0.16 + e * 0.08;
  const scale = 0.42 - 0.18 * e;
  return { x, y, scale };
}
