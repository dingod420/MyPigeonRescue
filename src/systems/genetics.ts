import { BALANCE, healDurationMs } from '../data/balance';
import { ACTIVITY_IDS, ATTITUDE_IDS, MORPH_FEATURES, RECESSIVE_MORPHS, favoriteFoodForMorph, pickRandom, rollWeightGrams } from '../data/breeds';
import { getCatalogItem } from '../data/catalog';
import { clamp, createBird, nextUid, roomBirdCount, roomCapacity } from '../state/factories';
import { cellCenter, hideoutSpots, itemWorldCenter, spanCenter } from '../state/grid';
import type { BreedFeatureId, Nest, Pigeon, RoomState, RoomZoneId, SaveState } from '../state/types';
import { homeRoomOfBird, isQuarantined } from './contagion';
import { isOppositeSex } from './sex';

export type GeneticsEvent =
  | { type: 'bonded'; birdAId: string; birdBId: string; nameA: string; nameB: string }
  | { type: 'nestBuilt'; nestId: string; roomId: RoomZoneId; parentAId: string; parentBId: string; twigs: number; nameA: string; nameB: string }
  | { type: 'eggLaid'; nestId: string; roomId: RoomZoneId; parentAId: string; parentBId: string; nameA: string; nameB: string; motherId: string; motherName: string }
  | { type: 'feggSwapped'; nestId: string; roomId: RoomZoneId; birdIds: string[] }
  | { type: 'feggCooldownDone'; nestId: string; roomId: RoomZoneId }
  | { type: 'squabHatched'; nestId: string; roomId: RoomZoneId; birdId: string; name: string; crowded: boolean }
  | { type: 'stageChanged'; birdId: string; name: string; stage: 'fledgling' | 'adult'; wildLineage: boolean; roomId: RoomZoneId };

export function isDomesticLineage(bird: Pigeon): boolean {
  return (
    bird.origin === 'banded_domestic' ||
    bird.origin === 'mystery_crate' ||
    bird.origin === 'hatched_domestic' ||
    bird.origin === 'event_release' ||
    bird.hasRescueLegBand === true
  );
}

export function isHealthyAdultForBonding(bird: Pigeon): boolean {
  return (
    bird.lifeStage === 'adult' &&
    !bird.isContagious &&
    bird.health >= 80 &&
    bird.treatmentStage <= 0 &&
    !bird.pendingTriage &&
    bird.roomId !== 'city' &&
    !isQuarantined(bird) &&
    (bird.ailment === 'none' || bird.ailment === 'banded_lost')
  );
}

/** All known ancestors of a bird (parents + older lineage) for the cozy genderless pairing rules. */
function ancestryOf(bird: Pigeon): Set<string> {
  const ids = new Set<string>(bird.lineageIds ?? []);
  if (bird.parentIds) {
    ids.add(bird.parentIds[0]);
    ids.add(bird.parentIds[1]);
  }
  return ids;
}

/** Cozy genderless pairs: any two adults may bond, except parent/child and siblings. */
export function areRelated(a: Pigeon, b: Pigeon): boolean {
  if (a.id === b.id) return true;
  const ancA = ancestryOf(a);
  const ancB = ancestryOf(b);
  if (ancA.has(b.id) || ancB.has(a.id)) return true;
  if (a.parentIds && b.parentIds && a.parentIds.some((p) => b.parentIds!.includes(p))) return true;
  for (const id of ancA) if (ancB.has(id) && a.parentIds?.includes(id) && b.parentIds?.includes(id)) return true;
  return false;
}

export function getBondedMate(save: SaveState, bird: Pigeon): Pigeon | null {
  if (!bird.isBondedMate || !bird.bondTargetId) return null;
  const mate = save.birds.find((b) => b.id === bird.bondTargetId);
  // v1.17: only a mutual bond counts as a pair.
  if (!mate || !mate.isBondedMate || mate.bondTargetId !== bird.id) return null;
  return mate;
}

/** True when the bird itself can go back to the wild: wild lineage, no rescue band, no permanent disability. */
export function isWildFeral(bird: Pigeon): boolean {
  return (bird.origin === 'wild' || bird.origin === 'hatched_wild') && !bird.hasRescueLegBand && !isDomesticLineage(bird);
}

/** True when the bird itself is a Sanctuary Resident, not counting a bond. */
export function ownSanctuaryResident(bird: Pigeon): boolean {
  return !isWildFeral(bird) || bird.hasPermanentDisability;
}

/**
 * v1.17: a Sanctuary Resident, or a healthy wild feral bonded to one.
 * Pigeons pair for life, so a bird bonded to a resident stays with its mate.
 */
export function isSanctuaryResident(save: SaveState, bird: Pigeon): boolean {
  if (ownSanctuaryResident(bird)) return true;
  const mate = getBondedMate(save, bird);
  return !!mate && ownSanctuaryResident(mate);
}

/** A nest where this bird is a parent actively raising a squab or fledgling. */
export function isParentRaisingYoung(save: SaveState, birdId: string): Nest | null {
  for (const room of Object.values(save.rooms)) {
    for (const nest of room.nests) {
      // v1.51: the parent lock covers the fledgling stage too: a fledgling only grows inside its nest.
      if ((nest.eggState === 'squab' || nest.eggState === 'fledgling') && (nest.parentAId === birdId || nest.parentBId === birdId)) {
        return nest;
      }
    }
  }
  return null;
}

/**
 * v1.51: remove nests tied to birds that leave the sanctuary. If a nest still holds a youngster
 * that stays, the nest stays too with the leaving parent's slot cleared, so the squab or fledgling
 * can finish growing instead of being stuck in the nest forever.
 * v1.54: the staying parent is no longer copied into both slots (that left a fake pair on the
 * nest that kept the hideout blocked after the youngster grew up).
 */
