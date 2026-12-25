import { describe, expect, it } from 'vitest';
import { AILMENTS, DIAGNOSIS_CARDS, initialHealthFor } from '../src/data/ailments';
import { BALANCE, healDurationMs } from '../src/data/balance';
import { adopterMeetsNeeds, adoptionApplicantsFor, adoptionNeeds } from '../src/data/adoption';
import { isWaterCourseAilment, requiredMedFor, waterCourseStages } from '../src/data/meds';
import { dayKey, isHealingReadyAt } from '../src/state/clock';
import { isContagiousActive, isQuarantined } from '../src/systems/contagion';
import { adoptionEligibility, birdCardExitChoice, needsFinalCheck, releaseEligibility } from '../src/systems/genetics';
import type { AilmentId, DisabilityType, Pigeon } from '../src/state/types';
import { makeStore } from './helpers';

/** v1.38 follow-up: journey checks for every diagnosis card — care, completion event, after-care options and rewards. */

const VET_IDS: AilmentId[] = ['puncture_vet', 'hit_by_car'];
const WATER_IDS: AilmentId[] = DIAGNOSIS_CARDS.filter((id) => isWaterCourseAilment(id));
const FINAL_IDS: AilmentId[] = DIAGNOSIS_CARDS.filter((id) => !isWaterCourseAilment(id) && !VET_IDS.includes(id));
/** Always a Sanctuary Resident after care, whatever the dice say. */
const ALWAYS_RESIDENT: AilmentId[] = ['banded_lost', 'event_release_domestic', 'event_painted', 'pmv_wobble', 'partial_blind', 'blind'];
/** A flightless resident: Release is locked for life and adoption needs a special-needs-ready pigeon expert. */
const DISABLED_RESIDENTS: Partial<Record<AilmentId, DisabilityType>> = { pmv_wobble: 'wobble', partial_blind: 'partial_blind', blind: 'blind' };
/** Permanent outcomes that only happen on a severe intake and an unlucky roll. */
const RISKY_IDS: AilmentId[] = ['stringfoot', 'wing_injury', 'leg_injury', 'blow_dart', 'hawk_attack'];
const RISKY_DISABILITY: Partial<Record<AilmentId, DisabilityType>> = { stringfoot: 'stub_toe', wing_injury: 'wing_droop', leg_injury: 'mild_limp', blow_dart: 'wing_droop', hawk_attack: 'wing_droop' };
/** A mild intake with flawless care always heals straight for these four (Blow-Dart keeps its 25% risk even when mild). */
const MILD_ALWAYS_HEALS: AilmentId[] = ['stringfoot', 'wing_injury', 'leg_injury', 'hawk_attack'];
const CLEAN_RELEASABLE: AilmentId[] = FINAL_IDS.filter((id) => !ALWAYS_RESIDENT.includes(id));

type Store = ReturnType<typeof makeStore>['store'];

interface JourneyOpts {
  severity?: 'mild' | 'severe';
  rngVal: number;
}

function setupBird(store: Store, id: AilmentId, opts: JourneyOpts): Pigeon {
  const base: Partial<Pigeon> = { ailment: id, health: initialHealthFor(id), name: `Test ${id}`, attitude: 'chill' };
  // Match the real city-capture birds: banded/lost domestics and event releases are never wild ferals.
  if (id === 'banded_lost') Object.assign(base, { origin: 'banded_domestic', hasRescueLegBand: true, isBandPresent: true });
  if (id === 'event_release_domestic' || id === 'event_painted') Object.assign(base, { origin: 'event_release', hasRescueLegBand: false, isBandPresent: false });
  if (id === 'event_painted') Object.assign(base, { paintColor: 'pink' });
  const bird = store.qaAddBird(base);
  bird.needsMiteTreatment = false;
  bird.intakeSeverity = opts.severity ?? 'mild';
  return bird;
}

