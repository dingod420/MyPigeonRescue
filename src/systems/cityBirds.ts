import { BENCHES, CITY_BOUNDS, FOUNTAIN, PLANTERS } from '../data/cityLayout';
import { CITY_PLAYER_SPOT, eventReleaseShouldScatter } from './cityTrip';

/**
 * v1.24 City birds: bench and fountain-edge perches, glances at the player, and startled hops.
 * Pure simulation rules (no DOM, no Three.js) so Vitest can drive them with a seeded rng.
 */

export interface CityPerchSpot {
  id: string;
  kind: 'bench' | 'fountain';
  x: number;
  y: number;
  z: number;
  /** Yaw for a bird sitting on this spot, facing the plaza and player side. */
  yaw: number;
}

const BENCH_SEAT_Y = 0.505;
const BENCH_SEAT_LOCAL_Z = 0.145;
const FOUNTAIN_RIM_RADIUS = FOUNTAIN.radius - 0.06;
const FOUNTAIN_RIM_Y = 0.63;

/** Most city birds that may sit on benches or the fountain edge at the same time. */
export const MAX_CITY_PERCHED = 3;

function buildPerchSpots(): CityPerchSpot[] {
  const spots: CityPerchSpot[] = [];
  for (const bench of BENCHES) {
    // Benches face the fountain; seat slats span the bench's local x axis at ~y 0.5.
    const benchYaw = Math.atan2(FOUNTAIN.x - bench.x, FOUNTAIN.z - bench.z);
    for (const lx of [-0.6, 0.6]) {
      const wx = bench.x + lx * Math.cos(benchYaw) + BENCH_SEAT_LOCAL_Z * Math.sin(benchYaw);
      const wz = bench.z - lx * Math.sin(benchYaw) + BENCH_SEAT_LOCAL_Z * Math.cos(benchYaw);
      spots.push({
        id: `${bench.id}_seat_${lx < 0 ? 'l' : 'r'}`,
        kind: 'bench',
        x: wx,
        y: BENCH_SEAT_Y,
        z: wz,
        yaw: Math.atan2(CITY_PLAYER_SPOT.x - wx, CITY_PLAYER_SPOT.z - wz),
      });
    }
  }
  for (const [i, a] of [0.55, 2.2, 3.9, 5.5].entries()) {
    const x = FOUNTAIN.x + Math.cos(a) * FOUNTAIN_RIM_RADIUS;
    const z = FOUNTAIN.z + Math.sin(a) * FOUNTAIN_RIM_RADIUS;
    spots.push({
      id: `fountain_rim_${i + 1}`,
      kind: 'fountain',
      x,
      y: FOUNTAIN_RIM_Y,
      z,
      // Sit on the rim facing out over the plaza, not into the water.
      yaw: Math.atan2(Math.cos(a), Math.sin(a)),
    });
  }
  return spots;
}

export const CITY_PERCH_SPOTS: CityPerchSpot[] = buildPerchSpots();