export function detachLeavingParentsFromNests(save: SaveState, leaveIds: Set<string>): void {
  for (const room of Object.values(save.rooms)) {
    room.nests = room.nests.filter((n) => {
      const aLeaves = !!n.parentAId && leaveIds.has(n.parentAId);
      const bLeaves = !!n.parentBId && leaveIds.has(n.parentBId);
      if (!aLeaves && !bLeaves) return true;
      if (n.youngBirdId && !leaveIds.has(n.youngBirdId)) {
        if (aLeaves) n.parentAId = '';
        if (bLeaves) n.parentBId = '';
        return true;
      }
      return false;
    });
  }
}

export function nestWorldCenter(nest: Nest): [number, number] {
  return [cellCenter(nest.x), cellCenter(nest.y)];
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/** Pair bonding: two healthy adults lingering near the same hideout/nest build the hidden Bond Meter. */
export function tickBonding(
  save: SaveState,
  activeRoomId: RoomZoneId,
  dtSec: number,
  active: boolean,
): GeneticsEvent[] {
  const events: GeneticsEvent[] = [];
  if (!active || dtSec <= 0) return events;
  const room = save.rooms[activeRoomId];
  if (!room) return events;
  const candidates = save.birds.filter((b) => b.roomId === activeRoomId && !b.isBondedMate && isHealthyAdultForBonding(b));
  // v1.51: a courting target clears when the pair can no longer court together (one moved room,
  // fell ill, left, or is bonded elsewhere), so the bird is free to bond with someone new.
  // This runs before the hideout / two-bird checks, so a lone bird in a bare room still clears.
  const candidateIds = new Set(candidates.map((b) => b.id));
  for (const bird of save.birds) {
    if (bird.roomId !== activeRoomId || bird.isBondedMate || !bird.bondTargetId) continue;
    if (candidateIds.has(bird.id) && candidateIds.has(bird.bondTargetId) && bird.bondTargetId !== bird.id) continue;
    bird.bondTargetId = null;
    bird.bondScore = 0;
  }
  if (candidates.length < 2) return events;
  const spots = hideoutSpots(room);
  if (spots.length === 0) return events;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      if (a.bondTargetId && a.bondTargetId !== b.id) continue;
      if (b.bondTargetId && b.bondTargetId !== a.id) continue;
      if (a.isBondedMate || b.isBondedMate) continue;
      if (areRelated(a, b)) continue; // no parent/child or sibling pairs
      const ax = a.pos[0], az = a.pos[2], bx = b.pos[0], bz = b.pos[2];
      if (dist2(ax, az, bx, bz) > 2.9) continue;
      const nearSameHideout = spots.some((s) => dist2(ax, az, s.x, s.z) <= 2.6 && dist2(bx, bz, s.x, s.z) <= 2.6);
      if (!nearSameHideout) continue;
      a.bondTargetId = b.id;
      b.bondTargetId = a.id;
      const homebodyBonus = a.attitude === 'homebody' || b.attitude === 'homebody' ? 1.15 : 1;
      const newScore = clamp(Math.max(a.bondScore, b.bondScore) + BALANCE.BOND_GAIN_PER_SEC_NEAR_NEST * dtSec * homebodyBonus, 0, BALANCE.BOND_MAX);
      a.bondScore = newScore;
      b.bondScore = newScore;
      if (newScore >= BALANCE.BOND_MAX) {
        a.isBondedMate = true;
        b.isBondedMate = true;
        a.bondTargetId = b.id;
        b.bondTargetId = a.id;
        events.push({ type: 'bonded', birdAId: a.id, birdBId: b.id, nameA: a.name, nameB: b.name });
      }
    }
  }
  return events;
}

export function layChanceForNest(nest: Nest): number {
  // Twig bundles visibly build the mound and raise the egg-lay chance for bonded pairs.
  const extra = Math.min(6, Math.max(0, nest.twigs)) * 0.08;
  return Math.min(0.72, 0.22 + extra);
}

/** Create a nest for a bonded pair. Only bonded mates may have a nest. */
export function createNestForPair(
  save: SaveState,
  roomId: RoomZoneId,
  parentAId: string,
  parentBId: string,
  x: number,
  y: number,
): Nest {
  const a = save.birds.find((b) => b.id === parentAId);
  const b = save.birds.find((b) => b.id === parentBId);
  const room = save.rooms[roomId];
  if (!a || !b || !room) throw new Error('Nest needs two parents and a room.');
  if (!a.isBondedMate || !b.isBondedMate || a.bondTargetId !== b.id || b.bondTargetId !== a.id) {
    throw new Error('Only bonded pairs can build a nest.');
  }
  const nest: Nest = {
    id: nextUid(save, 'nest'),
    roomId,
    x: clamp(Math.round(x), 0, 9),
    y: clamp(Math.round(y), 0, 9),
    parentAId,
    parentBId,
    twigs: 0,
    eggState: 'building',
    eggTimerSec: 0,
    feggCooldownSec: 0,
    feggShortcutAtMs: null,
    youngBirdId: null,
    fEggSessionId: save.sessionCounter,
    lastProgressSec: 0,
    activeSessionDone: true,
  };
  room.nests.push(nest);
  return nest;
}

export function findNestForPair(room: RoomState, aId: string, bId: string): Nest | null {
  return (
    room.nests.find(
      (n) => (n.parentAId === aId && n.parentBId === bId) || (n.parentAId === bId && n.parentBId === aId),
    ) ?? null
  );
}

/** Find a hideout where both parents linger, then create their courting nest there. */
export function ensureCourtingNestForPair(save: SaveState, room: RoomState, a: Pigeon, b: Pigeon): Nest | null {
  const existing = findNestForPair(room, a.id, b.id);
  if (existing) return existing;
  // Max 1 active nest per hideout furniture piece (two pairs never stack eggs on the same box).
  const spots = hideoutSpots(room).filter((s) => s.activity !== 'nest' && !(s.uid && room.nests.some((n) => n.furnitureUid === s.uid)));
  let chosen: { x: number; y: number; z: number; uid?: string } | null = null;
  let best = Infinity;
  for (const s of spots) {
    const da = dist2(a.pos[0], a.pos[2], s.x, s.z);
    const db = dist2(b.pos[0], b.pos[2], s.x, s.z);
    const score = Math.max(da, db);
    if (score <= 2.8 && score < best) {
      best = score;
      chosen = s;
    }
  }
  if (!chosen) return null;
  const tx = clamp(Math.floor(chosen.x + 4.5), 0, 9);
  const ty = clamp(Math.floor(chosen.z + 4.5), 0, 9);
  const nest = createNestForPair(save, room.id, a.id, b.id, tx, ty);
  nest.furnitureUid = chosen.uid ?? null;
  // Put the mound slightly in front of the hideout center so it reads clearly in 3D.
  const [hx, hz] = hideoutFurnitureCenter(room, chosen.uid);
  if (hx != null && hz != null) {
    // Keep grid tile but mark visual center through the hideout tile (mound is drawn offset visually in roomScene).
  }
  return nest;
}

