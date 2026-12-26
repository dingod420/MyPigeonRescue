import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { createBird, roomBirdCount } from '../src/state/factories';
import type { SaveState } from '../src/state/types';
import { Store } from '../src/state/store';
import {
  canMoveBirdToRoom,
  createNestForPair,
  detachLeavingParentsFromNests,
  ensureCourtingNestForPair,
  isParentRaisingYoung,
  layChanceForNest,
  rollOffspringMorph,
  swapEggForFegg,
  tickBonding,
  tickNests,
} from '../src/systems/genetics';
import { MemoryStorage, freshSave, makeStore, seededRng, sequenceRng } from './helpers';

function makeBondedPair(save: SaveState) {
  const a = save.birds[0];
  a.pos = [-0.4, 0, -1.9];
  a.health = 100;
  a.ailment = 'none';
  const b = createBird(save, {
    roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Loaf', attitude: 'chill', favFood: 'basic_seed', favActivity: 'hideout',
    health: 100, happiness: 85, trust: 40, pos: [-0.1, 0, -1.85],
  }, seededRng(2));
  save.birds.push(b);
  a.bondTargetId = b.id;
  a.isBondedMate = true;
  a.bondScore = 100;
  b.bondTargetId = a.id;
  b.isBondedMate = true;
  b.bondScore = 100;
  // v1.16: only a male + female pair builds a nest and lays an egg.
  a.sex = 'female';
  b.sex = 'male';
  return { a, b };
}

