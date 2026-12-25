import { isParentRaisingYoung } from './genetics';
import { isQuarantined } from './contagion';
import type { Pigeon, RoomState, SaveState } from '../state/types';

/** v1.6: the 4-tile pool that starts a Bath Time session when tapped. */
export const BATH_TIME_POOL_ID = 'bath_time_pool';

/** Spots around one pool before extra birds join an outer ring on the floor. */
export const BATH_SPOTS = 12;

/**
 * v1.6: can this rescue leave its spot to join Bath Time?
 * Floor birds only: no eggs, squabs, fledglings, quarantine tote birds, vet trips or parents raising young.
 * The store rewards this exact list and the AI sends this exact list, so rewards and bathers always match.
 */
export function canJoinBathTime(save: SaveState, room: RoomState, bird: Pigeon): boolean {
  if (bird.roomId !== room.id || bird.atVet || bird.pendingTriage) return false;
  if (bird.lifeStage === 'egg' || bird.lifeStage === 'squab' || bird.lifeStage === 'fledgling') return false;
  if (isQuarantined(bird)) return false;
  if (room.nests.some((n) => n.youngBirdId === bird.id)) return false;
  if (isParentRaisingYoung(save, bird.id)) return false;
  return true;
}

/** v1.6: every rescue in the room that will splash, in stable save order. */
export function bathTimeBirds(save: SaveState, room: RoomState): Pigeon[] {
  return save.birds.filter((b) => canJoinBathTime(save, room, b));
}

/**
 * v1.6: spot k around the pool. The first five spots are in the shallow water; the rest sit on the wet rim.
 * Extra birds (k >= 12) stand in an outer ring on the floor around the pool.
 */
export function bathSpotOffset(k: number): { dx: number; dz: number; gy: number } {
  const n = Math.max(0, Math.floor(k));
  const i = n % BATH_SPOTS;
  const layer = Math.floor(n / BATH_SPOTS);
  if (layer === 0 && i < 5) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    return { dx: Math.cos(a) * 0.38, dz: Math.sin(a) * 0.38, gy: 0.07 };
  }
  // First ring: 7 rim spots. Crowd layers: 12 floor spots each, one ring further out.
  const j = layer === 0 ? i - 5 : i;
  const count = layer === 0 ? 7 : BATH_SPOTS;
  const a = (j / count) * Math.PI * 2 + 0.2 + layer * 0.3;
  const r = 1.02 + (j % 2) * 0.12 + layer * 0.32;
  return { dx: Math.cos(a) * r, dz: Math.sin(a) * r, gy: 0 };
}