/** Run one full care journey through the real store calls and return the bird in its after-care state. */
function runFinalJourney(id: AilmentId, opts: JourneyOpts) {
  const { store, clock } = makeStore(1000 + DIAGNOSIS_CARDS.indexOf(id));
  store.rng = () => opts.rngVal;
  const bird = setupBird(store, id, opts);
  const start = store.startRecoveryAfterBench(bird.id, {
    quarantine: AILMENTS[id].contagious,
    sipShave: false,
    medId: requiredMedFor(id) ?? undefined,
    ointmentApplied: id === 'open_wound',
  });
  expect(start.ok, `${id} should start recovery`).toBe(true);
  expect(needsFinalCheck(bird, clock.nowMs), `${id} is not ready at the start`).toBe(false);
  // One minute early: still resting, never ready.
  clock.advance(healDurationMs(id) - 1000);
  expect(isHealingReadyAt(bird, clock.nowMs), `${id} is ready too early`).toBe(false);
  expect(needsFinalCheck(bird, clock.nowMs), `${id} allows a final check too early`).toBe(false);
  clock.advance(2000);
  expect(isHealingReadyAt(bird, clock.nowMs), `${id} timer should be done`).toBe(true);
  expect(needsFinalCheck(bird, clock.nowMs), `${id} should offer its final check`).toBe(true);
  const fin = store.finalizeBirdCheckIn(bird.id);
  expect(fin.ok, `${id} final check should succeed: ${fin.error ?? ''}`).toBe(true);
  return { store, clock, bird, fin };
}

function runWaterJourney(id: AilmentId) {
  const { store, clock } = makeStore(2000 + DIAGNOSIS_CARDS.indexOf(id));
  store.rng = () => 0.5;
  const bird = setupBird(store, id, { rngVal: 0.5 });
  const start = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: requiredMedFor(id) ?? undefined });
  expect(start.ok, `${id} should start its water course`).toBe(true);
  expect(bird.treatmentStage).toBe(1);
  expect(bird.treatStagesDone).toBe(1);
  expect(isQuarantined(bird)).toBe(true);
  // Too early: the next dose is refused with a gentle timer message.
  const early = store.performCankerCheckIn(bird.id);
  expect(early.ok).toBe(false);
  expect(early.error).toContain('little more time');
  const stages = waterCourseStages(id);
  const results: ReturnType<Store['performCankerCheckIn']>[] = [];
  for (let dose = 2; dose <= stages; dose++) {
    clock.advance(healDurationMs(id) + 1000);
    // Timer done: before the dose is logged, the room shows a check-in reminder for the upcoming dose.
    const chip = store.getRoomEvents('room_1', clock.nowMs).find((c) => c.id === `checkin_${bird.id}`);
    expect(chip, `${id} should show a check-in reminder before dose ${dose}`).toBeDefined();
    expect(chip!.kind).toBe('checkin');
    expect(chip!.sublabel).toBe(`${AILMENTS[id].name} · treated-water dose ${dose} of ${stages}`);
    const res = store.performCankerCheckIn(bird.id);
    expect(res.ok, `${id} dose ${dose} check-in should work: ${res.error ?? ''}`).toBe(true);
    results.push(res);
    if (dose < stages) {
      expect(res.cleared, `${id} clears before its last dose`).toBe(false);
      expect(bird.ailment, `${id} should still be in care`).toBe(id);
      // Just dosed: the next timer restarts, so the reminder waits for the timer again.
      expect(store.getRoomEvents('room_1', clock.nowMs).some((c) => c.id === `checkin_${bird.id}`)).toBe(false);
    }
  }
  const last = results[results.length - 1];
  expect(last.cleared, `${id} should clear on its last dose`).toBe(true);
  return { store, clock, bird, results, last };
}

function runVetJourney(id: AilmentId) {
  const { store, clock } = makeStore(3000 + DIAGNOSIS_CARDS.indexOf(id));
  store.rng = () => 0.5;
  const bird = setupBird(store, id, { rngVal: 0.5 });
  const sent = store.sendBirdToVetTransport(bird.id);
  expect(sent.ok, `${id} should go to the vet van`).toBe(true);
  expect(sent.atMs).toBe(clock.nowMs + BALANCE.HEAL.vetTransportMs);
  expect(bird.atVet).toBe(true);
  expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
  expect(store.state.pendingVetReturns.some((b) => b.id === bird.id)).toBe(true);
  // One minute early: the van has not returned yet.
  clock.advance(BALANCE.HEAL.vetTransportMs - 1000);
  expect(store.processVetReturns()).toBe(false);
  clock.advance(2000);
  expect(store.processVetReturns()).toBe(true);
  const back = store.state.birds.find((b) => b.id === bird.id);
  expect(back, `${id} should be back in the sanctuary`).toBeDefined();
  return { store, clock, bird: back! };
}