describe('genetics.ts — bonding, nest gating, eggs and feggs', () => {
  it('only bonded pairs can have a nest; unbonded pairs throw and never lay', () => {
    const save = freshSave();
    const a = save.birds[0];
    const b = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Buddy' }, seededRng(1));
    save.birds.push(b);
    expect(() => createNestForPair(save, 'room_1', a.id, b.id, 5, 5)).toThrow(/bonded/i);
    // The failed call did not leave a nest behind, so no egg can ever appear for an unbonded pair.
    expect(save.rooms.room_1.nests).toHaveLength(0);
  });

  it('builds the hidden Bond Meter near a shared hideout and bonds at 100', () => {
    const save = freshSave();
    // Fresh save has one bird (Pebble). Add one compatible healthy adult near the starter cubby.
    const b = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Loaf', health: 100, happiness: 80, pos: [-0.25, 0, -1.75] }, seededRng(4));
    save.birds.push(b);
    save.birds[0].pos = [-0.1, 0, -1.7];
    let bondedEvent: any = null;
    for (let i = 0; i < 120 && !bondedEvent; i++) {
      const events = tickBonding(save, 'room_1', 0.5, true);
      bondedEvent = events.find((e) => e.type === 'bonded');
    }
    expect(bondedEvent).toBeTruthy();
    expect(save.birds[0].isBondedMate).toBe(true);
    expect(save.birds[0].bondTargetId).toBe(b.id);
    expect(b.isBondedMate).toBe(true);
    expect(b.bondTargetId).toBe(save.birds[0].id);
    expect(save.birds[0].bondScore).toBe(100);
  });

  it('bonding never ticks while app is hidden/offline', () => {
    const save = freshSave();
    const b = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Loaf', health: 100, pos: [-0.25, 0, -1.75] }, seededRng(4));
    save.birds.push(b);
    save.birds[0].pos = [-0.1, 0, -1.7];
    const before = save.birds[0].bondScore;
    for (let i = 0; i < 200; i++) tickBonding(save, 'room_1', 1, false);
    expect(save.birds[0].bondScore).toBe(before);
    expect(save.birds[0].isBondedMate).toBe(false);
  });

  it('lays an egg after a bonded pair lingers near their twig-built nest; twigs raise the chance', () => {
    const save = freshSave();
    const { a, b } = makeBondedPair(save);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    const chance0 = layChanceForNest(nest);
    nest.twigs = 3;
    const chance3 = layChanceForNest(nest);
    nest.twigs = 6;
    const chance6 = layChanceForNest(nest);
    expect(chance0).toBeLessThan(chance3);
    expect(chance3).toBeLessThan(chance6);
    expect(chance6).toBeLessThanOrEqual(0.72);

    const T = 1_700_000_000_000;
    // RNG 0.0 always passes the lay roll.
    const events = tickNests(save, 'room_1', BALANCE.GENETICS.layCheckIntervalSec, true, () => 0, T);
    expect(events.some((e) => e.type === 'eggLaid')).toBe(true);
    expect(nest.eggState).toBe('incubating');
    expect(nest.eggTimerSec).toBe(BALANCE.GENETICS.eggSec);
    expect(save.rooms.room_1.nests).toHaveLength(1);
    // Incubating egg timer counts active play only.
    tickNests(save, 'room_1', 25, false, () => 0.99, T + 1000);
    expect(nest.eggTimerSec).toBe(BALANCE.GENETICS.eggSec);
    tickNests(save, 'room_1', 500, true, () => 0.99, T + 2000);
    expect(nest.eggTimerSec).toBe(BALANCE.GENETICS.eggSec - 500);
  });

  it('does not lay eggs when the pair is not lingering near the nest or a parent is unwell', () => {
    const save = freshSave();
    const { a, b } = makeBondedPair(save);
    a.pos = [4, 0, 4];
    b.pos = [4, 0, 3.8];
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    const events = tickNests(save, 'room_1', 100, true, () => 0, 1_700_000_000_000);
    expect(events.some((e) => e.type === 'eggLaid')).toBe(false);
    expect(nest.eggState).toBe('building');
  });

  it('fegg swap sets 45m active cooldown, 3.5h wall-clock shortcut, and requires a new session', () => {
    const save = freshSave();
    const { a, b } = makeBondedPair(save);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    nest.eggState = 'incubating';
    nest.eggTimerSec = BALANCE.GENETICS.eggSec;
    const now = 1_700_000_000_000;
    const swap = swapEggForFegg(save, nest.id, now);
    expect(swap.ok).toBe(true);
    expect(nest.eggState).toBe('fegg_cooldown');
    expect(nest.eggTimerSec).toBe(0);
    expect(nest.feggCooldownSec).toBe(BALANCE.GENETICS.feggActiveSec);
    expect(nest.feggCooldownSec).toBe(45 * 60);
    expect(nest.feggShortcutAtMs).toBe(now + BALANCE.GENETICS.feggShortcutMs);
    expect(nest.fEggSessionId).toBe(save.sessionCounter);
    expect(nest.activeSessionDone).toBe(false);
    expect(swapEggForFegg(save, nest.id, now).ok).toBe(false);

    // 45m active-play cooldown, but same session: stays in fegg cooldown until a new session appears.
    tickNests(save, 'room_1', 1, true, () => 0.5, now + 5);
    tickNests(save, 'room_1', BALANCE.GENETICS.feggActiveSec, true, () => 0.5, now + 10);
    expect(nest.feggCooldownSec).toBe(0);
    expect(nest.activeSessionDone).toBe(false);
    expect(nest.eggState).toBe('fegg_cooldown');
    expect(save.birds.filter((b) => b.roomId === 'room_1' && b.lifeStage === 'squab')).toHaveLength(0);

    // New session + cooldown done -> back to building, no egg instantly forced.
    save.sessionCounter += 1;
    tickNests(save, 'room_1', 0.1, true, () => 0.99, now + 20);
    expect(nest.activeSessionDone).toBe(true);
    expect(nest.eggState).toBe('building');
  });

  it('a fegg prevents hatching even after the original 15m egg timer would have elapsed', () => {
    const save = freshSave();
    const { a, b } = makeBondedPair(save);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    nest.eggState = 'incubating';
    nest.eggTimerSec = 60;
    swapEggForFegg(save, nest.id, 1000);
    const events = tickNests(save, 'room_1', 5000, true, () => 0.5, 2000);
    expect(events.some((e) => e.type === 'squabHatched')).toBe(false);
    expect(save.hatchedCount).toBe(0);
  });
});

