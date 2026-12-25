import { BALANCE } from '../data/balance';
import { FANCY_MORPHS, pickRandom } from '../data/breeds';
import type { CityPile, CityZoneId, MorphId } from '../state/types';

/**
 * v1.12: Event-Released / Captive-Bred Domestic city encounter helpers.
 * Pure simulation rules (no DOM, no Three.js) so Vitest can drive them with a seeded rng.
 */

/** Front-of-plaza spot where the player stands to scatter seed (camera side). */
export const CITY_PLAYER_SPOT = { x: 0, z: 4.15 };

/** Event-released domestics never scatter when the player approaches or rushes. */
export const EVENT_RELEASE_NO_SCATTER = true;

export interface EventReleaseSpawnInput {
  zoneId: CityZoneId;
  firstTrip: boolean;
  hasSpace: boolean;
  rng: () => number;
}

/**
 * Calm occasional Park Plaza encounter:
 * - Never on Trip 1 (the first trip keeps its one-time Stringfoot lesson).
 * - Park Plaza only.
 * - Only when the player has room or carrier space for another rescue.
 * - ~8-12% eligible intake roll.
 */
export function rollEventReleaseSpawn(input: EventReleaseSpawnInput): boolean {
  const { zoneId, firstTrip, hasSpace, rng } = input;
  if (firstTrip) return false;
  if (zoneId !== 'park_plaza') return false;
  if (!hasSpace) return false;
  const min = BALANCE.EVENT_RELEASE.spawnRateMin;
  const max = BALANCE.EVENT_RELEASE.spawnRateMax;
  const chance = min + rng() * (max - min);
  return rng() < chance;
}

/** 50% plain band, 50% completely unbanded (not every lost domestic wears a leg band). */
export function rollEventReleaseBand(rng: () => number): boolean {
  return rng() < BALANCE.EVENT_RELEASE.bandChance;
}

/** Captive-bred coat leans toward clean Solid White, Pied, or a fancy domestic morph. */
export function rollEventReleaseMorph(rng: () => number): MorphId {
  const roll = rng();
  if (roll < 0.4) return 'solid_white';
  if (roll < 0.7) return 'pied';
  return pickRandom(FANCY_MORPHS, rng);
}

/** Typical captive-bred frame 340-440 g; may dip low when dehydrated or hungry. */
export function rollEventReleaseWeight(rng: () => number, hungry = false): number {
  const e = BALANCE.EVENT_RELEASE;
  const min = hungry ? e.hungryWeightMin : e.weightMin;
  const max = hungry ? e.hungryWeightMax : e.weightMax;
  return Math.round(min + rng() * (max - min));
}

export interface EventReleaseApproachGoal {
  x: number;
  z: number;
  /** True when the bird has reached its spot and stares at a pile or puddle. */
  staring: boolean;
}

/**
 * Event-release birds do not scatter. They step slowly toward the player, then pause and stare
 * at the nearest seed pile or puddle. `slot` spreads several birds around the same spot.
 */
export function eventReleaseApproachGoal(
  birdPos: [number, number, number],
  piles: CityPile[],
  slot: number,
  zoneId: CityZoneId = 'park_plaza',
): EventReleaseApproachGoal {
  const offsetX = ((slot % 3) - 1) * 0.55;
  const offsetZ = ((slot % 2) - 0.5) * 0.4;
  let targetX = CITY_PLAYER_SPOT.x + offsetX;
  let targetZ = CITY_PLAYER_SPOT.z - 1.25 + offsetZ;
  // A seed pile pulls a hungry bird in for a puzzled stare.
  const pile = piles.length ? piles[piles.length - 1] : null;
  if (pile) {
    targetX = pile.x + Math.cos(slot * 2.399) * (pile.radius + 0.35);
    targetZ = pile.z + Math.sin(slot * 2.399) * (pile.radius + 0.35);
  }
  // Puddles exist at the fountain in the park; waiting birds stare toward it when no pile is down.
  const d = Math.hypot(targetX - birdPos[0], targetZ - birdPos[2]);
  // Never bolt: arrive at a slow walk and stop a short step away.
  return { x: targetX, z: targetZ, staring: d < 0.45 && zoneId !== 'rooftop_terrace' ? true : d < 0.45 };
}

/** Event-release birds never fly to a retry ledge when a towel drop misses: they stay and tilt their head. */
export function eventReleaseShouldScatter(origin: string | undefined, noScatter?: boolean): boolean {
  if (noScatter) return false;
  if (origin === 'event_release') return false;
  return true;
}

/** Where an event-release bird waits after a gentle miss: a small step closer to the player, no ledge. */
export function eventReleaseMissPos(pos: [number, number, number], slot = 0): [number, number, number] {
  const tx = CITY_PLAYER_SPOT.x + (((slot % 3) - 1) * 0.5);
  const tz = CITY_PLAYER_SPOT.z - 1.35;
  const dx = tx - pos[0];
  const dz = tz - pos[2];
  const d = Math.hypot(dx, dz) || 1;
  const step = Math.min(0.55, d);
  return [pos[0] + (dx / d) * step, 0, pos[2] + (dz / d) * step];
}