function hideoutFurnitureCenter(room: RoomState, uid?: string): [number | null, number | null] {
  if (!uid) return [null, null];
  const item = room.furniture.find((f) => f.uid === uid);
  if (!item) return [null, null];
  const [x, z] = itemWorldCenter(item);
  return [x, z];
}

/** Deposit one carried twig from a loose prop into this bird's pair nest. */
export function depositTwigAtNest(
  save: SaveState,
  roomId: RoomZoneId,
  birdId: string,
): { ok: boolean; nest?: Nest; complete?: boolean; created?: boolean; message?: string } {
  const room = save.rooms[roomId];
  const bird = save.birds.find((b) => b.id === birdId);
  if (!room || !bird) return { ok: false, message: 'Bird not found.' };
  if (!bird.isBondedMate || !bird.bondTargetId) return { ok: false, message: 'Only bonded pairs build nests.' };
  const mate = save.birds.find((b) => b.id === bird.bondTargetId);
  if (!mate || mate.roomId !== roomId || mate.homeRoomId !== roomId) return { ok: false, message: 'This bird’s mate is not in the room.' };
  // v1.16: only a male and a female pair builds a nest; same-sex pairs stay companions.
  if (!isOppositeSex(bird, mate)) return { ok: false, message: 'This pair will not build a nest.' };
  if (!isHealthyAdultForBonding(bird) || !isHealthyAdultForBonding(mate)) return { ok: false, message: 'The pair is resting and cannot build right now.' };
  let nest = findNestForPair(room, bird.id, mate.id);
  let created = false;
  if (!nest) {
    nest = ensureCourtingNestForPair(save, room, bird, mate);
    if (!nest) return { ok: false, message: 'Place a hideout first so the pair has a nest spot.' };
    created = true;
  }
  const before = nest.twigs;
  nest.twigs = Math.min(8, nest.twigs + 1);
  return {
    ok: true,
    nest,
    created,
    complete: before < BALANCE.GENETICS.nestTwigsNeeded && nest.twigs >= BALANCE.GENETICS.nestTwigsNeeded,
    message: nest.twigs >= BALANCE.GENETICS.nestTwigsNeeded ? 'The nest mound is looking cozy! Egg chance raised.' : 'Twig added to the nest mound.',
  };
}

/** Genetics roll: 50% Parent A, 40% Parent B, 10% recessive surprise morph. */
/** v1.4: all fancy traits a bird shows: stored traits plus the trait of its own breed. */
export function birdBreedFeatures(bird: Pick<Pigeon, 'morph' | 'breedFeatures'>): BreedFeatureId[] {
  const out = new Set<BreedFeatureId>(bird.breedFeatures ?? []);
  const own = MORPH_FEATURES[bird.morph];
  if (own) out.add(own);
  return [...out];
}

/**
 * v1.4: mix fancy traits when two unrelated pairs hatch a chick.
 * The chick always shows its own breed trait. Each parent trait passes on its own at 30%.
 * Example: a Fantail x Frillback pair can hatch a chick with curled wings AND an upright tail fan.
 */
export function mixOffspringFeatures(
  parentA: Pick<Pigeon, 'morph' | 'breedFeatures'>,
  parentB: Pick<Pigeon, 'morph' | 'breedFeatures'>,
  childMorph: Pigeon['morph'],
  rng: () => number = Math.random,
): BreedFeatureId[] {
  const out = new Set<BreedFeatureId>();
  const own = MORPH_FEATURES[childMorph];
  if (own) out.add(own);
  const pool = [...new Set([...birdBreedFeatures(parentA), ...birdBreedFeatures(parentB)])];
  for (const feature of pool) {
    if (rng() < BALANCE.GENETICS.featureInheritChance) out.add(feature);
  }
  return [...out];
}

export function rollOffspringMorph(parentAMorph: Pigeon['morph'], parentBMorph: Pigeon['morph'], rng: () => number = Math.random): Pigeon['morph'] {
  const r = rng();
  if (r < BALANCE.GENETICS.morphParentA) return parentAMorph;
  if (r < BALANCE.GENETICS.morphParentA + BALANCE.GENETICS.morphParentB) return parentBMorph;
  return RECESSIVE_MORPHS[Math.min(RECESSIVE_MORPHS.length - 1, Math.floor(rng() * RECESSIVE_MORPHS.length))];
}

/** Swap an incubating egg for a fegg: 45m active cooldown or 3.5h wall-clock shortcut, plus a new session. */
export function swapEggForFegg(save: SaveState, nestId: string, nowMs: number): { ok: boolean; message: string; nest?: Nest } {
  for (const room of Object.values(save.rooms)) {
    const nest = room.nests.find((n) => n.id === nestId);
    if (!nest) continue;
    if (nest.eggState !== 'incubating') return { ok: false, message: 'There is no egg to swap here right now.' };
    nest.eggState = 'fegg_cooldown';
    nest.eggTimerSec = 0;
    nest.feggCooldownSec = BALANCE.GENETICS.feggActiveSec;
    nest.feggShortcutAtMs = nowMs + BALANCE.GENETICS.feggShortcutMs;
    nest.fEggSessionId = save.sessionCounter;
    nest.activeSessionDone = false;
    nest.lastProgressSec = 0;
    const parents = [nest.parentAId, nest.parentBId];
    return { ok: true, message: 'Egg swapped for a fegg! The pair sits happily on their fegg. No squab will hatch.', nest };
  }
  return { ok: false, message: 'Nest not found.' };
}

