import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { FIRST_PLAY_GUIDE, FIRST_PLAY_GUIDE_DONE, clampGuideStep, recoveryDurationMs } from '../src/data/firstPlayGuide';
import { loadSave, normalizeState } from '../src/state/save';
import { Store } from '../src/state/store';
import { emptySave, MemoryStorage, seededRng } from './helpers';

const T = 1_700_000_000_000;

function freshEmpty(now: () => number = () => T, seed = 21): Store {
  return new Store({ state: emptySave(T), storage: new MemoryStorage(), rng: seededRng(seed), now });
}

describe('First Play Guide: soft 10-step walkthrough of the first rescue loop', () => {
  it('has ten short steps and a clamped step helper', () => {
    expect(FIRST_PLAY_GUIDE).toHaveLength(10);
    expect(FIRST_PLAY_GUIDE_DONE).toBe(10);
    expect(new Set(FIRST_PLAY_GUIDE.map((g) => g.id)).size).toBe(10);
    for (const g of FIRST_PLAY_GUIDE) {
      expect(g.title.length).toBeGreaterThan(2);
      expect(g.body.length).toBeGreaterThan(20);
      expect(g.body.length).toBeLessThan(190);
    }
    expect(clampGuideStep(undefined)).toBe(10);
    expect(clampGuideStep(-3)).toBe(0);
    expect(clampGuideStep(4.9)).toBe(4);
    expect(clampGuideStep(99)).toBe(10);
  });

  it('does not block play: steps only advance on the matching event and never go back', () => {
    const s = freshEmpty();
    expect(s.state.onboardingStep).toBe(0);
    // Wrong-order events are ignored, and the player keeps full control of the game.
    s.advanceOnboarding('window');
    s.advanceOnboarding('city');
    s.advanceOnboarding('release');
    expect(s.state.onboardingStep).toBe(0);
    // Placing only part of the starter kit does not advance step 0.
    expect(s.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(s.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(0);
    // Filling the bowl early is remembered: completing the starter kit glides past the fill step.
    const seed = s.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    s.bowlAction(seed.id);
    expect(seed.fill).toBe(1);
    expect(s.state.onboardingStep).toBe(0);
    expect(s.placeFurnitureFromBin('cardboard_cubby', 5, 3, 0).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(2);
    // Already-cut window is remembered too: the next fill/window event lands on step 3.
    expect(s.toggleWindow('back', 2, 1).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(3);
    s.advanceOnboarding('fill');
    s.advanceOnboarding('starter');
    expect(s.state.onboardingStep).toBe(3);
  });

  it('catches up to the Care Bench if the player scouts before finishing room setup', () => {
    const s = freshEmpty();
    expect(s.startCityTrip('basic_seed').ok).toBe(true);
    expect(s.state.onboardingStep).toBe(0); // room checklist still open
    const special = s.state.birds.find((b) => b.roomId === 'city' && b.ailment === 'stringfoot')!;
    expect(special).toBeTruthy();
    expect(s.finishCityCapture(special.id, true).result).toBe('captured');
    expect(s.state.onboardingStep).toBe(0); // not yet: the bird is not home
    expect(s.returnToRoomFromCity().ok).toBe(true);
    expect(s.state.onboardingStep).toBe(5);
    expect(s.state.tutorialStep).toBeGreaterThanOrEqual(5);
  });

  it('walks from the empty room to the first released bird and collected draw', () => {
    let t = T;
    const s = freshEmpty(() => t, 2);
    expect(s.state.onboardingStep).toBe(0);
    // Step 0: Starter Kit
    expect(s.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(s.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(0);
    expect(s.placeFurnitureFromBin('cardboard_cubby', 5, 3, 0).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(1);
    // Step 1: Fill the Seed Bowl (empty seed bowl placed by the starter kit)
    const seed = s.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    expect(seed.fill).toBe(0);
    s.bowlAction(seed.id);
    expect(seed.fill).toBe(1);
    expect(s.state.onboardingStep).toBe(2);
    // Step 2: Cut a Window with the free voucher
    expect(s.toggleWindow('back', 2, 1).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(3);
    // Step 3: Go Scouting
    expect(s.startCityTrip('basic_seed').ok).toBe(true);
    expect(s.state.onboardingStep).toBe(4);
    // Step 4: First Rescue (5-dot check + towel capture)
    const special = s.state.birds.find((b) => b.roomId === 'city' && b.ailment === 'stringfoot')!;
    expect(special).toBeTruthy();
    const cap = s.finishCityCapture(special.id, true);
    expect(cap.ok).toBe(true);
    expect(cap.result).toBe('captured');
    expect(s.state.onboardingStep).toBe(5);
    expect(s.returnToRoomFromCity().ok).toBe(true);
    expect(special.roomId).toBe('room_1');
    // Step 5: Weigh In at the Care Bench (scale TARE)
    s.advanceOnboarding('tare');
    expect(s.state.onboardingStep).toBe(6);
    // Step 6: Treat and Place. Wild rescues carry feather mites, so give Mite Mist alongside the main care.
    s.state.medCharges.mite_mist = 1;
    expect(s.pickMedForBird(special.id, 'mite_mist').ok).toBe(true);
    const start = s.startRecoveryAfterBench(special.id, { quarantine: false, sipShave: false });
    expect(start.ok).toBe(true);
    expect(s.state.onboardingStep).toBe(7);
    // Step 7: Check-Up after the recovery timer
    t += 4 * 24 * 60 * 60 * 1000;
    s.tick(0.5);
    const fin = s.finalizeBirdCheckIn(special.id);
    expect(fin.ok).toBe(true);
    expect(special.health).toBe(100);
    expect(s.state.onboardingStep).toBe(8);
    // Some outcomes leave a permanent disability (Sanctuary Resident). For this guide run, keep the bird releasable.
    if (special.hasPermanentDisability) special.hasPermanentDisability = false;
    // Step 8: Release for a Draw
    const rel = s.releaseWildBird(special.id);
    expect(rel.ok).toBe(true);
    expect(s.state.onboardingStep).toBe(9);
    const draw = s.state.pendingDrawQueue[0];
    expect(draw).toBeTruthy();
    // Step 9: Collect the Draw
    s.dismissDraw(draw.id);
    expect(s.state.onboardingStep).toBe(10);
    expect(s.state.tutorialStep).toBe(10);
    // Guide stays complete afterwards; other draws no longer touch it.
    s.advanceOnboarding('draw');
    s.advanceOnboarding('release');
    expect(s.state.onboardingStep).toBe(10);
  });

  it('shortens the guided first recovery to 45 s at step 6 only', () => {
    const walkToStep6 = (s: Store): string => {
      expect(s.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
      expect(s.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
      expect(s.placeFurnitureFromBin('cardboard_cubby', 5, 3, 0).ok).toBe(true);
      const seed = s.activeRoom.bowls.find((b) => b.kind === 'seed')!;
      s.bowlAction(seed.id);
      expect(s.toggleWindow('back', 2, 1).ok).toBe(true);
      expect(s.startCityTrip('basic_seed').ok).toBe(true);
      const special = s.state.birds.find((b) => b.roomId === 'city' && b.ailment === 'stringfoot')!;
      expect(s.finishCityCapture(special.id, true).result).toBe('captured');
      expect(s.returnToRoomFromCity().ok).toBe(true);
      s.advanceOnboarding('tare');
      expect(s.state.onboardingStep).toBe(6);
      s.state.medCharges.mite_mist = 1;
      expect(s.pickMedForBird(special.id, 'mite_mist').ok).toBe(true);
      return special.id;
    };
    // During the guide (step 6) the Stringfoot rest is capped at 45 s instead of 10 minutes.
    expect(BALANCE.HEAL.guideFirstHealMs).toBe(45_000);
    expect(BALANCE.HEAL.stringfootMs).toBe(600_000);
    let t = T;
    const guided = freshEmpty(() => t, 2);
    const guidedId = walkToStep6(guided);
    expect(guided.startRecoveryAfterBench(guidedId, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(guided.state.onboardingStep).toBe(7);
    const guidedBird = guided.state.birds.find((b) => b.id === guidedId)!;
    expect((guidedBird.healCompleteAtMs ?? 0) - t).toBe(BALANCE.HEAL.guideFirstHealMs);
    // Step 7: one Speed Up ends the guided wait at once, so the check-up opens now.
    expect(guided.state.speedUps).toBe(BALANCE.SPEED_UP.starter);
    expect(guided.useSpeedUp({ kind: 'birdRecovery', birdId: guidedId }).ok).toBe(true);
    expect(guided.state.speedUps).toBe(BALANCE.SPEED_UP.starter - 1);
    expect((guidedBird.healCompleteAtMs ?? 0) - t).toBe(0);
    expect(guided.finalizeBirdCheckIn(guidedId).ok).toBe(true);
    expect(guided.state.onboardingStep).toBe(8);
    // The glucose sip shave applies first, then the 45 s cap: sip or no sip, the guided rest is 45 s.
    const sipped = freshEmpty(() => t, 2);
    const sippedId = walkToStep6(sipped);
    expect(sipped.startRecoveryAfterBench(sippedId, { quarantine: false, sipShave: true }).ok).toBe(true);
    const sippedBird = sipped.state.birds.find((b) => b.id === sippedId)!;
    expect((sippedBird.healCompleteAtMs ?? 0) - t).toBe(BALANCE.HEAL.guideFirstHealMs);
    // After the guide is complete the same case uses the full 10 minute timer.
    const free = freshEmpty(() => t, 2);
    const freeId = walkToStep6(free);
    free.state.onboardingStep = 10;
    expect(free.startRecoveryAfterBench(freeId, { quarantine: false, sipShave: false }).ok).toBe(true);
    const freeBird = free.state.birds.find((b) => b.id === freeId)!;
    expect((freeBird.healCompleteAtMs ?? 0) - t).toBe(BALANCE.HEAL.stringfootMs);
  });

  it('recoveryDurationMs is one formula for store, preview and wait bar', () => {
    const base = 10 * 60 * 1000;
    expect(recoveryDurationMs(base)).toBe(base);
    expect(recoveryDurationMs(base, { sipShave: true })).toBe(Math.round(base * (1 - BALANCE.BENCH.glucoseShavePct)));
    expect(recoveryDurationMs(base, { guideRecovery: true })).toBe(45_000);
    // Sip first, then the cap: 510000 shaved is still above 45 s, so the guide rest stays 45 s.
    expect(recoveryDurationMs(base, { sipShave: true, guideRecovery: true })).toBe(45_000);
    // A course shorter than the cap is not lengthened.
    expect(recoveryDurationMs(30_000, { guideRecovery: true })).toBe(30_000);
    expect(recoveryDurationMs(30_000, { sipShave: true, guideRecovery: true })).toBe(25_500);
  });

  it('guide progress survives a save/load round trip and odd step values clamp to done', () => {
    const storage = new MemoryStorage();
    const s = new Store({ state: emptySave(T), storage, rng: seededRng(1), now: () => T });
    s.state.onboardingStep = 4;
    expect(s.saveNow()).toBe(true);
    expect(loadSave(T, storage).state.onboardingStep).toBe(4);
    const raw = JSON.parse(storage.getItem('mpr_save')!);
    raw.onboardingStep = 77;
    expect(normalizeState(raw, T).onboardingStep).toBe(10);
    raw.onboardingStep = -5;
    expect(normalizeState(raw, T).onboardingStep).toBe(0);
    delete raw.onboardingStep;
    expect(normalizeState(raw, T).onboardingStep).toBe(10);
  });
});