/** Nearest bench-seat or fountain-rim spot to a point, or null when the bird is elsewhere. */
export function nearestPerchSpot(x: number, z: number, y = 0, tolerance = 0.22): CityPerchSpot | null {
  let best: CityPerchSpot | null = null;
  let bestD = tolerance;
  for (const s of CITY_PERCH_SPOTS) {
    if (Math.abs(s.y - y) > 0.12) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d <= bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/**
 * Pick a free perch spot for a bird, preferring nearby spots and spreading birds by slot.
 * Returns the index in CITY_PERCH_SPOTS, or -1 when every spot is taken.
 */
export function freePerchSpot(
  spots: CityPerchSpot[],
  takenIds: Set<string>,
  fromX: number,
  fromZ: number,
  slot: number,
  rng: () => number,
): number {
  const free: number[] = [];
  for (let i = 0; i < spots.length; i++) if (!takenIds.has(spots[i].id)) free.push(i);
  if (!free.length) return -1;
  // Closer spots win, with a small slot-based spread so a flock does not stack on one bench.
  let best = free[0];
  let bestScore = Infinity;
  for (const i of free) {
    const s = spots[i];
    const d = Math.hypot(s.x - fromX, s.z - fromZ);
    const spread = ((slot + i) % 3) * 0.45;
    const score = d + spread + rng() * 1.4;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/** Ground point just off a perch, where a bird hops down before it walks on. */
export function perchStepOff(spot: CityPerchSpot, slot = 0): [number, number] {
  let dx: number;
  let dz: number;
  if (spot.kind === 'fountain') {
    dx = spot.x - FOUNTAIN.x;
    dz = spot.z - FOUNTAIN.z;
  } else {
    dx = CITY_PLAYER_SPOT.x - spot.x;
    dz = CITY_PLAYER_SPOT.z - spot.z;
  }
  const d = Math.hypot(dx, dz) || 1;
  const side = ((slot % 3) - 1) * 0.28;
  return resolveCityPos(spot.x + (dx / d) * 0.95 - (dz / d) * side, spot.z + (dz / d) * 0.95 + (dx / d) * side);
}

/**
 * Where a startled city bird hops when the player gets close: away from the player point,
 * with a small sideways spread, kept inside the plaza and off the fountain, benches and planters.
 */
export function startleHopTarget(
  x: number,
  z: number,
  fromX: number,
  fromZ: number,
  slot: number,
  rng: () => number,
): [number, number] {
  let ax = x - fromX;
  let az = z - fromZ;
  let d = Math.hypot(ax, az);
  if (d < 0.05) {
    // Player is right on top of the bird: pick a stable direction from its slot.
    const a = slot * 2.399;
    ax = Math.cos(a);
    az = Math.sin(a);
    d = 1;
  }
  const base = Math.atan2(az, ax) + (rng() - 0.5) * 0.7;
  const dist = 0.8 + rng() * 0.35;
  return resolveCityPos(x + Math.cos(base) * dist, z + Math.sin(base) * dist);
}

/** True when a city bird can hop away from the player (event-release domestics never scatter). */
export function cityBirdCanScatter(bird: { origin?: string; noScatter?: boolean; ailment?: string }): boolean {
  if (bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted') return false;
  return eventReleaseShouldScatter(bird.origin, bird.noScatter);
}

/** Push a point out of city fountain / planter / bench footprints and inside the plaza bounds. */
export function resolveCityPos(x: number, z: number): [number, number] {
  let px = Math.max(CITY_BOUNDS.minX + 0.3, Math.min(CITY_BOUNDS.maxX - 0.3, x));
  let pz = Math.max(CITY_BOUNDS.minZ + 0.4, Math.min(CITY_BOUNDS.maxZ - 0.3, z));
  // Fountain circle
  const fdx = px - FOUNTAIN.x;
  const fdz = pz - FOUNTAIN.z;
  const fd = Math.hypot(fdx, fdz);
  const minF = FOUNTAIN.radius + 0.55;
  if (fd < minF) {
    const k = fd < 0.001 ? 0 : minF / fd;
    px = FOUNTAIN.x + (fd < 0.001 ? minF : fdx * k);
    pz = FOUNTAIN.z + (fd < 0.001 ? 0 : fdz * k);
  }
  // Planters (AABB, expanded)
  for (const p of PLANTERS) {
    const hw = p.w / 2 + 0.35;
    const hd = p.d / 2 + 0.35;
    const dx = px - p.x;
    const dz = pz - p.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      if (hw - Math.abs(dx) < hd - Math.abs(dz)) px = p.x + Math.sign(dx || 1) * hw;
      else pz = p.z + Math.sign(dz || 1) * hd;
    }
  }
  // Benches (seat footprint only, so birds can still approach the backrest)
  for (const b of BENCHES) {
    const dx = px - b.x;
    const dz = pz - b.z;
    if (Math.abs(dx) < 1.05 && Math.abs(dz) < 0.42) {
      pz = b.z + Math.sign(dz || 1) * 0.45;
    }
  }
  return [px, pz];
}