function hatchSquab(save: SaveState, room: RoomState, nest: Nest, rng: () => number, events: GeneticsEvent[]): void {
  const a = save.birds.find((b) => b.id === nest.parentAId);
  const b = save.birds.find((b) => b.id === nest.parentBId);
  if (!a || !b) {
    nest.eggState = 'fegg_cooldown';
    nest.feggCooldownSec = BALANCE.GENETICS.feggActiveSec;
    nest.feggShortcutAtMs = null;
    nest.fEggSessionId = save.sessionCounter - 1;
    nest.activeSessionDone = true;
    return;
  }
  const wildLineage = !isDomesticLineage(a) && !isDomesticLineage(b);
  const morph = rollOffspringMorph(a.morph, b.morph, rng);
  const features = mixOffspringFeatures(a, b, morph, rng);
  const [nx, nz] = nestWorldCenter(nest);
  const countBefore = roomBirdCount(save, room.id);
  const young = createBird(
    save,
    {
      roomId: room.id,
      homeRoomId: room.id,
      origin: wildLineage ? 'hatched_wild' : 'hatched_domestic',
      morph,
      lifeStage: 'squab',
      weightGrams: Math.round(((a.weightGrams + b.weightGrams) / 2)),
      hasRescueLegBand: false,
      idBandColor: null,
      health: 100,
      happiness: 90,
      trust: 24,
      pos: [clamp(nx + 0.2, -4.2, 4.2), 0, clamp(nz + 0.35, -4.2, 4.2)],
      stageProgressSec: 0,
      personalityRolled: false,
    },
    rng,
  );
  young.breedFeatures = features; // v1.4: mixed fancy traits from both parents
  // Cozy genderless lineage: remember both parents and all ancestors so relatives never bond.
  young.parentIds = [a.id, b.id];
  young.lineageIds = [...new Set([a.id, b.id, ...(a.lineageIds ?? []), ...(b.lineageIds ?? []), ...(a.parentIds ?? []), ...(b.parentIds ?? [])])];
  save.birds.push(young);
  save.hatchedCount += 1;
  nest.eggTimerSec = 0;
  nest.eggState = 'squab';
  nest.youngBirdId = young.id;
  const hatchCap = roomCapacity(save, room.id);
  const crowded = roomBirdCount(save, room.id) > hatchCap || countBefore >= hatchCap;
  events.push({ type: 'squabHatched', nestId: nest.id, roomId: room.id, birdId: young.id, name: young.name, crowded });
}

/**
 * Active-play nest / genetics tick.
 * Wall-clock shortcut for feggs is honored even when active=false; every other timer, hatching step,
 * bonding/nest progress and egg lay chance requires active=true.
 */