describe('genetics.ts — squab growth, morph rolls, crowding and 2x drain', () => {
  it('rolls offspring morph at 50% Parent A / 40% Parent B / 10% recessive surprise', () => {
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.0]))).toBe('blue_bar');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.499]))).toBe('blue_bar');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.5]))).toBe('checker');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.899]))).toBe('checker');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.9, 0.0]))).toBe('pied');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.9, 0.3]))).toBe('grizzle');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.9, 0.55]))).toBe('solid_white');
    expect(rollOffspringMorph('blue_bar', 'checker', sequenceRng([0.9, 0.99]))).toBe('ash_red');

    // Statistical sanity check with a seeded RNG.
    const rng = seededRng(2026);
    const counts: Record<string, number> = { a: 0, b: 0, recessive: 0 };
    const recessive = new Set(['pied', 'grizzle', 'solid_white', 'ash_red']);
    for (let i = 0; i < 6000; i++) {
      const m = rollOffspringMorph('blue_bar', 'checker', rng);
      if (m === 'blue_bar') counts.a++;
      else if (m === 'checker') counts.b++;
      else if (recessive.has(m)) counts.recessive++;
    }
    expect(counts.a / 6000).toBeGreaterThan(0.46);
    expect(counts.a / 6000).toBeLessThan(0.54);
    expect(counts.b / 6000).toBeGreaterThan(0.36);
    expect(counts.b / 6000).toBeLessThan(0.44);
    expect(counts.recessive / 6000).toBeGreaterThan(0.07);
    expect(counts.recessive / 6000).toBeLessThan(0.13);
  });

  it('hatches squab at 13/12 Crowded without deleting a bird, then grows to fledgling and adult', () => {
    const T = 1_700_000_000_000;
    const save = freshSave(T);
    const { a, b } = makeBondedPair(save);
    // Fill Room 1 to 12 birds (Pebble + 10 others + b = 12).
    for (let i = 0; i < 10; i++) {
      save.birds.push(createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: `Extra${i}`, health: 100, pos: [3 + (i % 3), 0, 2 + (i % 2)] }, seededRng(50 + i)));
    }
    expect(roomBirdCount(save, 'room_1')).toBe(12);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    nest.twigs = 5;
    nest.eggState = 'incubating';
    nest.eggTimerSec = 2;

    const rng = seededRng(11);
    const events = tickNests(save, 'room_1', 3, true, rng, T);
    const hatch = events.find((e) => e.type === 'squabHatched') as any;
    expect(hatch).toBeTruthy();
    expect(hatch.crowded).toBe(true);
    expect(nest.eggState).toBe('squab');
    expect(nest.youngBirdId).toBeTruthy();
    expect(roomBirdCount(save, 'room_1')).toBe(13);
    expect(save.birds.filter((x) => x.roomId === 'room_1')).toHaveLength(13);
    expect(save.hatchedCount).toBe(1);

    const young = save.birds.find((x) => x.id === nest.youngBirdId)!;
    expect(young.lifeStage).toBe('squab');
    expect(young.origin).toBe('hatched_wild'); // both wild-lineage parents
    const expectedMorphs = ['blue_bar', 'checker', 'pied', 'grizzle', 'solid_white', 'ash_red'];
    expect(expectedMorphs).toContain(young.morph);

    // Crowded 13/12 flag + gentle -10 Happiness offset (never deletion).
    const store = new Store({ state: save, storage: new MemoryStorage(), rng: seededRng(1), now: () => T });
    const mood = store.getRoomMood('room_1');
    expect(mood.count).toBe(13);
    expect(mood.cap).toBe(12);
    expect(mood.crowded).toBe(true);
    expect(mood.crowdOffset).toBe(-10);
    expect(store.getEffectiveHappiness(young)).toBeCloseTo(Math.max(0, young.happiness - 10 - mood.messPenalty), 5);

    // Squab 20m active -> fledgling 25m active -> adult with rolled traits.
    const ev1 = tickNests(save, 'room_1', BALANCE.GENETICS.squabSec + 1, true, rng, T + 100);
    expect(ev1.some((e) => e.type === 'stageChanged' && e.stage === 'fledgling')).toBe(true);
    expect(young.lifeStage).toBe('fledgling');
    expect(nest.eggState).toBe('fledgling');
    const ev2 = tickNests(save, 'room_1', BALANCE.GENETICS.fledglingSec + 1, true, rng, T + 200);
    expect(ev2.some((e) => e.type === 'stageChanged' && e.stage === 'adult')).toBe(true);
    expect(young.lifeStage).toBe('adult');
    expect(young.personalityRolled).toBe(true);
    expect(young.health).toBe(100);
    expect(young.weightGrams).toBeGreaterThanOrEqual(280);
    expect(young.weightGrams).toBeLessThanOrEqual(420);
    expect(nest.youngBirdId).toBeNull();
    expect(nest.eggState).toBe('fegg_cooldown');
    // Offline never advances squab timers.
    const beforeStage = young.stageProgressSec;
    const evOff = tickNests(save, 'room_1', BALANCE.GENETICS.squabSec, false, rng, T + 300);
    expect(evOff).toEqual([]);
    expect(young.stageProgressSec).toBe(beforeStage);
  });

  it('domestic-lineage offspring (banded or mystery parent) stay domestic', () => {
    const T = 1_700_000_000_000;
    const save = freshSave(T);
    const a = save.birds[0];
    const domestic = createBird(save, { roomId: 'room_1', origin: 'banded_domestic', morph: 'fantail', name: 'Duchess', health: 100, hasRescueLegBand: true, pos: [-0.3, 0, -1.8] }, seededRng(8));
    save.birds.push(domestic);
    a.pos = [-0.5, 0, -1.9];
    a.bondTargetId = domestic.id; a.isBondedMate = true; a.bondScore = 100;
    domestic.bondTargetId = a.id; domestic.isBondedMate = true; domestic.bondScore = 100;
    const nest = createNestForPair(save, 'room_1', a.id, domestic.id, 5, 1);
    nest.eggState = 'incubating';
    nest.eggTimerSec = 1;
    tickNests(save, 'room_1', 2, true, seededRng(12), T);
    const young = save.birds.find((b) => b.id === nest.youngBirdId)!;
    expect(young.origin).toBe('hatched_domestic');
  });

  it('squab raising drains bowls 2x compared with the same room without a squab', () => {
    const setup = () => {
      const { store, clock } = makeStore(31);
      store.state.lastDailyCareDay = '2099-01-01';
      return { store, clock };
    };
    const A = setup();
    const B = setup();
    const squab = A.store.qaAddBird({ name: 'Puff', lifeStage: 'squab', health: 100, happiness: 90, roomId: 'room_1', origin: 'hatched_wild', morph: 'blue_bar' });
    A.store.state.rooms.room_1.nests.push({
      id: 'nest_test', roomId: 'room_1', x: 5, y: 5, parentAId: 'pebble', parentBId: 'other_parent', twigs: 2, eggState: 'squab',
      eggTimerSec: 0, feggCooldownSec: 0, feggShortcutAtMs: null, youngBirdId: squab.id, fEggSessionId: 1, lastProgressSec: 0, activeSessionDone: true,
    });
    const seedFillA0 = A.store.state.rooms.room_1.bowls[0].fill;
    const seedFillB0 = B.store.state.rooms.room_1.bowls[0].fill;
    const waterFillA0 = A.store.state.rooms.room_1.bowls[1].fill;
    const waterFillB0 = B.store.state.rooms.room_1.bowls[1].fill;
    // Tick 0.1s (dt clamp). Feeders count is identical (squab is fed by parents, not counted as a feeder).
    A.store.tick(0.1);
    B.store.tick(0.1);
    const seedDropA = seedFillA0 - A.store.state.rooms.room_1.bowls[0].fill;
    const seedDropB = seedFillB0 - B.store.state.rooms.room_1.bowls[0].fill;
    const waterDropA = waterFillA0 - A.store.state.rooms.room_1.bowls[1].fill;
    const waterDropB = waterFillB0 - B.store.state.rooms.room_1.bowls[1].fill;
    expect(seedDropB).toBeGreaterThan(0);
    expect(waterDropB).toBeGreaterThan(0);
    expect(seedDropA / seedDropB).toBeGreaterThan(1.95);
    expect(seedDropA / seedDropB).toBeLessThan(2.05);
    expect(waterDropA / waterDropB).toBeGreaterThan(1.95);
    expect(waterDropA / waterDropB).toBeLessThan(2.05);
  });
});

