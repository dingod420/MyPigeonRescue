import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { dayKey } from '../src/state/clock';
import {
  flagBowlForContagion,
  getContagionChecklist,
  isQuarantined,
  outbreakCauseFor,
  tickContagion,
} from '../src/systems/contagion';
import { ACHIEVEMENT_DEFS } from '../src/systems/draws';
import { freshSave, makeStore, seededRng, sequenceRng } from './helpers';

function setupOutbreakState(now = 1_700_000_000_000) {
  const save = freshSave(now);
  const base = save.birds[0];
  const sick = { ...base, id: 'bird_sick', name: 'Sneezy', ailment: 'canker' as const, isContagious: true, treatmentStage: 0, careRewarded: false, health: 68, pos: [0, 0, 0] as [number, number, number], roomId: 'room_1' as const };
  const healthyA = { ...base, id: 'bird_a', name: 'Alpha', ailment: 'none' as const, isContagious: false, treatmentStage: 0, health: 100, pos: [0.5, 0, 0.4] as [number, number, number], roomId: 'room_1' as const, hasPermanentDisability: false };
  const healthyB = { ...base, id: 'bird_b', name: 'Beta', ailment: 'none' as const, isContagious: false, treatmentStage: 0, health: 100, pos: [-0.5, 0, 0.2] as [number, number, number], roomId: 'room_1' as const, hasPermanentDisability: false };
  save.birds = [sick, healthyA, healthyB];
  return { save, sick, healthyA, healthyB };
}

describe('contagion.ts — active-play shared bowl spread', () => {
  it('does zero bowl flagging and zero infection while hidden or offline', () => {
    const { save, healthyA, healthyB } = setupOutbreakState();
    const rng = sequenceRng([0, 0, 0]);
    for (let i = 0; i < 50; i++) {
      const events = tickContagion(save, 'room_1', 600, false, rng);
      expect(events).toEqual([]);
    }
    expect(save.rooms.room_1.bowls.some((b) => b.flagged)).toBe(false);
    expect(save.rooms.room_1.contagionRiskAccumSec).toBe(0);
    expect(save.rooms.room_1.contagionDrinkAccumSec).toBe(0);
    expect(healthyA.ailment).toBe('none');
    expect(healthyB.ailment).toBe('none');
    expect(healthyA.isContagious).toBe(false);
  });

  it('does not roll infections while a flagged bowl is empty or fully sanitized', () => {
    const { save, healthyA } = setupOutbreakState();
    flagBowlForContagion(save, 'room_1', 'bowl_seed_1');
    // Dump the contents: flagged bowl is no longer a drinking risk while empty,
    // and there is no other bowl with contents left for the sick bird to drink from.
    for (const bowl of save.rooms.room_1.bowls) bowl.fill = 0;
    const events = tickContagion(save, 'room_1', 900, true, () => 0);
    expect(events.filter((e) => e.type === 'birdInfected')).toHaveLength(0);
    expect(healthyA.ailment).toBe('none');
    expect(save.rooms.room_1.bowls.some((b) => b.flagged && b.fill > 0.2)).toBe(false);
  });

  it('flags a shared bowl with risk after a contagious floor bird drinks, and marks nearby messes contaminated', () => {
    const { save } = setupOutbreakState();
    const room = save.rooms.room_1;
    room.messes.push({ id: 'mess_near', kind: 'pellet', x: 3, y: 5, contaminated: false, createdAtSec: 0 });
    room.messes.push({ id: 'mess_far', kind: 'pellet', x: 9, y: 9, contaminated: false, createdAtSec: 0 });
    let flaggedEvent: any = null;
    // 9s average drink delay, split into small steps.
    for (let i = 0; i < 100 && !flaggedEvent; i++) {
      const events = tickContagion(save, 'room_1', 0.1, true, seededRng(1));
      flaggedEvent = events.find((e) => e.type === 'bowlFlagged');
    }
    expect(flaggedEvent).toBeTruthy();
    const flagged = room.bowls.find((b) => b.flagged);
    expect(flagged?.id).toBe('bowl_seed_1');
    expect(flagged?.sanitizeStep).toBe(0);
    expect(room.messes.find((m) => m.id === 'mess_near')?.contaminated).toBe(true);
    expect(room.messes.find((m) => m.id === 'mess_far')?.contaminated).toBe(false);
    expect(getContagionChecklist(save, 'room_1').active).toBe(true);
  });

  it('rolls each healthy floor bird exactly every 90s active at 20% infection chance', () => {
    const { save, healthyA, healthyB, sick } = setupOutbreakState();
    flagBowlForContagion(save, 'room_1', 'bowl_seed_1');
    // 89 seconds: no roll yet, rng must not be consulted for infection.
    const first = tickContagion(save, 'room_1', 89, true, () => {
      throw new Error('rng should not be used before 90s');
    });
    expect(first.filter((e) => e.type === 'birdInfected')).toHaveLength(0);
    expect(save.rooms.room_1.contagionRiskAccumSec).toBeCloseTo(89, 5);

    // 1.1s more hits 90.1s: first healthy bird rolls 0.19 (<0.20 -> infected), second rolls 0.20 (not < 0.20 -> safe).
    const events = tickContagion(save, 'room_1', 1.1, true, sequenceRng([0.19, 0.2]));
    expect(events.filter((e) => e.type === 'birdInfected')).toHaveLength(1);
    expect(healthyA.ailment).toBe('canker');
    expect(healthyA.isContagious).toBe(true);
    expect(healthyA.treatmentStage).toBe(0);
    expect(healthyA.careRewarded).toBe(false);
    expect(healthyA.health).toBeLessThanOrEqual(68);
    expect(healthyB.ailment).toBe('none');
    expect(healthyB.isContagious).toBe(false);
    // Sick original remains, and risk timer wraps.
    expect(sick.ailment).toBe('canker');
    expect(save.rooms.room_1.contagionRiskAccumSec).toBeCloseTo(0.1, 5);
  });

  it('never rolls infection for non-drinking squabs or pending-triage birds', () => {
    const { save, healthyA, healthyB, sick } = setupOutbreakState();
    flagBowlForContagion(save, 'room_1', 'bowl_seed_1');
    healthyA.lifeStage = 'squab';
    // Only the sick bird, a squab, and a pending-triage adult are in the room.
    healthyB.pendingTriage = true;
    healthyB.roomId = 'room_1';
    save.birds.push({ ...healthyA, id: 'bird_pending', name: 'Pending', lifeStage: 'adult', pendingTriage: true, roomId: 'room_1' });
    const events = tickContagion(save, 'room_1', 90, true, () => 0.0);
    expect(events.filter((e) => e.type === 'birdInfected')).toHaveLength(0);
    expect(sick.isContagious).toBe(true);
  });
});

