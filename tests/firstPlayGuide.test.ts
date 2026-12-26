import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { FIRST_PLAY_GUIDE, FIRST_PLAY_GUIDE_DONE, clampGuideStep, recoveryDurationMs } from '../src/data/firstPlayGuide';
import { localDayKey } from '../src/data/meds';
import { loadSave, normalizeState } from '../src/state/save';
import { Store } from '../src/state/store';
import { releaseEligibility } from '../src/systems/genetics';
import { createBird } from '../src/state/factories';
import { emptySave, MemoryStorage, seededRng } from './helpers';

const T = 1_700_000_000_000;

function freshEmpty(now: () => number = () => T, seed = 21): Store {
  return new Store({ state: emptySave(T), storage: new MemoryStorage(), rng: seededRng(seed), now });
}

/** Walk the real first-rescue loop to Step 8 (onboardingStep 8: bird healthy on the room floor). */
function walkToReleaseStep(s: Store, clock: { t: number }): string {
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
  s.state.medCharges.mite_mist = 1;
  expect(s.pickMedForBird(special.id, 'mite_mist').ok).toBe(true);
  expect(s.startRecoveryAfterBench(special.id, { quarantine: false, sipShave: false }).ok).toBe(true);
  clock.t += 4 * 24 * 60 * 60 * 1000;
  s.tick(0.5);
  expect(s.finalizeBirdCheckIn(special.id).ok).toBe(true);
  expect(s.state.onboardingStep).toBe(8);
  return special.id;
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

  it('keeps the guided bird at 100% Health through empty bowls, so the release step never stalls (v1.48)', () => {
    const clock = { t: T };
    const s = freshEmpty(() => clock.t, 2);
    const id = walkToReleaseStep(s, clock);
    const bird = s.state.birds.find((b) => b.id === id)!;
    expect(bird.careRewarded).toBe(true);
    expect(bird.hasPermanentDisability).toBe(false);
    expect(releaseEligibility(s.state, bird.id).eligible).toBe(true);
    // A slow first run: both bowls run dry (water lasts about 6 min, seed about 8 min for one bird).
    for (const b of s.activeRoom.bowls) b.fill = 0;
    s.state.pantry.basic_seed = 0;
    // tick() clamps dt to 0.1 s, so 3600 ticks = 6 minutes of active play with empty bowls.
    for (let i = 0; i < 3600; i += 1) {
      clock.t += 100;
      s.tick(0.1);
    }
    expect(bird.health).toBe(100); // the guide is a safe sandbox: Health never falls
    expect(s.state.onboardingStep).toBe(8);
    expect(releaseEligibility(s.state, bird.id).eligible).toBe(true);
    // Release, then collect the draw, finishes the guide as usual.
    expect(s.releaseWildBird(bird.id).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(9);
    const draw = s.state.pendingDrawQueue[0];
    expect(draw).toBeTruthy();
    s.dismissDraw(draw.id);
    expect(s.state.onboardingStep).toBe(10);
  });

  it('after the guide, empty bowls lower Health again and tiny dips that read 100% never block release (v1.48)', () => {
    const clock = { t: T };
    const s = freshEmpty(() => clock.t, 2);
    const id = walkToReleaseStep(s, clock);
    const bird = s.state.birds.find((b) => b.id === id)!;
    s.state.onboardingStep = 10; // guide over: normal care rules apply
    for (const b of s.activeRoom.bowls) b.fill = 0;
    s.state.pantry.basic_seed = 0;
    // tick() clamps dt to 0.1 s, so 3600 ticks = 6 minutes of active play with empty bowls.
    for (let i = 0; i < 3600; i += 1) {
      clock.t += 100;
      s.tick(0.1);
    }
    expect(bird.health).toBeLessThan(99);
    expect(releaseEligibility(s.state, bird.id).reasons).toContain('health');
    // A small dip that still shows 100% on the card (99.5 or more) is not a block.
    bird.health = 99.6;
    expect(releaseEligibility(s.state, bird.id).eligible).toBe(true);
    bird.health = 99.4;
    expect(releaseEligibility(s.state, bird.id).eligible).toBe(false);
  });

  it('step 6 always has a Mite Mist path: the guide sample ignores today\'s used dose when RP is short (v1.49)', () => {
    const s = freshEmpty();
    s.state.onboardingStep = 10;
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
    s.state.onboardingStep = 5;
    s.advanceOnboarding('tare');
    expect(s.state.onboardingStep).toBe(6);
    // Bad luck: no RP, no bottle, and today's free sample was already used on another bird.
    s.state.rescuePoints = 0;
    s.state.medCharges.mite_mist = 0;
    s.state.clinicSampleDay = localDayKey(T);
    s.state.clinicSampleUses.mite_mist = BALANCE.OUTCOMES.clinicSampleDose;
    expect(s.clinicSampleAvailable('mite_mist')).toBe(true);
    expect(s.pickMedForBird(special.id, 'mite_mist').ok).toBe(true);
    expect(s.startRecoveryAfterBench(special.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(7);
    // Once the guide is over, the once-a-day limit applies again.
    const after = freshEmpty();
    after.state.onboardingStep = 10;
    after.state.rescuePoints = 0;
    after.state.medCharges.mite_mist = 0;
    after.state.clinicSampleDay = localDayKey(T);
    after.state.clinicSampleUses.mite_mist = BALANCE.OUTCOMES.clinicSampleDose;
    expect(after.clinicSampleAvailable('mite_mist')).toBe(false);
  });

  it('every early guide step has a way forward: free first window, guide bait, and a repair for old saves (v1.49)', () => {
    // Step 2 with no voucher and too little RP: the first guide window is still free.
    const s = freshEmpty();
    s.state.onboardingStep = 2;
    s.state.freeWindowCutVouchers = 0;
    s.state.rescuePoints = 10;
    expect(s.toggleWindow('back', 2, 1).ok).toBe(true);
    expect(s.state.rescuePoints).toBe(10);
    expect(s.state.onboardingStep).toBe(3);
    // Outside the guide the RP price is still required.
    const paid = freshEmpty();
    paid.state.freeWindowCutVouchers = 0;
    paid.state.rescuePoints = 10;
    expect(paid.toggleWindow('back', 2, 1).ok).toBe(false);
    // Step 3 with an empty pantry: one guide gift of Basic Seed Mix makes the trip possible.
    const scout = freshEmpty();
    scout.state.onboardingStep = 3;
    for (const id of Object.keys(scout.state.pantry) as (keyof typeof scout.state.pantry)[]) scout.state.pantry[id] = 0;
    expect(scout.ensureGuideScoutBait()).toBe(true);
    expect(scout.state.pantry.basic_seed).toBe(1);
    expect(scout.ensureGuideScoutBait()).toBe(false); // only once
    expect(scout.startCityTrip('basic_seed').ok).toBe(true);
    // No gift outside step 3, or when some food is left.
    const fed = freshEmpty();
    fed.state.onboardingStep = 3;
    expect(fed.ensureGuideScoutBait()).toBe(false);
    const done = freshEmpty();
    done.state.onboardingStep = 10;
    for (const id of Object.keys(done.state.pantry) as (keyof typeof done.state.pantry)[]) done.state.pantry[id] = 0;
    expect(done.ensureGuideScoutBait()).toBe(false);
  });

  it('repairGuideProgress lifts an old save forward only when the next step is already done (v1.49)', () => {
    const s = freshEmpty();
    s.state.onboardingStep = 10;
    expect(s.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(s.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
    s.state.onboardingStep = 0;
    expect(s.repairGuideProgress()).toBe(false); // seed + water without the cubby: still step 0
    expect(s.placeFurnitureFromBin('cardboard_cubby', 5, 3, 0).ok).toBe(true);
    s.state.onboardingStep = 0;
    expect(s.repairGuideProgress()).toBe(true); // starter kit already down → step 1
    expect(s.state.onboardingStep).toBe(1);
    const seed = s.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    s.bowlAction(seed.id);
    expect(s.state.onboardingStep).toBe(2);
    s.state.onboardingStep = 1;
    expect(s.repairGuideProgress()).toBe(true); // bowl already full → step 2
    expect(s.state.onboardingStep).toBe(2);
    expect(s.toggleWindow('back', 2, 1).ok).toBe(true);
    s.state.onboardingStep = 2;
    expect(s.repairGuideProgress()).toBe(true); // window already cut → step 3
    expect(s.state.onboardingStep).toBe(3);
    expect(s.repairGuideProgress()).toBe(false); // idempotent
    // The same repair runs when a Store is created from a saved state.
    const raw = JSON.parse(JSON.stringify(s.state)) as typeof s.state;
    raw.onboardingStep = 0;
    const loaded = new Store({ state: raw, storage: new MemoryStorage(), rng: seededRng(4), now: () => T });
    expect(loaded.state.onboardingStep).toBe(3);
    // Step 6 with recovery already started: move to the rest step.
    const rec = freshEmpty();
    rec.state.onboardingStep = 10;
    const recBird = rec.qaAddBird({ ailment: 'stringfoot', health: 80, roomId: 'room_1' });
    recBird.careRewarded = true;
    recBird.treatmentStage = 1;
    recBird.pendingTriage = false;
    recBird.healCompleteAtMs = T + 45_000;
    rec.state.onboardingStep = 6;
    expect(rec.repairGuideProgress()).toBe(true);
    expect(rec.state.onboardingStep).toBe(7);
    // A pending triage bird keeps step 6: the Care Bench still has work to do.
    recBird.ailment = 'none';
    recBird.treatmentStage = 0;
    recBird.healCompleteAtMs = null;
    recBird.health = 100;
    recBird.pendingTriage = true;
    rec.state.onboardingStep = 6;
    expect(rec.repairGuideProgress()).toBe(false);
    recBird.pendingTriage = false;
    // Step 7 with the check-up already done (healthy wild guide bird): move to the release step.
    rec.state.onboardingStep = 7;
    expect(rec.repairGuideProgress()).toBe(true);
    expect(rec.state.onboardingStep).toBe(8);
  });

  it('guided entry point: a skipped fresh save starts the full guided tour at Step 1 of 10 and saves at once (v1.50)', () => {
    const storage = new MemoryStorage();
    const s = new Store({ state: emptySave(T), storage, rng: seededRng(31), now: () => T });
    expect(s.skipFirstPlayGuide().ok).toBe(true);
    expect(s.state.onboardingStep).toBe(10);
    expect(s.firstPlayGuideEntryStep()).toBe(0);
    let saved = 0;
    s.onSaved(() => { saved += 1; });
    const res = s.startFirstPlayGuide();
    expect(res.ok).toBe(true);
    expect(res.message).toContain('Step 1 of 10');
    expect(saved).toBe(1);
    expect(s.state.tutorialChoice).toBe('play');
    expect(s.state.onboardingStep).toBe(0);
    const disk = JSON.parse(storage.getItem('mpr_save')!) as { tutorialChoice: string; onboardingStep: number };
    expect(disk.tutorialChoice).toBe('play');
    expect(disk.onboardingStep).toBe(0);
    // Reload: the guide resumes at step 0 and the welcome card does not ask again.
    const reloaded = new Store({ storage, rng: seededRng(31), now: () => T });
    expect(reloaded.state.tutorialChoice).toBe('play');
    expect(reloaded.state.onboardingStep).toBe(0);
  });

  it('guided entry point: a save past room setup enters at Step 4 of 10 and the guided trip brings a Stringfoot patient again (v1.50)', () => {
    const clock = { t: T };
    const s = freshEmpty(() => clock.t, 33);
    s.state.onboardingStep = 10;
    s.state.tutorialChoice = 'skip';
    s.state.firstTripDone = true; // a veteran save: Trip 1 is long over
    expect(s.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(s.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
    expect(s.placeFurnitureFromBin('cardboard_cubby', 5, 3, 0).ok).toBe(true);
    const seed = s.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    s.bowlAction(seed.id);
    expect(s.toggleWindow('back', 2, 1).ok).toBe(true);
    // Not every starter item waits in the Toy Bin anymore: the tour starts at the rescue loop.
    expect(s.firstPlayGuideEntryStep()).toBe(3);
    const res = s.startFirstPlayGuide();
    expect(res.ok).toBe(true);
    expect(res.message).toContain('Step 4 of 10');
    expect(s.state.onboardingStep).toBe(3);
    expect(s.state.tutorialChoice).toBe('play');
    // The scouting trip still has one clear Stringfoot patient, even though Trip 1 is done.
    expect(s.startCityTrip('basic_seed').ok).toBe(true);
    expect(s.state.onboardingStep).toBe(4);
    const patients = s.state.birds.filter((b) => b.roomId === 'city' && b.ailment === 'stringfoot');
    expect(patients.length).toBeGreaterThanOrEqual(1);
    expect(patients[0].needsMiteTreatment).toBe(true);
    expect(s.finishCityCapture(patients[0].id, true).result).toBe('captured');
    expect(s.state.onboardingStep).toBe(5);
    expect(s.returnToRoomFromCity().ok).toBe(true);
    const home = s.state.birds.find((b) => b.id === patients[0].id)!;
    expect(home.roomId).toBe('room_1');
    expect(home.pendingTriage).toBe(true);
    // From here the normal guided bench loop continues at Step 6 (Treat and Place).
    s.advanceOnboarding('tare');
    expect(s.state.onboardingStep).toBe(6);
    // No Mite Mist bottle, no RP, and today's sample used: the guide sample still lets the bird start recovery.
    s.state.rescuePoints = 0;
    s.state.clinicSampleDay = localDayKey(clock.t);
    s.state.clinicSampleUses.mite_mist = BALANCE.OUTCOMES.clinicSampleDose;
    expect(s.pickMedForBird(home.id, 'mite_mist').ok).toBe(true);
    expect(s.startRecoveryAfterBench(home.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(7);
    // The guided wait is 45 s; after it the final check moves to Step 9 (release).
    clock.t += 60_000;
    s.tick(0.1);
    expect(s.finalizeBirdCheckIn(home.id).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(8);
  });

  it('guided entry point: a partial Starter Kit starts at the rescue loop, an active guide resumes, and a full room blocks entry (v1.50)', () => {
    const partial = freshEmpty();
    expect(partial.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    partial.state.onboardingStep = 10;
    partial.state.tutorialChoice = 'skip';
    expect(partial.firstPlayGuideEntryStep()).toBe(3);
    // An already running guide keeps its step: the button only continues it.
    partial.state.onboardingStep = 4;
    partial.state.tutorialChoice = 'play';
    const resume = partial.startFirstPlayGuide();
    expect(resume.ok).toBe(true);
    expect(resume.message).toContain('Step 5 of 10');
    expect(partial.state.onboardingStep).toBe(4);
    // A full active room has no entry step; the start refuses and changes nothing.
    const full = freshEmpty();
    full.state.onboardingStep = 10;
    full.state.tutorialChoice = 'skip';
    for (let i = 0; i < 12; i += 1) full.qaAddBird({ roomId: 'room_1' });
    expect(full.firstPlayGuideEntryStep()).toBeNull();
    const blocked = full.startFirstPlayGuide();
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/full/i);
    expect(full.state.onboardingStep).toBe(10);
    expect(full.state.tutorialChoice).toBe('skip');
  });

  it('treats report the Happiness they add, and a full bird in a messy room names the room mood (v1.48)', () => {
    const s = freshEmpty(() => T, 3);
    s.state.onboardingStep = 10;
    const bird = createBird(
      s.state,
      { roomId: 'room_1', origin: 'wild', morph: 'blue_bar', name: 'Tester', ailment: 'none', health: 100, happiness: 40, trust: 20, lifeStage: 'adult', pos: [2, 0, 2] },
      seededRng(5),
    );
    bird.careRewarded = true;
    bird.treatmentStage = 0;
    bird.healCompleteAtMs = null;
    bird.wrapStyleId = null;
    bird.isContagious = false;
    bird.hasPermanentDisability = false;
    bird.pendingTriage = false;
    s.state.birds.push(bird);
    bird.favFood = 'safflower';
    s.state.pantry.safflower = 5;
    const toasts: string[] = [];
    s.onEvent((ev) => { if (ev.type === 'toast') toasts.push(ev.text); });
    const treatToast = (): string => toasts.filter((x) => x.includes('Tester loved the')).pop() ?? '';
    // First treat: the toast names the real gain, matching what stored Happiness went up by.
    expect(s.handTreatBird(bird.id).ok).toBe(true);
    const gained = Math.round(bird.happiness - 40);
    expect(gained).toBeGreaterThan(0);
    expect(treatToast()).toContain(`+${gained} Happiness`);
    expect(treatToast()).not.toContain('Room mood');
    // Full bird, messy room: stored Happiness is 100, the card's room mood is 92% (7 messes × 1.2 = 8.4).
    bird.happiness = 100;
    s.activeRoom.messes = Array.from({ length: 7 }, (_, i) => ({
      id: `mess_${i}`, kind: 'pellet' as const, x: 1, y: 1, contaminated: false, createdAtSec: 0,
    }));
    expect(s.getBirdMood(bird)).toMatchObject({ messCount: 7, messPenalty: 8.4 });
    expect(Math.round(s.getEffectiveHappiness(bird))).toBe(92);
    expect(s.handTreatBird(bird.id).ok).toBe(true);
    expect(treatToast()).toContain('Happiness is already full (100%)');
    expect(treatToast()).toContain('Room mood is 92% (7 messes)');
    // Sweeping the floor clears the penalty: the room mood is back to the full 100%.
    s.activeRoom.messes = [];
    expect(s.getBirdMood(bird).messCount).toBe(0);
    expect(s.getEffectiveHappiness(bird)).toBe(100);
  });
});