describe('v1.51: parent lock, nest hand-over and courting target cleanup', () => {
  const T = 1_700_000_000_000;

  it('keeps parents locked through the fledgling stage and lets a staying fledgling finish growing when a parent leaves', () => {
    const save = freshSave(T);
    const { a, b } = makeBondedPair(save);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    const young = createBird(save, { roomId: 'room_1', origin: 'hatched_wild', morph: 'checker', name: 'Nestling', health: 100, lifeStage: 'fledgling' }, seededRng(9));
    save.birds.push(young);
    nest.eggState = 'fledgling';
    nest.youngBirdId = young.id;

    // Parent lock: a parent cannot move rooms while its fledgling is still in the nest.
    const check = canMoveBirdToRoom(save, a.id, 'room_2');
    expect(check.ok).toBe(false);
    expect(check.reason).toBe(BALANCE.GENETICS.parentLockMessage);

    // v1.54: the leaving parent's slot is cleared (never copied into both slots). The remaining
    // parent is still locked while the fledgling grows, and the fledgling is not stuck.
    nest.furnitureUid = 'cubby_1';
    detachLeavingParentsFromNests(save, new Set([a.id]));
    expect(save.rooms.room_1.nests).toContain(nest);
    expect(nest.parentAId).toBe('');
    expect(nest.parentBId).toBe(b.id);
    expect(isParentRaisingYoung(save, b.id)).toBe(nest);
    expect(isParentRaisingYoung(save, a.id)).toBeNull();
    expect(young.lifeStage).toBe('fledgling');
    const events = tickNests(save, 'room_1', BALANCE.GENETICS.fledglingSec + 1, true, seededRng(3), T + 100);
    expect(events.some((e) => e.type === 'stageChanged' && e.stage === 'adult')).toBe(true);
    expect(young.lifeStage).toBe('adult');
    expect(isParentRaisingYoung(save, b.id)).toBeNull();
    // After the fegg cooldown, the parentless building nest is retired so the cubby can host a new pair.
    expect(nest.eggState).toBe('fegg_cooldown');
    const later = T + 5 * 60 * 60 * 1000;
    tickNests(save, 'room_1', 1, true, seededRng(5), later);
    expect(nest.eggState).toBe('building');
    tickNests(save, 'room_1', 1, true, seededRng(6), later);
    expect(save.rooms.room_1.nests.some((n) => n.id === nest.id)).toBe(false);
    // A new bonded pair can build at the same cubby again.
    const c = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Kiwi', health: 100, pos: [0.5, 0, -3.5] }, seededRng(11));
    const d = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Mango', health: 100, pos: [0.6, 0, -3.4] }, seededRng(12));
    save.birds.push(c, d);
    c.isBondedMate = true;
    c.bondTargetId = d.id;
    d.isBondedMate = true;
    d.bondTargetId = c.id;
    const rebuilt = ensureCourtingNestForPair(save, save.rooms.room_1, c, d);
    expect(rebuilt).toBeTruthy();
    expect(rebuilt!.furnitureUid).toBe('cubby_1');

    // If both parents leave, the nest stays with no parent ids and the fledgling still grows up.
    const save2 = freshSave(T);
    const pair2 = makeBondedPair(save2);
    const nest2 = createNestForPair(save2, 'room_1', pair2.a.id, pair2.b.id, 5, 1);
    const young2 = createBird(save2, { roomId: 'room_1', origin: 'hatched_wild', morph: 'checker', name: 'Nestling2', health: 100, lifeStage: 'fledgling' }, seededRng(10));
    save2.birds.push(young2);
    nest2.eggState = 'fledgling';
    nest2.youngBirdId = young2.id;
    detachLeavingParentsFromNests(save2, new Set([pair2.a.id, pair2.b.id]));
    expect(save2.rooms.room_1.nests).toContain(nest2);
    expect(nest2.parentAId).toBe('');
    expect(nest2.parentBId).toBe('');
    tickNests(save2, 'room_1', BALANCE.GENETICS.fledglingSec + 1, true, seededRng(4), T + 100);
    expect(young2.lifeStage).toBe('adult');
  });

  it('clears a stale courting target when the pair parts, so the bird can bond again', () => {
    const save = freshSave(T);
    const a = save.birds[0];
    a.pos = [-0.1, 0, -1.7];
    a.health = 100;
    a.happiness = 80;
    a.trust = 40;
    a.isBondedMate = false;
    a.bondTargetId = null;
    a.bondScore = 0;
    const mk = (name: string, seed: number) => {
      const bird = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name, health: 100, happiness: 80, pos: [-0.2, 0, -1.75] }, seededRng(seed));
      save.birds.push(bird);
      return bird;
    };
    const b = mk('Loaf', 4);
    const c = mk('Crumb', 6);
    c.pos = [5, 0, 5]; // stays out of the way while a courts b
    tickBonding(save, 'room_1', 0.5, true);
    expect(a.bondTargetId).toBe(b.id);
    expect(b.bondTargetId).toBe(a.id);
    expect(a.isBondedMate).toBe(false);
    expect(a.bondScore).toBeGreaterThan(0);

    // The pair parts: b moves to Room 2, so both stale targets clear.
    b.roomId = 'room_2';
    tickBonding(save, 'room_1', 0.5, true);
    expect(a.bondTargetId).not.toBe(b.id);
    expect(a.bondScore).toBe(0);
    tickBonding(save, 'room_2', 0.5, true);
    expect(b.bondTargetId).toBeNull();

    // a can now court someone new in Room 1.
    c.pos = [-0.2, 0, -1.75];
    for (let i = 0; i < 400 && !a.isBondedMate; i++) tickBonding(save, 'room_1', 0.5, true);
    expect(a.isBondedMate).toBe(true);
    expect(a.bondTargetId).toBe(c.id);
  });
});