describe('contagion.ts + Store — 3-step checklist, treatment and +50 XP once', () => {
  it('runs isolate -> sanitize -> water course -> clean flock recovery, paying +50 XP exactly once', () => {
    const { store, clock } = makeStore(77);
    const state = store.state;
    state.lastDailyCareDay = dayKey(clock.nowMs); // isolate the test from the daily care bonus
    const base = state.birds[0];
    const sick = {
      ...base,
      id: 'bird_canker_1',
      name: 'Sneezy',
      ailment: 'canker' as const,
      isContagious: true,
      treatmentStage: 0,
      healCompleteAtMs: null,
      careRewarded: false,
      health: 68,
      pos: [0, 0, 0] as [number, number, number],
      roomId: 'room_1' as const,
      pendingTriage: false,
    };
    base.hasPermanentDisability = true; // Pebble stays safe from infection; not relevant here
    state.birds.push(sick);

    // Let the contagious floor bird drink (~9s active) and flag a bowl.
    for (let i = 0; i < 96; i++) store.tick(0.1);
    const room = state.rooms.room_1;
    expect(room.bowls.some((b) => b.flagged)).toBe(true);
    const checklist0 = getContagionChecklist(state, 'room_1', clock.nowMs);
    expect(checklist0.active).toBe(true);
    expect(checklist0.step1Done).toBe(false);
    expect(checklist0.step2Done).toBe(false);
    expect(checklist0.step3Done).toBe(false);
    expect(checklist0.floorContagious.map((b) => b.id)).toContain(sick.id);

    // Step 1: Isolate at the end of the bench mini-game placement.
    const rpBefore = state.rescuePoints;
    const start = store.startRecoveryAfterBench(sick.id, { quarantine: true, sipShave: true, medId: 'anti_canker_drops' });
    expect(start.ok).toBe(true);
    expect(start.quarantineSlot?.startsWith('quarantine_')).toBe(true);
    expect(isQuarantined(sick)).toBe(true);
    expect(sick.treatmentStage).toBe(1);
    expect(sick.healCompleteAtMs).toBe(clock.nowMs + Math.round(BALANCE.HEAL.cankerStageMs * 0.85));
    expect(state.rescuePoints).toBe(rpBefore + BALANCE.RP.canker);
    expect(state.totalRescues).toBe(1);
    const checklist1 = getContagionChecklist(state, 'room_1', clock.nowMs);
    expect(checklist1.step1Done).toBe(true);
    expect(checklist1.step2Done).toBe(false);
    expect(checklist1.step3Done).toBe(false);

    // Step 2: Sanitize every flagged bowl: dump -> spray vinegar -> rinse -> refill.
    const flaggedBowls = room.bowls.filter((b) => b.flagged);
    expect(flaggedBowls.length).toBeGreaterThanOrEqual(1);
    for (const bowl of flaggedBowls) {
      const m1 = store.bowlAction(bowl.id).message ?? '';
      expect(m1).toMatch(/Dumped/i);
      expect(bowl.sanitizeStep).toBe(1);
      const m2 = store.bowlAction(bowl.id).message ?? '';
      expect(m2).toMatch(/vinegar/i);
      expect(bowl.sanitizeStep).toBe(2);
      const m3 = store.bowlAction(bowl.id).message ?? '';
      expect(m3).toMatch(/Rinsed/i);
      expect(bowl.sanitizeStep).toBe(3);
      const m4 = store.bowlAction(bowl.id).message ?? '';
      expect(m4).toMatch(/Refilled/i);
      expect(bowl.flagged).toBe(false);
      expect(bowl.sanitizeStep).toBe(0);
      expect(bowl.fill).toBe(1);
    }
    const checklist2 = getContagionChecklist(state, 'room_1', clock.nowMs);
    expect(checklist2.step2Done).toBe(true);
    expect(checklist2.step3Done).toBe(false);
    // Everyone is isolated, so no healthy bird can be infected now.
    const healthyCountBefore = state.birds.filter((b) => b.roomId === 'room_1' && !b.isContagious).length;
    for (let i = 0; i < 100; i++) store.tick(0.1);
    expect(state.birds.filter((b) => b.roomId === 'room_1' && !b.isContagious).length).toBe(healthyCountBefore);

    // Step 3: timed treated-water check-ins. Cannot rush the timer.
    const early = store.performCankerCheckIn(sick.id);
    expect(early.ok).toBe(false);
    clock.advance(Math.round(BALANCE.HEAL.cankerStageMs * 0.85) + 10);
    const checkin2 = store.performCankerCheckIn(sick.id);
    expect(checkin2.ok).toBe(true);
    expect(checkin2.cleared).toBe(false);
    expect(sick.treatmentStage).toBe(2);
    expect(sick.isContagious).toBe(true);
    expect(getContagionChecklist(state, 'room_1', clock.nowMs).step3Done).toBe(false);
    // Still not cleared after only two check-ins.
    expect(state.outbreaksCleared).toBe(0);

    clock.advance(Math.round(BALANCE.HEAL.cankerStageMs * 0.85) + 10);
    state.xp = 0; // v1.5: bowl task rewards can level up earlier in this test; start clean for the +50 XP check
    const xpBefore = state.xp;
    const checkin3 = store.performCankerCheckIn(sick.id);
    expect(checkin3.ok).toBe(true);
    expect(checkin3.cleared).toBe(true);
    expect(sick.ailment).toBe('none');
    expect(sick.isContagious).toBe(false);
    expect(sick.treatmentStage).toBe(0);
    expect(sick.health).toBe(100);
    expect(state.outbreaksCleared).toBe(1);
    // +50 XP for clearing the outbreak, plus the Clean Flock Recovery trophy XP that unlocks at the same moment.
    const outbreakTrophy = ACHIEVEMENT_DEFS.find((d) => d.id === 'outbreak_clear')!;
    expect(state.xp).toBe(xpBefore + BALANCE.CONTAGION.outbreakXp + outbreakTrophy.xp);
    expect(room.outbreakActive).toBe(false);
    const checklist3 = getContagionChecklist(state, 'room_1', clock.nowMs);
    expect(checklist3.active).toBe(false);
    expect(checklist3.step3Done).toBe(true);

    // +50 XP is paid once, never again from repeated ticks.
    const xpAfter = state.xp;
    const levelAfter = state.level;
    for (let i = 0; i < 50; i++) store.tick(0.1);
    expect(state.outbreaksCleared).toBe(1);
    if (state.level === levelAfter) expect(state.xp).toBe(xpAfter);
  });

  it('sanitizing before isolation still requires the water course before the outbreak clears', () => {
    const { store, clock } = makeStore(78);
    const state = store.state;
    state.lastDailyCareDay = dayKey(clock.nowMs);
    const sick = { ...state.birds[0], id: 'bird_c2', name: 'Sneezy2', ailment: 'canker' as const, isContagious: true, treatmentStage: 1, careRewarded: true, health: 68, healCompleteAtMs: clock.nowMs + BALANCE.HEAL.cankerStageMs, roomId: 'room_1' as const, pos: [0, 0, 0] as [number, number, number] };
    state.birds.push(sick);
    state.rooms.room_1.outbreakActive = true;
    state.rooms.room_1.outbreakHadContagious = true;
    flagBowlForContagion(state, 'room_1', 'bowl_seed_1');
    for (let i = 0; i < 4; i++) store.bowlAction('bowl_seed_1');
    expect(state.rooms.room_1.bowls[0].flagged).toBe(false);
    // Contagious bird is still on the floor; outbreak stays open and risk persists.
    const checklist = getContagionChecklist(state, 'room_1', clock.nowMs);
    expect(checklist.active).toBe(true);
    expect(checklist.step1Done).toBe(false);
    expect(checklist.step2Done).toBe(true);
    expect(state.outbreaksCleared).toBe(0);
  });

  it('names the real illness in the outbreak chip and checklist cause instead of always saying canker', () => {
    const { store, clock } = makeStore(80);
    const state = store.state;
    const resp: any = {
      ...state.birds[0], id: 'bird_resp', name: 'Wheezy', ailment: 'respiratory_infection', isContagious: true,
      treatmentStage: 1, careRewarded: true, health: 70, healCompleteAtMs: clock.nowMs + BALANCE.HEAL.respStageMs,
      roomId: 'quarantine_1', qRoomId: 'room_1', qBowl: { isTreated: true, stagesDone: 1 },
    };
    state.birds.push(resp);
    const cause = outbreakCauseFor(state, 'room_1');
    expect(cause.ailments).toEqual(['respiratory_infection']);
    expect(cause.shortName).toBe('Respiratory');
    expect(cause.heading).toBe('Respiratory Outbreak');
    const chip = store.getRoomEvents('room_1', clock.nowMs).find((c) => c.kind === 'outbreak');
    expect(chip?.label).toBe('Respiratory outbreak');

    // Legacy alias name resolves to the same illness.
    resp.ailment = 'respiratory_fluffed';
    expect(outbreakCauseFor(state, 'room_1').heading).toBe('Respiratory Outbreak');

    // Coccidiosis names itself too.
    resp.ailment = 'coccidiosis';
    expect(outbreakCauseFor(state, 'room_1').shortName).toBe('Coccidiosis');
    expect(store.getRoomEvents('room_1', clock.nowMs).find((c) => c.kind === 'outbreak')?.label).toBe('Coccidiosis outbreak');

    // Mixed illnesses fall back to a safe generic label.
    state.birds.push({ ...state.birds[0], id: 'bird_canker', name: 'Puff', ailment: 'canker', isContagious: true, treatmentStage: 1, roomId: 'quarantine_1', qRoomId: 'room_1' } as any);
    const mixed = outbreakCauseFor(state, 'room_1');
    expect(mixed.heading).toBe('Contagious Outbreak');
    expect(store.getRoomEvents('room_1', clock.nowMs).find((c) => c.kind === 'outbreak')?.label).toBe('Contagious outbreak');
  });
});