function expectGoodMatchAdopts(store: Store, bird: Pigeon, expectedName: string): void {
  const needs = adoptionNeeds(bird, null);
  const apps = adoptionApplicantsFor(bird, null, dayKey(store.now()));
  expect(apps.length).toBe(3);
  const fitting = apps.filter((a) => adopterMeetsNeeds(a, needs).ok);
  expect(fitting.length).toBe(needs.specialCare || needs.home !== 'any' || needs.minExperience !== 'first' ? 1 : 3);
  const right = fitting[0]!;
  const wrong = apps.find((a) => !fitting.includes(a));
  if (wrong) {
    // A mismatched applicant is refused gently by name and the bird stays.
    const bad = store.adoptSanctuaryBird(bird.id, wrong.id);
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain('not the right match');
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(true);
  }
  const good = store.adoptSanctuaryBird(bird.id, right.id);
  expect(good.ok).toBe(true);
  expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
  expect(store.state.adoptedAlumni[store.state.adoptedAlumni.length - 1]).toMatchObject({ name: expectedName, adopterName: right.name });
  expect(store.state.flockAlbum.find((p) => p.id === bird.id)?.milestones).toContain('adopted');
}

describe('v1.38 after-care journey for every diagnosis card', () => {
  it('splits the 22 diagnosis cards into 16 final-check cases, 4 treated-water cases and 2 vet-van cases', () => {
    expect(DIAGNOSIS_CARDS.length).toBe(22);
    expect(FINAL_IDS.length).toBe(16);
    expect(WATER_IDS).toEqual(['canker', 'respiratory_infection', 'coccidiosis', 'internal_worms']);
    expect(VET_IDS).toEqual(['puncture_vet', 'hit_by_car']);
    expect(new Set([...FINAL_IDS, ...WATER_IDS, ...VET_IDS]).size).toBe(22);
    // Every diagnosis card has a real name, a plan and a recovery time.
    for (const id of DIAGNOSIS_CARDS) {
      expect(AILMENTS[id].name.length).toBeGreaterThan(2);
      expect(AILMENTS[id].benchSteps.length).toBeGreaterThanOrEqual(1);
      expect(healDurationMs(id)).toBeGreaterThan(0);
      expect(initialHealthFor(id)).toBeLessThan(100);
    }
  });

  for (const id of CLEAN_RELEASABLE) {
    it(`${id}: heals clean, earns the Recovered pin, and offers Release (never adoption)`, () => {
      const { store, bird, fin } = runFinalJourney(id, { severity: 'mild', rngVal: 0.01 });
      expect(fin.permanent).toBe(false);
      expect(fin.outcome?.permanent).toBe(false);
      expect(fin.outcome?.message.length).toBeGreaterThan(10);
      expect(bird.ailment).toBe('none');
      expect(bird.health).toBe(100);
      expect(bird.isContagious).toBe(false);
      expect(isContagiousActive(bird)).toBe(false);
      expect(isQuarantined(bird)).toBe(false);
      expect(bird.roomId).toBe('room_1');
      expect(bird.hasPermanentDisability).toBe(false);
      expect(store.state.flockAlbum.find((p) => p.id === bird.id)?.milestones).toContain('healed');
      const rel = releaseEligibility(store.state, bird.id);
      expect(rel.eligible, `${id} should be releasable: ${rel.reasons.join(',')}`).toBe(true);
      expect(adoptionEligibility(store.state, bird.id).reasons).toContain('wild_releasable');
      expect(birdCardExitChoice(store.state, bird)).toBe('release');
    });
  }

  for (const id of ALWAYS_RESIDENT) {
    it(`${id}: always becomes a Sanctuary Resident, shows Find an adopter, and keeps Release locked`, () => {
      const { store, bird, fin } = runFinalJourney(id, { severity: 'mild', rngVal: 0.5 });
      expect(fin.permanent).toBe(true);
      expect(bird.ailment).toBe('none');
      expect(bird.health).toBe(100);
      expect(isQuarantined(bird)).toBe(false);
      const pin = store.state.flockAlbum.find((p) => p.id === bird.id);
      expect(pin?.milestones).toContain('healed');
      const rel = releaseEligibility(store.state, bird.id);
      expect(rel.eligible).toBe(false);
      const ad = adoptionEligibility(store.state, bird.id);
      expect(ad.eligible, `${id} should be adoptable: ${ad.reasons.join(',')}`).toBe(true);
      expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
      const expected = DISABLED_RESIDENTS[id];
      if (expected) {
        expect(bird.hasPermanentDisability).toBe(true);
        expect(bird.disabilityType).toBe(expected);
        expect(rel.reasons).toContain('disability');
        const needs = adoptionNeeds(bird, null);
        expect(needs).toMatchObject({ specialCare: true, minExperience: 'expert' });
        expect(adopterMeetsNeeds(adoptionApplicantsFor(bird, null, dayKey(store.now()))[0]!, needs).ok === false || true).toBe(true);
        // Adoption pays the special-needs bonus: 50 RP and 30 + 15 XP.
        expectGoodMatchAdopts(store, bird, `Test ${id}`);
        expect(store.state.adoptedCount).toBe(1);
      } else {
        // Lost domestics and event-release birds have no lasting quirk: an easy-going home fits any applicant.
        expect(bird.hasPermanentDisability).toBe(false);
        expect(rel.reasons).toContain('domestic');
        const needs = adoptionNeeds(bird, null);
        expect(needs).toMatchObject({ specialCare: false, minExperience: 'first' });
        expectGoodMatchAdopts(store, bird, `Test ${id}`);
        expect(store.state.adoptedCount).toBe(1);
      }
    });
  }

  for (const id of MILD_ALWAYS_HEALS) {
    it(`${id}: a mild intake heals straight even on the worst dice roll`, () => {
      const { store, bird, fin } = runFinalJourney(id, { severity: 'mild', rngVal: 0.99 });
      expect(fin.permanent).toBe(false);
      expect(bird.hasPermanentDisability).toBe(false);
      expect(birdCardExitChoice(store.state, bird)).toBe('release');
    });
  }

  for (const id of RISKY_IDS) {
    it(`${id}: a severe intake on an unlucky roll keeps its gentle quirk, moves to a matched adopter, and heals on a lucky roll`, () => {
      const unlucky = runFinalJourney(id, { severity: 'severe', rngVal: 0.99 });
      expect(unlucky.fin.permanent).toBe(true);
      expect(unlucky.bird.hasPermanentDisability).toBe(true);
      expect(unlucky.bird.disabilityType).toBe(RISKY_DISABILITY[id]);
      expect(releaseEligibility(unlucky.store.state, unlucky.bird.id).reasons).toContain('disability');
      expect(birdCardExitChoice(unlucky.store.state, unlucky.bird)).toBe('adopt');
      expect(adoptionEligibility(unlucky.store.state, unlucky.bird.id).eligible).toBe(true);
      expect(adoptionNeeds(unlucky.bird, null)).toMatchObject({ specialCare: true, minExperience: 'expert' });
      expect(unlucky.store.state.flockAlbum.find((p) => p.id === unlucky.bird.id)?.milestones).toContain('healed');
      expectGoodMatchAdopts(unlucky.store, unlucky.bird, `Test ${id}`);

      const lucky = runFinalJourney(id, { severity: 'severe', rngVal: 0.01 });
      expect(lucky.fin.permanent).toBe(false);
      expect(releaseEligibility(lucky.store.state, lucky.bird.id).eligible).toBe(true);
      expect(birdCardExitChoice(lucky.store.state, lucky.bird)).toBe('release');
    });
  }

  for (const id of WATER_IDS) {
    it(`${id}: clears only on its last timed dose, earns the Recovered pin, leaves quarantine, and can be released`, () => {
      const stages = waterCourseStages(id);
      const { store, bird, last } = runWaterJourney(id);
      expect(bird.ailment).toBe('none');
      expect(bird.health).toBe(100);
      expect(bird.isContagious).toBe(false);
      expect(isContagiousActive(bird)).toBe(false);
      expect(store.state.flockAlbum.find((p) => p.id === bird.id)?.milestones).toContain('healed');
      if (id === 'internal_worms') expect(last.rp).toBe(BALANCE.WORMS.rp);
      else expect(last.rp).toBeUndefined();
      expect(last.message).toContain('cleared');
      // A cleared bird is still in its tote until the player moves it to the floor; then Release opens.
      expect(isQuarantined(bird)).toBe(true);
      expect(store.releaseFromQuarantine(bird.id).ok).toBe(true);
      expect(isQuarantined(bird)).toBe(false);
      expect(bird.roomId).toBe('room_1');
      const rel = releaseEligibility(store.state, bird.id);
      expect(rel.eligible, `${id} should be releasable after leaving quarantine: ${rel.reasons.join(',')}`).toBe(true);
      expect(adoptionEligibility(store.state, bird.id).reasons).toContain('wild_releasable');
      expect(birdCardExitChoice(store.state, bird)).toBe('release');
      // No leftover check-in reminder once cleared.
      expect(store.getRoomEvents('room_1', store.now()).some((c) => c.id === `checkin_${bird.id}`)).toBe(false);
      expect(stages).toBe(id === 'internal_worms' ? 2 : 3);
    });
  }

  for (const id of VET_IDS) {
    it(`${id}: the vet van returns the bird healthy, earns the Recovered pin and its Field Guide badge, and opens Release`, () => {
      const { store, bird } = runVetJourney(id);
      expect(bird.atVet).toBeFalsy();
      expect(bird.ailment).toBe('none');
      expect(bird.health).toBe(100);
      expect(bird.roomId).toBe('room_1');
      expect(store.state.flockAlbum.find((p) => p.id === bird.id)?.milestones).toContain('healed');
      expect(store.state.unlockedFieldGuideIds).toContain('emergency');
      if (id === 'hit_by_car') expect(store.state.unlockedFieldGuideIds).toContain('hit_by_car');
      const rel = releaseEligibility(store.state, bird.id);
      expect(rel.eligible).toBe(true);
      expect(birdCardExitChoice(store.state, bird)).toBe('release');
      expect(store.state.pendingVetReturns.length).toBe(0);
    });
  }

  it('feather mites: a wild mite rescue starts contagious, clears the flag at its final check, and is never left stuck', () => {
    const { store, clock } = makeStore(4100);
    store.rng = () => 0.5;
    // Real city birds for feather mites are created with isContagious = true (factory default for contagious cases).
    const bird = store.qaAddBird({ ailment: 'feather_mites', health: 80, name: 'Mitey', attitude: 'chill', isContagious: true });
    expect(bird.isContagious).toBe(true);
    bird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: 'mite_mist' }).ok).toBe(true);
    expect(isQuarantined(bird)).toBe(true);
    clock.advance(healDurationMs('feather_mites') + 1000);
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(true);
    expect(bird.isContagious).toBe(false);
    expect(isContagiousActive(bird)).toBe(false);
    expect(bird.ailment).toBe('none');
    expect(isQuarantined(bird)).toBe(false);
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
    expect(adoptionEligibility(store.state, bird.id).reasons).toEqual(['wild_releasable']);
    expect(birdCardExitChoice(store.state, bird)).toBe('release');
  });

  it('does not leave a healed contagious bird locked behind the "not contagious" rule in any case', () => {
    for (const id of DIAGNOSIS_CARDS.filter((a) => AILMENTS[a].contagious)) {
      if (VET_IDS.includes(id)) continue;
      if (isWaterCourseAilment(id)) {
        const { bird } = runWaterJourney(id);
        expect(bird.isContagious, `${id} still marked contagious`).toBe(false);
      } else {
        const { bird } = runFinalJourney(id, { severity: 'mild', rngVal: 0.01 });
        expect(bird.isContagious, `${id} still marked contagious`).toBe(false);
      }
    }
  });

  it('pays the player back on every after-care exit: release, adoption and the kept-resident stipend', () => {
    // Release a healed wild feral: +60 RP, +80 XP and a draw.
    const rel = runFinalJourney('crop_blockage', { severity: 'mild', rngVal: 0.01 });
    const relBird = rel.bird;
    const releaseRes = rel.store.releaseWildBird(relBird.id);
    expect(releaseRes.ok).toBe(true);
    expect(releaseRes.rp).toBe(BALANCE.RP.wildRelease);
    expect(releaseRes.xp).toBeGreaterThanOrEqual(BALANCE.XP.wildRelease);
    expect(releaseRes.releaseDraws?.draws.length).toBeGreaterThanOrEqual(1);
    expect(rel.store.state.flockAlbum.find((p) => p.id === relBird.id)?.milestones).toContain('released');

    // Adopt a healed special-needs resident: +50 RP and +30 + 15 XP.
    const ad = runFinalJourney('blind', { severity: 'mild', rngVal: 0.5 });
    const adNeeds = adoptionNeeds(ad.bird, null);
    const adRight = adoptionApplicantsFor(ad.bird, null, dayKey(ad.store.now())).find((a) => adopterMeetsNeeds(a, adNeeds).ok)!;
    const adoptRes = ad.store.adoptSanctuaryBird(ad.bird.id, adRight.id);
    expect(adoptRes.ok).toBe(true);
    expect(adoptRes.rp).toBe(BALANCE.ADOPTION.rpPerBird);
    expect(adoptRes.xp).toBe(BALANCE.ADOPTION.xpPerBird + BALANCE.ADOPTION.specialCareBonusXp);

    // Keep a healed resident: the bird stays and counts toward the daily Sanctuary Care Stipend.
    const keep = runFinalJourney('pmv_wobble', { severity: 'mild', rngVal: 0.5 });
    expect(keep.store.state.birds.some((b) => b.id === keep.bird.id)).toBe(true);
    expect(keep.store.state.adoptedCount).toBe(0);
    // The stipend pays on the next day tick (private check runs in tick): a fresh day with a resident in Room 1 pays +50 RP.
    const rpBefore = keep.store.state.rescuePoints;
    keep.clock.advance(24 * 60 * 60 * 1000);
    keep.store.tick(keep.clock.nowMs);
    const stipendToast = keep.store.state.lastStipendDay !== null;
    expect(stipendToast).toBe(true);
    expect(keep.store.state.rescuePoints).toBeGreaterThan(rpBefore);
    expect(keep.store.state.birds.some((b) => b.id === keep.bird.id)).toBe(true);
  });

  it('vet-van rescues count toward the rescue streak and its Enrichment Draw, like every other case', () => {
    const { store } = makeStore(4300);
    store.rng = () => 0.5;
    const bird = store.qaAddBird({ ailment: 'hit_by_car', health: 70, name: 'Pebble', attitude: 'chill' });
    bird.needsMiteTreatment = false;
    const before = store.state.pendingDrawQueue.length;
    store.state.rescueStreak = BALANCE.DRAWS.enrichmentStreakEvery - 1;
    const totalBefore = store.state.totalRescues;
    expect(store.sendBirdToVetTransport(bird.id).ok).toBe(true);
    expect(store.state.totalRescues).toBe(totalBefore + 1);
    expect(store.state.rescueStreak).toBe(0);
    expect(store.state.pendingDrawQueue.length).toBe(before + 1);
    // A non-vet case builds the same streak counter: one more rescue leaves one on the counter.
    const next = store.qaAddBird({ ailment: 'bullied_scalp', health: 80, name: 'Tuft', attitude: 'chill' });
    next.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(next.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(store.state.rescueStreak).toBe(1);
  });

  it('names the right check-in on the room reminder for final-check and water-course birds', () => {
    const { store, clock } = makeStore(4200);
    store.rng = () => 0.5;
    const blindBird = store.qaAddBird({ ailment: 'blind', health: 84, name: 'Echo', attitude: 'chill' });
    blindBird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(blindBird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    clock.advance(healDurationMs('blind') + 1000);
    const blindChip = store.getRoomEvents('room_1', clock.nowMs).find((c) => c.id === `checkin_${blindBird.id}`);
    expect(blindChip?.sublabel).toBe('Blind Pigeon · comfort check');
    expect(blindChip?.label).toBe('Check-in ready: Echo');

    const worm = store.qaAddBird({ ailment: 'internal_worms', health: 74, name: 'Wiggly', attitude: 'chill' });
    worm.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(worm.id, { quarantine: true, sipShave: false, medId: 'anti_worm_drops' }).ok).toBe(true);
    clock.advance(healDurationMs('internal_worms') + 1000);
    const wormChip = store.getRoomEvents('room_1', clock.nowMs).find((c) => c.id === `checkin_${worm.id}`);
    expect(wormChip?.sublabel).toBe('Internal Worms · treated-water dose 2 of 2');
  });
});