export function tickNests(
  save: SaveState,
  activeRoomId: RoomZoneId,
  dtSec: number,
  active: boolean,
  rng: () => number = Math.random,
  nowMs: number = Date.now(),
): GeneticsEvent[] {
  const events: GeneticsEvent[] = [];

  // Wall-clock fegg shortcut (always safe to apply; it only acts when the 3.5h wall clock passes).
  for (const room of Object.values(save.rooms)) {
    for (const nest of room.nests) {
      if (nest.feggShortcutAtMs != null && nowMs >= nest.feggShortcutAtMs) {
        nest.feggCooldownSec = 0;
        nest.feggShortcutAtMs = null;
      }
      if (save.sessionCounter > nest.fEggSessionId && !nest.activeSessionDone) nest.activeSessionDone = true;
    }
  }
  if (!active || dtSec <= 0) return events;

  // Make courting nests for bonded pairs lingering near a hideout in the active room.
  const activeRoom = save.rooms[activeRoomId];
  if (activeRoom) {
    const bonded = save.birds.filter((b) => b.roomId === activeRoomId && b.isBondedMate && b.bondTargetId && isHealthyAdultForBonding(b));
    for (const a of bonded) {
      const b = bonded.find((x) => x.id === a.bondTargetId);
      if (!b || a.id > b.id) continue;
      if (!isOppositeSex(a, b)) continue; // v1.16: only a male + female pair builds a nest
      const before = activeRoom.nests.length;
      const nest = ensureCourtingNestForPair(save, activeRoom, a, b);
      if (nest && activeRoom.nests.length > before) {
        events.push({ type: 'nestBuilt', nestId: nest.id, roomId: activeRoomId, parentAId: a.id, parentBId: b.id, twigs: nest.twigs, nameA: a.name, nameB: b.name });
      }
    }
  }

  for (const room of Object.values(save.rooms)) {
    for (const nest of [...room.nests]) {
      const a = nest.parentAId ? save.birds.find((b) => b.id === nest.parentAId) : undefined;
      const b = nest.parentBId ? save.birds.find((b) => b.id === nest.parentBId) : undefined;
      const mateOk = !!a && !!b && a.isBondedMate && b.isBondedMate && a.bondTargetId === b.id && b.bondTargetId === a.id;

      // v1.54: a building nest with no valid pair (a parent left, or the pair split) is retired so its
      // hideout is free again. Nests that still hold an egg or a youngster are handled by the states below.
      if (nest.eggState === 'building' && !mateOk) {
        room.nests = room.nests.filter((n) => n !== nest);
        continue;
      }

      // Cooldown completion -> back to building (pair can lay again when lingering).
      if (nest.eggState === 'fegg_cooldown') {
        if (nest.feggShortcutAtMs != null && nowMs >= nest.feggShortcutAtMs) {
          nest.feggCooldownSec = 0;
          nest.feggShortcutAtMs = null;
        }
        if (save.sessionCounter > nest.fEggSessionId) nest.activeSessionDone = true;
        if (nest.feggCooldownSec > 0) nest.feggCooldownSec = Math.max(0, nest.feggCooldownSec - dtSec);
        if (nest.feggCooldownUntilMs == null) nest.feggCooldownUntilMs = nowMs + Math.max(0, nest.feggCooldownSec) * 1000;
        const feggTimeUp = nowMs >= nest.feggCooldownUntilMs;
        if (feggTimeUp || (nest.feggCooldownSec <= 0 && nest.activeSessionDone)) {
          nest.eggState = 'building';
          nest.feggCooldownUntilMs = null;
          nest.feggShortcutAtMs = null;
          nest.lastProgressSec = 0;
          events.push({ type: 'feggCooldownDone', nestId: nest.id, roomId: room.id });
        }
        continue;
      }

      if (nest.eggState === 'building') {
        if (room.id !== activeRoomId || !mateOk || !a || !b) continue;
        if (!isHealthyAdultForBonding(a) || !isHealthyAdultForBonding(b)) continue;
        if (a.roomId !== room.id || b.roomId !== room.id) continue;
        // v1.16: only a female with a male partner can lay an egg.
        if (!isOppositeSex(a, b)) continue;
        const [nx, nz] = nestWorldCenter(nest);
        const nearA = dist2(a.pos[0], a.pos[2], nx, nz) <= 2.8;
        const nearB = dist2(b.pos[0], b.pos[2], nx, nz) <= 2.8;
        if (!nearA || !nearB) continue;
        nest.lastProgressSec += dtSec;
        let guard = 0;
        while (nest.lastProgressSec >= BALANCE.GENETICS.layCheckIntervalSec && guard < 12) {
          guard++;
          nest.lastProgressSec -= BALANCE.GENETICS.layCheckIntervalSec;
          const chance = layChanceForNest(nest) * (a.attitude === 'homebody' || b.attitude === 'homebody' ? 1.15 : 1);
          if (rng() < chance) {
            nest.eggState = 'incubating';
            nest.eggTimerSec = BALANCE.GENETICS.eggSec;
            nest.gritBoosted = false;
            nest.lastProgressSec = 0;
            // v1.16: an egg reveals the layer as female, even without a DNA test.
            const mother = a.sex === 'female' ? a : b;
            mother.sexKnown = true;
            mother.dnaTestAtMs = null;
            events.push({ type: 'eggLaid', nestId: nest.id, roomId: room.id, parentAId: a.id, parentBId: b.id, nameA: a.name, nameB: b.name, motherId: mother.id, motherName: mother.name });
            break;
          }
        }
        continue;
      }

      if (nest.eggState === 'incubating') {
        nest.eggTimerSec = Math.max(0, nest.eggTimerSec - dtSec);
        if (nest.eggTimerSec <= 0) hatchSquab(save, room, nest, rng, events);
        continue;
      }

      if (nest.eggState === 'squab' || nest.eggState === 'fledgling') {
        let young = save.birds.find((x) => x.id === nest.youngBirdId);
        // Zero-death coziness: a squab's growth pauses (never declines) while bowls are empty.
        if (young && nest.eggState === 'squab') {
          const seedOk = room.bowls.some((b) => b.kind === 'seed' && !b.flagged && b.fill > 0.05);
          const waterOk = room.bowls.some((b) => b.kind === 'water' && !b.flagged && b.fill > 0.05);
          if (!seedOk || !waterOk) continue;
        }
        if (!young) {
          // Defensive recovery: never delete anything, just end the nest cycle cleanly.
          nest.youngBirdId = null;
          nest.eggState = 'fegg_cooldown';
          nest.feggCooldownSec = BALANCE.GENETICS.feggActiveSec;
          nest.feggShortcutAtMs = nowMs + BALANCE.GENETICS.feggShortcutMs;
          nest.fEggSessionId = save.sessionCounter;
          nest.activeSessionDone = false;
          continue;
        }
        young.stageProgressSec += dtSec;
        if (nest.eggState === 'squab') {
          young.roomId = room.id;
          if (young.stageProgressSec >= BALANCE.GENETICS.squabSec) {
            young.lifeStage = 'fledgling';
            young.stageProgressSec = 0;
            nest.eggState = 'fledgling';
            events.push({ type: 'stageChanged', birdId: young.id, name: young.name, stage: 'fledgling', wildLineage: !isDomesticLineage(young), roomId: room.id });
          }
        } else if (nest.eggState === 'fledgling') {
          if (young.stageProgressSec >= BALANCE.GENETICS.fledglingSec) {
            young.lifeStage = 'adult';
            young.stageProgressSec = 0;
            young.weightGrams = rollWeightGrams(young.morph, rng);
            young.attitude = pickRandom(ATTITUDE_IDS, rng);
            young.favFood = favoriteFoodForMorph(young.morph, rng);
            young.favActivity = pickRandom(ACTIVITY_IDS, rng);
            young.health = 100;
            young.personalityRolled = true;
            const wildLineage = !isDomesticLineage(young);
            nest.youngBirdId = null;
            nest.eggState = 'fegg_cooldown';
            nest.eggTimerSec = 0;
            nest.feggCooldownSec = BALANCE.GENETICS.feggActiveSec;
            nest.feggShortcutAtMs = nowMs + BALANCE.GENETICS.feggShortcutMs;
            nest.fEggSessionId = save.sessionCounter;
            nest.activeSessionDone = false;
            nest.lastProgressSec = 0;
            events.push({ type: 'stageChanged', birdId: young.id, name: young.name, stage: 'adult', wildLineage, roomId: room.id });
          }
        }
      }
    }
  }

  return events;
}

// ---- Room moves with "Bring [Mate] along too?" -------------------------------------

/** v1.3: newly cleared or returned birds settle in for a short cozy window. */
export function isSettlingIn(bird: { settlingUntilMs?: number }, nowMs: number): boolean {
  return typeof bird.settlingUntilMs === 'number' && nowMs < bird.settlingUntilMs;
}

export interface MoveCheck {
  ok: boolean;
  reason?: string;
  needsMateConfirm: boolean;
  mateId?: string;
  mateName?: string;
  targetRoomId: RoomZoneId;
}

