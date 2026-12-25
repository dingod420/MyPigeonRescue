import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { applyWallClock, clampDt, dayKey, formatDuration, isHealingReadyAt } from '../src/state/clock';
import { createNestForPair, swapEggForFegg, tickNests } from '../src/systems/genetics';
import { freshSave, makeStore, seededRng, sequenceRng } from './helpers';

function bondPair(save: ReturnType<typeof freshSave>) {
  const a = save.birds[0];
  const b = { ...a, id: 'bird_bond_b', name: 'Loaf', bondTargetId: a.id, isBondedMate: true, bondScore: 100, trust: 40, pos: [0.4, 0, -1.5] as [number, number, number] };
  a.bondTargetId = b.id;
  a.isBondedMate = true;
  a.bondScore = 100;
  save.birds.push(b);
  return { a, b };
}

describe('clock.ts — dual clock: activeSessionSec vs realEpochMs', () => {
  it('clamps dt spikes to 0.1s and ignores bad deltas', () => {
    expect(clampDt(10)).toBe(0.1);
    expect(clampDt(0.016)).toBe(0.016);
    expect(clampDt(0)).toBe(0);
    expect(clampDt(-3)).toBe(0);
    expect(clampDt(Number.NaN)).toBe(0);
  });

  it('wall-clock pass advances healing readiness and fegg shortcut ONLY', () => {
    const T = 1_700_000_000_000;
    const save = freshSave(T);
    const { a, b } = bondPair(save);
    const sick = { ...a, id: 'bird_sick', name: 'Sick', ailment: 'stringfoot' as const, treatmentStage: 1, healCompleteAtMs: T + 10 * 60 * 1000, stageProgressSec: 123, health: 82, happiness: 55, pos: [1, 0, 1] as [number, number, number] };
    save.birds.push(sick);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    nest.eggState = 'fegg_cooldown';
    nest.feggCooldownSec = BALANCE.GENETICS.feggActiveSec;
    nest.feggShortcutAtMs = T + BALANCE.GENETICS.feggShortcutMs;
    nest.fEggSessionId = save.sessionCounter;
    nest.activeSessionDone = false;

    // Also put an incubating egg in room 2 to prove it does not advance by wall clock.
    const room2 = save.rooms.room_2;
    room2.nests.push({
      ...nest, id: 'nest_room2', roomId: 'room_2', eggState: 'incubating', eggTimerSec: 900, feggCooldownSec: 0, feggShortcutAtMs: null, activeSessionDone: true, lastProgressSec: 0,
    });
    save.rooms.room_1.messes.push({ id: 'mess_1', kind: 'pellet', x: 3, y: 3, contaminated: false, createdAtSec: 0 });
    const bBefore = { health: b.health, happiness: b.happiness, trust: b.trust, stageProgressSec: b.stageProgressSec };
    const sickBefore = { health: sick.health, happiness: sick.happiness, stageProgressSec: sick.stageProgressSec };

    // 10 minutes + 1 second later, still hidden/offline.
    const report = applyWallClock(save, T + 10 * 60 * 1000 + 1000);
    expect(report.healReadyBirdIds).toContain(sick.id);
    expect(isHealingReadyAt(sick, T + 10 * 60 * 1000 + 1000)).toBe(true);
    expect(isHealingReadyAt(sick, T + 9 * 60 * 1000)).toBe(false);
    // Offline never touches active-play counters, mood, health, or messes.
    expect(nest.feggCooldownSec).toBe(BALANCE.GENETICS.feggActiveSec);
    expect(nest.eggState).toBe('fegg_cooldown');
    expect(save.rooms.room_2.nests[0].eggTimerSec).toBe(900);
    expect(save.rooms.room_1.messes).toHaveLength(1);
    expect(sick.stageProgressSec).toBe(sickBefore.stageProgressSec);
    expect(sick.health).toBe(sickBefore.health);
    expect(sick.happiness).toBe(sickBefore.happiness);
    expect(b.health).toBe(bBefore.health);
    expect(b.happiness).toBe(bBefore.happiness);
    expect(b.stageProgressSec).toBe(bBefore.stageProgressSec);

    // 3.5 hours wall-clock later: fegg shortcut hits zero, but no active timers move.
    const shortcutReport = applyWallClock(save, T + BALANCE.GENETICS.feggShortcutMs + 5);
    expect(shortcutReport.feggShortcutsReady).toContain(nest.id);
    expect(nest.feggCooldownSec).toBe(0);
    expect(nest.feggShortcutAtMs).toBeNull();
    expect(nest.eggState).toBe('fegg_cooldown');
    expect(save.rooms.room_2.nests[0].eggTimerSec).toBe(900);
    // Still needs at least one new session.
    expect(nest.activeSessionDone).toBe(false);
    tickNests(save, 'room_1', 5, false, seededRng(1), T + BALANCE.GENETICS.feggShortcutMs + 5);
    expect(nest.eggState).toBe('fegg_cooldown');
    save.sessionCounter += 1;
    tickNests(save, 'room_1', 0.1, true, seededRng(1), T + BALANCE.GENETICS.feggShortcutMs + 5);
    expect(nest.activeSessionDone).toBe(true);
    expect(nest.eggState).toBe('building');
  });

  it('hidden store ticks do nothing; healing completes after wall clock passes', () => {
    const { store, clock } = makeStore(3);
    const state = store.state;
    const bird = state.birds[0];
    bird.ailment = 'wing_injury';
    bird.treatmentStage = 1;
    bird.healCompleteAtMs = clock.nowMs + 25 * 60 * 1000;
    bird.stageProgressSec = 33;
    const happyBefore = bird.happiness;
    const healthBefore = bird.health;
    const secBefore = state.activeSessionSec;

    store.setActive(false);
    clock.advance(26 * 60 * 1000);
    for (let i = 0; i < 20; i++) store.tick(0.1);
    expect(state.activeSessionSec).toBe(secBefore);
    expect(bird.stageProgressSec).toBe(33);
    expect(bird.happiness).toBe(happyBefore);
    expect(bird.health).toBe(healthBefore);
    expect(isHealingReadyAt(bird, clock.nowMs)).toBe(true);

    clock.advance(4 * 60 * 1000);
    store.setActive(true);
    store.tick(0.05);
    expect(state.activeSessionSec).toBeGreaterThan(secBefore);
  });

  it('new session counter makes a finished fegg cooldown eligible', () => {
    const save = freshSave();
    const { a, b } = bondPair(save);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 1);
    nest.eggState = 'incubating';
    nest.eggTimerSec = BALANCE.GENETICS.eggSec;
    const res = swapEggForFegg(save, nest.id, 1000);
    expect(res.ok).toBe(true);
    const rng = sequenceRng([0]);
    tickNests(save, 'room_1', 0.1, true, rng, 1000 + 100);
    expect(nest.activeSessionDone).toBe(false);
    save.sessionCounter += 1;
    applyWallClock(save, 1000 + 200);
    expect(nest.activeSessionDone).toBe(true);
  });

  it('formats durations and day keys consistently', () => {
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(1000)).toBe('1s');
    expect(formatDuration(65_000)).toBe('1m 05s');
    expect(formatDuration(3_600_000)).toBe('1h 0m');
    // v1.28: day keys follow the player's local calendar day, not UTC.
    expect(dayKey(new Date(2026, 5, 15, 12, 0, 0).getTime())).toBe('2026-06-15');
    expect(dayKey(new Date(2026, 5, 15, 0, 5, 0).getTime())).toBe('2026-06-15');
    expect(dayKey(new Date(2026, 5, 15, 23, 55, 0).getTime())).toBe('2026-06-15');
  });
});