/**
 * v1.48: Health counts as full when it rounds to 100%. Health drifts by tiny fractions each tick
 * (for example the moment a bowl runs low), so a raw `health >= 100` check hid the Release button
 * while the bird card showed 99%. Release, adoption, the aviary and the HUD hint share this rule.
 */
export function isHealthFull(health: number): boolean {
  return Math.round(health) >= 100;
}

export function canMoveBirdToRoom(save: SaveState, birdId: string, targetRoomId: RoomZoneId): MoveCheck {
  const bird = save.birds.find((b) => b.id === birdId);
  const base: MoveCheck = { ok: false, needsMateConfirm: false, targetRoomId };
  if (!bird) return { ...base, reason: 'Bird not found.' };
  // Parent lock is checked first: raising parents stay in their current room no matter what else is locked.
  if (isParentRaisingYoung(save, birdId)) return { ...base, reason: BALANCE.GENETICS.parentLockMessage };
  if (targetRoomId === 'room_2' && !save.room2Unlocked) return { ...base, reason: 'Rescue Room 2 is not unlocked yet.' };
  if (targetRoomId === 'aviary_1') {
    // Wave 3: the aviary is a sunny retirement home for healthy grown-up sanctuary residents.
    if (!save.aviaryUnlocked) return { ...base, reason: 'The Outdoor Aviary is not unlocked yet.' };
    if (bird.lifeStage !== 'adult') return { ...base, reason: `${bird.name} must be a grown adult to move into the aviary.` };
    if (!isHealthFull(bird.health) || bird.ailment !== 'none' || bird.healCompleteAtMs != null || bird.treatmentStage > 0 || bird.wrapStyleId != null) {
      return { ...base, reason: `${bird.name} must be healthy and finish all treatment before moving into the aviary.` };
    }
  }
  if (bird.pendingTriage) return { ...base, reason: 'Finish Care Bench intake first.' };
  if (bird.isContagious) return { ...base, reason: 'Contagious birds must finish their water course in quarantine first.' };
  const currentHome = homeRoomOfBird(save, bird);
  // Parents cannot move away while an egg is incubating in the current room.
  if (currentHome) {
    const incubating = save.rooms[currentHome]?.nests.find(
      (n) => n.eggState === 'incubating' && (n.parentAId === birdId || n.parentBId === birdId),
    );
    if (incubating) return { ...base, reason: 'An egg is incubating here. Swap it for a fegg before moving.' };
  }
  if (currentHome === targetRoomId && !isQuarantined(bird)) return { ...base, reason: `${bird.name} is already in this room.` };
  const targetCap = roomCapacity(save, targetRoomId);
  if (roomBirdCount(save, targetRoomId) >= targetCap) {
    return { ...base, reason: `${save.rooms[targetRoomId].name} is full (${roomBirdCount(save, targetRoomId)}/${targetCap}). Release a wild bird or buy a Room Expansion in the Store to add slots.` };
  }
  // Never move birds into a room without bowls: place the free starter bowls first.
  const targetRoom = save.rooms[targetRoomId];
  const hasSeedBowl = targetRoom?.bowls.some((b) => b.kind === 'seed');
  const hasWaterBowl = targetRoom?.bowls.some((b) => b.kind === 'water');
  if (!hasSeedBowl || !hasWaterBowl) {
    return { ...base, reason: `${targetRoom?.name ?? 'That room'} needs a seed bowl and a water bowl before birds can move in. Place the free starter bowls from the Toy Bin first.` };
  }

  const check: MoveCheck = { ok: true, needsMateConfirm: false, targetRoomId };
  if (bird.isBondedMate && bird.bondTargetId) {
    const mate = save.birds.find((b) => b.id === bird.bondTargetId);
    if (mate && mate.roomId !== targetRoomId && !mate.isContagious && !isQuarantined(mate)) {
      check.needsMateConfirm = true;
      check.mateId = mate.id;
      check.mateName = mate.name;
    }
  }
  return check;
}

export function moveBirdToRoom(save: SaveState, birdId: string, targetRoomId: RoomZoneId, bringMate = false): { ok: boolean; movedIds: string[]; message: string } {
  const check = canMoveBirdToRoom(save, birdId, targetRoomId);
  if (!check.ok) return { ok: false, movedIds: [], message: check.reason ?? 'Cannot move that bird.' };
  const bird = save.birds.find((b) => b.id === birdId)!;
  const mate = check.mateId ? save.birds.find((b) => b.id === check.mateId) : null;
  const moves: Pigeon[] = [bird];
  if (bringMate && mate && check.needsMateConfirm) {
    const extraSlots = roomBirdCount(save, targetRoomId) + 1;
    if (extraSlots > roomCapacity(save, targetRoomId)) {
      return { ok: false, movedIds: [], message: `${save.rooms[targetRoomId].name} only has room for ${bird.name} right now.` };
    }
    moves.push(mate);
  }
  for (const b of moves) {
    b.roomId = targetRoomId;
    b.homeRoomId = targetRoomId;
    b.qRoomId = undefined;
    b.pos = [(Math.random() - 0.5) * 5, 0, -1 + (Math.random() - 0.5) * 3];
  }
  const names = moves.map((m) => m.name).join(' and ');
  return { ok: true, movedIds: moves.map((m) => m.id), message: `${names} moved to ${save.rooms[targetRoomId].name}.` };
}

// ---- Release eligibility ------------------------------------------------------------

export type ReleaseGateReason =
  | 'not_found'
  | 'not_adult'
  | 'not_in_room'
  | 'domestic'
  | 'health'
  | 'disability'
  | 'contagious'
  | 'treatment'
  | 'wraps'
  | 'parent'
  // v1.17: pigeons pair for life, so a bond decides who may leave.
  | 'bonded' // bonded to a Sanctuary Resident: this bird stays with its mate
  | 'mate_not_ready'; // bonded to a wild feral: both must be ready to fly free together

export interface ReleaseEligibility {
  eligible: boolean;
  reasons: ReleaseGateReason[];
  highCare: boolean;
  wildLineage: boolean;
  // v1.17: bonded pair info
  mateId: string | null;
  mateName: string | null;
  /** The mate is a Sanctuary Resident: this bird stays with its mate. */
  mateStays: boolean;
  /** Both are healthy wild ferals and ready: release both together. */
  pairReady: boolean;
}

/** The five basic release gates for a bird on its own (no bond rules). */
function coreReleaseReasons(save: SaveState, bird: Pigeon): ReleaseGateReason[] {
  const reasons: ReleaseGateReason[] = [];
  // Gate 1: wild lineage / origin
  if (!isWildFeral(bird)) reasons.push('domestic');
  // Gate 2: 100% health inside the Rescue Room, no wraps / active treatment
  if (bird.lifeStage !== 'adult') reasons.push('not_adult');
  const inRescueRoom = bird.roomId === 'room_1' || bird.roomId === 'room_2';
  if (!inRescueRoom || bird.pendingTriage) reasons.push('not_in_room');
  if (!isHealthFull(bird.health) || bird.ailment !== 'none' || bird.healCompleteAtMs != null) reasons.push('health');
  if (bird.treatmentStage > 0 || bird.pendingTriage) reasons.push('treatment');
  if (bird.wrapStyleId != null) reasons.push('wraps');
  // Gate 3: no permanent disability
  if (bird.hasPermanentDisability) reasons.push('disability');
  // Gate 4: not contagious
  if (bird.isContagious) reasons.push('contagious');
  // Gate 5: not actively raising a squab or fledgling
  if (isParentRaisingYoung(save, bird.id)) reasons.push('parent');
  return reasons;
}

/**
 * All FIVE basic gates must pass, plus the v1.17 bond rule:
 *  1. Wild feral origin (or matured wild-lineage fledgling), not banded / mystery crate / domestic.
 *  2. 100% Health inside a Rescue Room, all wraps unwrapped and no unfinished treatment.
 *  3. hasPermanentDisability === false.
 *  4. isContagious === false.
 *  5. Not currently raising a squab/fledgling.
 *  6. Bond: a bird bonded to a Sanctuary Resident stays with its mate; two wild ferals fly free together.
 */
export function releaseEligibility(save: SaveState, birdId: string): ReleaseEligibility {
  const bird = save.birds.find((b) => b.id === birdId);
  if (!bird) return { eligible: false, reasons: ['not_found'], highCare: false, wildLineage: false, mateId: null, mateName: null, mateStays: false, pairReady: false };
  const reasons: ReleaseGateReason[] = [];
  const wildLineage = isWildFeral(bird);
  const mate = getBondedMate(save, bird);
  const mateId = mate?.id ?? null;
  const mateName = mate?.name ?? null;
  const mateStays = !!mate && ownSanctuaryResident(mate);

  // Testing god mode: every bird can be released, whatever its health or origin.
  if (save.settings?.godMode) {
    const highCare = bird.happiness >= BALANCE.HIGH_CARE.happiness && bird.trust >= BALANCE.HIGH_CARE.trust;
    return { eligible: true, reasons: [], highCare, wildLineage, mateId, mateName, mateStays, pairReady: false };
  }

  reasons.push(...coreReleaseReasons(save, bird));

  // v1.17 bond gate: pigeons pair for life.
  let pairReady = false;
  if (mate) {
    if (mateStays) {
      // Healthy wild feral bonded to a Sanctuary Resident: it stays with its mate.
      reasons.push('bonded');
    } else if (reasons.length === 0) {
      // Two wild ferals: both must be ready, then they fly free together.
      if (coreReleaseReasons(save, mate).length === 0) pairReady = true;
      else reasons.push('mate_not_ready');
    }
  }

  // High-Care requires BOTH high Happiness and Trust 40+ (wild intake birds start at Happiness 35-45, Trust 0-10).
  const highCare = bird.happiness >= BALANCE.HIGH_CARE.happiness && bird.trust >= BALANCE.HIGH_CARE.trust;
  return { eligible: reasons.length === 0, reasons, highCare, wildLineage, mateId, mateName, mateStays, pairReady };
}

export function releaseBlockedMessage(reasons: ReleaseGateReason[], ctx?: { birdName?: string; mateName?: string | null }): string {
  const first = reasons[0];
  const who = ctx?.birdName ?? 'This bird';
  const mate = ctx?.mateName ?? 'its mate';
  switch (first) {
    case 'domestic': return 'Lost domestics and domestic-lineage birds are Sanctuary Residents forever.';
    case 'not_adult': return 'This youngster is not ready to leave the nest yet.';
    case 'not_in_room': return 'Bring this bird into a Rescue Room first.';
    case 'health': return 'Health must be 100% before release.';
    case 'treatment': return 'Finish the current treatment and final check-in first.';
    case 'wraps': return 'Unwrap day comes before release day.';
    case 'disability': return 'This bird has a permanent disability and stays as a Sanctuary Resident.';
    case 'contagious': return 'A contagious bird cannot be released. Finish the water course first.';
    case 'parent': return BALANCE.GENETICS.parentLockMessage;
    case 'bonded': return `Bonded to ${mate}. Pigeons pair for life, so ${who} stays with its mate as a Sanctuary Resident.`;
    case 'mate_not_ready': return `Bonded to ${mate}. Both mates must be 100% healthy and ready before they fly free together, so ${who} waits for its mate.`;
    default: return 'This bird cannot be released right now.';
  }
}

// ---- Sanctuary adoption (forever residents) ------------------------------------------

export type AdoptionGateReason = 'not_found' | 'not_adult' | 'not_in_room' | 'health' | 'treatment' | 'wraps' | 'contagious' | 'parent' | 'wild_releasable' | 'mate_not_ready';

export interface AdoptionEligibility {
  eligible: boolean;
  reasons: AdoptionGateReason[];
  bondedMateId: string | null;
  bondedMateName: string | null;
}

/**
 * Adoption is for Sanctuary Residents only: birds that cannot go back to the wild
 * (lost domestics, fancy crates, hatched domestics, or any bird with a permanent disability).
 * Healthy wild ferals use Release instead. Bonded pairs are adopted out together.
 */
export function adoptionEligibility(save: SaveState, birdId: string): AdoptionEligibility {
  const bird = save.birds.find((b) => b.id === birdId);
  if (!bird) return { eligible: false, reasons: ['not_found'], bondedMateId: null, bondedMateName: null };
  // Testing god mode: every bird can be adopted, and a bonded mate still leaves with it.
  if (save.settings?.godMode) {
    const mate = getBondedMate(save, bird);
    return { eligible: true, reasons: [], bondedMateId: mate?.id ?? null, bondedMateName: mate?.name ?? null };
  }
  const reasons: AdoptionGateReason[] = [];
  // v1.17: a healthy wild feral bonded to a Sanctuary Resident counts as a resident too, so the pair can be adopted together.
  const sanctuaryResident = isSanctuaryResident(save, bird);
  if (!sanctuaryResident) reasons.push('wild_releasable');
  if (bird.lifeStage !== 'adult') reasons.push('not_adult');
  const inHome = bird.roomId === 'room_1' || bird.roomId === 'room_2' || bird.roomId === 'aviary_1';
  if (!inHome || bird.pendingTriage) reasons.push('not_in_room');
  if (!isHealthFull(bird.health) || bird.ailment !== 'none' || bird.healCompleteAtMs != null) reasons.push('health');
  if (bird.treatmentStage > 0 || bird.pendingTriage) reasons.push('treatment');
  if (bird.wrapStyleId != null) reasons.push('wraps');
  if (bird.isContagious) reasons.push('contagious');
  if (isParentRaisingYoung(save, bird.id)) reasons.push('parent');
  let bondedMateId: string | null = null;
  let bondedMateName: string | null = null;
  const mate = getBondedMate(save, bird);
  if (mate) {
    bondedMateId = mate.id;
    bondedMateName = mate.name;
    const mateInHome = mate.roomId === 'room_1' || mate.roomId === 'room_2' || mate.roomId === 'aviary_1';
    const mateReady = mate.lifeStage === 'adult' && mateInHome && !mate.pendingTriage
      && isHealthFull(mate.health) && mate.ailment === 'none' && mate.healCompleteAtMs == null && mate.treatmentStage === 0
      && mate.wrapStyleId == null && !mate.isContagious && !isParentRaisingYoung(save, mate.id);
    // Both cards allow the pair when either bird is a Sanctuary Resident on its own.
    const mateIsResident = ownSanctuaryResident(mate) || ownSanctuaryResident(bird);
    if (!mateReady || !mateIsResident) reasons.push('mate_not_ready');
  }
  return { eligible: reasons.length === 0, reasons, bondedMateId, bondedMateName };
}

export function adoptionBlockedMessage(reasons: AdoptionGateReason[]): string {
  switch (reasons[0]) {
    case 'wild_releasable': return 'This bird is a healthy wild feral. Use Release to give it back the sky.';
    case 'not_adult': return 'This youngster is not ready for adoption yet.';
    case 'not_in_room': return 'Bring this bird into a Rescue Room or the Aviary first.';
    case 'health': return 'Health must be 100% before adoption.';
    case 'treatment': return 'Finish the current treatment and final check-in first.';
    case 'wraps': return 'Unwrap day comes before adoption day.';
    case 'contagious': return 'A contagious bird cannot be adopted until the water course ends.';
    case 'parent': return 'Parents raising a squab or fledgling stay until the youngster is grown.';
    case 'mate_not_ready': return 'Bonded birds are adopted together. The mate must be healthy and ready too, and also be a Sanctuary Resident.';
    default: return 'This bird cannot be adopted right now.';
  }
}

export type BirdCardExitChoice = 'release_locked' | 'adopt' | 'resident' | 'release' | 'blocked';

/**
 * v1.30: which exit action the bird card offers. The card and its tests share this one rule.
 * With God mode ON, healthy wild ferals keep their Release button so the First Play Guide
 * release step still works; God mode still offers adoption for residents and other birds.
 * v1.38: event-release and painted birds are permanent Sanctuary Residents (never released), but once
 * they are healthy a matched adopter family can still take them: the card shows Find an adopter, and
 * 'release_locked' is used only while adoption is not open yet.
 */
export function birdCardExitChoice(save: SaveState, bird: Pigeon): BirdCardExitChoice {
  const eventLocked = bird.origin === 'event_release' || bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted';
  const elig = releaseEligibility(save, bird.id);
  const adElig = adoptionEligibility(save, bird.id);
  const godWildRelease = !!save.settings?.godMode && elig.eligible && isWildFeral(bird) && !isSanctuaryResident(save, bird);
  if (adElig.eligible && !godWildRelease) return 'adopt';
  if (eventLocked) return 'release_locked';
  if (isSanctuaryResident(save, bird)) return 'resident';
  if (elig.eligible) return 'release';
  return 'blocked';
}

/** Helper for tests/UI: does the bird's recovery need a final bench check-in? */
export function needsFinalCheck(bird: Pigeon, nowMs: number): boolean {
  return (
    bird.treatmentStage > 0 &&
    bird.healCompleteAtMs != null &&
    bird.healCompleteAtMs <= nowMs &&
    (bird.ailment === 'stringfoot' || bird.ailment === 'wing_injury' || bird.ailment === 'leg_injury' || bird.ailment === 'open_wound' || bird.ailment === 'banded_lost' || bird.ailment === 'pmv_wobble' || bird.ailment === 'sour_crop' || bird.ailment === 'feather_mites' || bird.ailment === 'event_release_domestic' || bird.ailment === 'blow_dart' || bird.ailment === 'event_painted' || bird.ailment === 'partial_blind' || bird.ailment === 'blind' || bird.ailment === 'crop_blockage' || bird.ailment === 'hawk_attack' || bird.ailment === 'bullied_scalp')
  );
}

export function finalCheckDurationHint(bird: Pigeon): string {
  return healDurationMs(bird.ailment) > 0 ? 'Recovery timer complete — final check ready.' : 'Ready for a quick health check.';
}

export { spanCenter };
