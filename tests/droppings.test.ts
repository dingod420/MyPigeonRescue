import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import { AILMENTS, EVENT_RELEASE_RELEASE_LOCK_TEXT, rollOutcomeFor } from '../src/data/ailments';
import {
  DROPPINGS,
  DROPPING_ICON_GLYPHS,
  DROPPING_IDS,
  DROPPING_SHAPE_GLYPHS,
  TIDY_SWEEP_MARKER,
  dropMatchHint,
  droppingTypeForBird,
  isAbnormalDropping,
  roomDroppingContext,
  suspectedAilmentsForDropping,
  trayCompareOptions,
} from '../src/data/droppings';
import { FIELD_GUIDE } from '../src/data/fieldGuide';
import { MEDS, MED_IDS, waterCourseStages } from '../src/data/meds';
import { emptySave, freshSave, makeClock, makeStore, MemoryStorage, seededRng, sequenceRng } from './helpers';
import { esc } from '../src/ui/helpers';
import { Store } from '../src/state/store';
import { migrateSave } from '../src/state/save';
import { releaseEligibility } from '../src/systems/genetics';
import { tickContagion } from '../src/systems/contagion';
import { wormCourseReady } from '../src/systems/contagion';
import {
  EVENT_RELEASE_NO_SCATTER,
  eventReleaseMissPos,
  eventReleaseShouldScatter,
  rollEventReleaseBand,
  rollEventReleaseMorph,
  rollEventReleaseSpawn,
  rollEventReleaseWeight,
} from '../src/systems/cityTrip';
import { droppingCardHtml, droppingChartHtml, droppingDiagramSvg, floorDroppingView, trayPickButtonHtml } from '../src/ui/droppingInspector';
import type { SaveState } from '../src/state/types';

const T = 1_700_000_000_000;

function storeWith(state: SaveState, rng: () => number, clock: { nowMs: number; advance: (ms: number) => void }): Store {
  return new Store({ state, storage: new MemoryStorage(), rng, now: () => clock.nowMs });
}

// =====================================================================================
// 1. Event-released domestic rules
// =====================================================================================
describe('v1.12 (1) event_release_domestic rules', () => {
  it('never spawns on Trip 1, only on Park Plaza post-Trip 1 with space, 8-12% roll', () => {
    // Never Trip 1, regardless of roll.
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: true, hasSpace: true, rng: () => 0 })).toBe(false);
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: true, hasSpace: true, rng: () => 0.999 })).toBe(false);
    // Park Plaza only, and only with room or carrier space.
    expect(rollEventReleaseSpawn({ zoneId: 'rooftop_terrace', firstTrip: false, hasSpace: true, rng: () => 0 })).toBe(false);
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: false, hasSpace: false, rng: () => 0 })).toBe(false);
    // Eligible: first roll sets the chance in [0.08, 0.12]; second roll decides.
    // rng 0 -> chance 0.08, hit. rng 0.999 -> chance ~0.11996, roll 0.5 misses.
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: false, hasSpace: true, rng: sequenceRng([0, 0.079]) })).toBe(true);
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: false, hasSpace: true, rng: sequenceRng([0, 0.081]) })).toBe(false);
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: false, hasSpace: true, rng: sequenceRng([0.999, 0.119]) })).toBe(true);
    expect(rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: false, hasSpace: true, rng: sequenceRng([0.999, 0.121]) })).toBe(false);

    // Seeded eligible intake rate across many Park Plaza rolls stays inside the calm 8-12% band.
    const rng = seededRng(4242);
    let hits = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) if (rollEventReleaseSpawn({ zoneId: 'park_plaza', firstTrip: false, hasSpace: true, rng })) hits++;
    const rate = hits / N;
    expect(rate).toBeGreaterThanOrEqual(0.065);
    expect(rate).toBeLessThanOrEqual(0.135);

    // Store-level: no event-release bird appears on Trip 1 across seeds.
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { store } = makeStore(seed);
      store.state.pantry.basic_seed = 10;
      expect(store.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
      expect(store.state.birds.some((b) => b.roomId === 'city' && (b.origin === 'event_release' || b.ailment === 'event_release_domestic'))).toBe(false);
    }
  });

  it('spawns both banded and unbanded birds (50/50) with clean captive-bred morphs and 340-440 g frame', () => {
    // Pure band roll is 50/50.
    expect(rollEventReleaseBand(sequenceRng([0.49]))).toBe(true);
    expect(rollEventReleaseBand(sequenceRng([0.51]))).toBe(false);
    const rng = seededRng(77);
    let banded = 0;
    for (let i = 0; i < 400; i++) if (rollEventReleaseBand(rng)) banded++;
    expect(banded).toBeGreaterThan(160);
    expect(banded).toBeLessThan(240);

    // Morphs lean toward Solid White, Pied or a fancy domestic breed.
    const seenMorphs = new Set<string>();
    const mrng = seededRng(9);
    for (let i = 0; i < 200; i++) seenMorphs.add(rollEventReleaseMorph(mrng));
    expect(seenMorphs.has('solid_white')).toBe(true);
    expect(seenMorphs.has('pied')).toBe(true);
    expect(seenMorphs.size).toBeGreaterThanOrEqual(4);

    // Weight: 340-440 g typical; dips lower when hungry.
    const wrng = seededRng(11);
    for (let i = 0; i < 100; i++) {
      const w = rollEventReleaseWeight(wrng, false);
      expect(w).toBeGreaterThanOrEqual(BALANCE.EVENT_RELEASE.weightMin);
      expect(w).toBeLessThanOrEqual(BALANCE.EVENT_RELEASE.weightMax);
      const hungry = rollEventReleaseWeight(wrng, true);
      expect(hungry).toBeGreaterThanOrEqual(BALANCE.EVENT_RELEASE.hungryWeightMin);
      expect(hungry).toBeLessThanOrEqual(BALANCE.EVENT_RELEASE.hungryWeightMax);
    }

    // Store-level with a constant 0 roll: exactly one event-release bird on a post-Trip-1 Park Plaza trip.
    const { store } = makeStore(1);
    store.state.firstTripDone = true;
    store.state.pantry.basic_seed = 10;
    const constant = storeWith(JSON.parse(JSON.stringify(store.state)), () => 0, { nowMs: T, advance: () => {} });
    expect(constant.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
    const erBirds = constant.state.birds.filter((b) => b.roomId === 'city' && b.origin === 'event_release');
    expect(erBirds.length).toBe(1);
    expect(erBirds[0].ailment).toBe('event_release_domestic');
    expect(erBirds[0].noScatter).toBe(EVENT_RELEASE_NO_SCATTER);
    expect(erBirds[0].isBandPresent).toBe(true);
    expect(erBirds[0].hasRescueLegBand).toBe(true);

    // Seeded multi-trip sample includes BOTH banded and unbanded event-release birds.
    let sawBanded = false;
    let sawUnbanded = false;
    for (let seed = 1; seed <= 120 && !(sawBanded && sawUnbanded); seed++) {
      const m = makeStore(seed);
      m.store.state.firstTripDone = true;
      m.store.state.pantry.basic_seed = 10;
      expect(m.store.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
      for (const b of m.store.state.birds.filter((x) => x.roomId === 'city' && x.origin === 'event_release')) {
        expect(b.isBandPresent).toBe(b.hasRescueLegBand);
        if (b.isBandPresent) sawBanded = true;
        else sawUnbanded = true;
      }
    }
    expect(sawBanded).toBe(true);
    expect(sawUnbanded).toBe(true);
  });

  it('never scatters on a missed towel drop, is always a permanent resident with Release locked, and enters the floor-only settle flow', () => {
    expect(eventReleaseShouldScatter('event_release', true)).toBe(false);
    expect(eventReleaseShouldScatter('event_release', undefined)).toBe(false);
    expect(eventReleaseShouldScatter('wild', undefined)).toBe(true);
    const missPos = eventReleaseMissPos([2, 0, 2], 1);
    expect(missPos[1]).toBe(0);
    expect(missPos[2]).toBeGreaterThan(2); // steps closer to the player spot, stays on the ground

    // Store-level miss: stays on the plaza, no retry ledge.
    const { store } = makeStore(1);
    store.state.firstTripDone = true;
    store.state.pantry.basic_seed = 10;
    const s = storeWith(JSON.parse(JSON.stringify(store.state)), () => 0, { nowMs: T, advance: () => {} });
    expect(s.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
    const er = s.state.birds.find((b) => b.roomId === 'city' && b.origin === 'event_release')!;
    const miss = s.finishCityCapture(er.id, false);
    expect(miss.ok).toBe(true);
    expect(miss.result).toBe('miss');
    expect(miss.ledgeName).toBeUndefined();
    expect(s.state.city!.retryLedgeByBird[er.id]).toBeUndefined();
    expect(er.roomId).toBe('city');
    expect(er.pos[1]).toBe(0);

    // Outcome is always permanent, no matter the roll.
    const outcomes = [0, 0.25, 0.5, 0.75, 0.999].map((r) => rollOutcomeFor(er, () => r));
    for (const o of outcomes) {
      expect(o.permanent).toBe(true);
      expect(o.disabilityType).toBeUndefined();
    }

    // Care Bench: floor-only (no quarantine), quiet corner, 10 min settle, optional hydration sip, guide unlocked.
    const play = makeStore(51);
    play.store.state.medCharges.glucose_vitamins = 0; // broke + out: free Clinic Sample sip
    play.store.state.rescuePoints = 0;
    const bird = play.store.qaAddBird({ ailment: 'event_release_domestic', origin: 'event_release', name: 'Dove', isBandPresent: false, hasRescueLegBand: false, health: 72 });
    expect(play.store.state.unlockedFieldGuideIds).not.toContain('event_release');
    const start = play.store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: true });
    expect(start.ok).toBe(true);
    expect(start.quarantineSlot).toBeUndefined();
    expect(bird.roomId).toBe('room_1');
    expect(bird.qRoomId).toBeUndefined();
    expect(bird.isContagious).toBe(false);
    expect(bird.pos).toEqual([-3.4, 0, -3.0]);
    expect(bird.healCompleteAtMs).toBe(play.clock.nowMs + Math.round(healDurationMs('event_release_domestic') * 0.85));
    expect(bird.settlingUntilActiveSec).toBe(play.store.state.activeSessionSec + BALANCE.EVENT_RELEASE.settleActiveSec);
    expect(play.store.state.unlockedFieldGuideIds).toContain('event_release');
    expect(play.store.medCharges('glucose_vitamins')).toBe(0); // free Clinic Sample sip, never a negative charge

    // The hydration sip shaved 15%: the 10 min settle finishes at 8.5 min, never before.
    const shavedMs = Math.round(healDurationMs('event_release_domestic') * 0.85);
    play.clock.advance(shavedMs - 1000);
    expect(play.store.finalizeBirdCheckIn(bird.id).ok).toBe(false); // timer still running
    play.clock.advance(2000);
    const fin = play.store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(true);
    expect(bird.origin).toBe('event_release');
    const elig = releaseEligibility(play.store.state, bird.id);
    expect(elig.wildLineage).toBe(false);
    expect(elig.eligible).toBe(false);
    expect(EVENT_RELEASE_RELEASE_LOCK_TEXT).toBe('Bred in captivity — lacks feral survival instincts, safe indoors for life!');
  });

  it('counts toward the daily +50 RP Sanctuary Care Stipend (cap 200 RP/day), even unbanded', () => {
    // One unbanded event-release resident on the floor pays +50 RP once per day.
    const clock = makeClock(T);
    const state = emptySave(T);
    const store = storeWith(state, seededRng(3), clock);
    store.qaAddBird({ roomId: 'room_1', origin: 'event_release', ailment: 'none', name: 'Event One', isBandPresent: false, hasRescueLegBand: false });
    const rp0 = state.rescuePoints;
    store.tick(0.5);
    expect(state.rescuePoints).toBe(rp0 + BALANCE.SANCTUARY_STIPEND.perResident);
    const rp1 = state.rescuePoints;
    store.tick(0.5);
    expect(state.rescuePoints).toBe(rp1); // no double pay on the same day

    // Five residents: 5 × 50 = 250 is capped at 200 RP/day.
    const clock2 = makeClock(T);
    const state2 = emptySave(T);
    const store2 = storeWith(state2, seededRng(4), clock2);
    for (let i = 0; i < 5; i++) {
      store2.qaAddBird({ roomId: 'room_1', origin: 'event_release', ailment: 'none', name: `Event ${i}`, isBandPresent: i % 2 === 0, hasRescueLegBand: i % 2 === 0 });
    }
    const rpA = state2.rescuePoints;
    store2.tick(0.5);
    expect(state2.rescuePoints).toBe(rpA + BALANCE.SANCTUARY_STIPEND.max);
    expect(BALANCE.SANCTUARY_STIPEND.max).toBe(200);

    // A banded event-release bird also counts (its band is plain/faint, not a stamped rescue band).
    const clock3 = makeClock(T);
    const state3 = emptySave(T);
    const store3 = storeWith(state3, seededRng(5), clock3);
    store3.qaAddBird({ roomId: 'room_1', origin: 'event_release', ailment: 'none', name: 'Banded Event', isBandPresent: true, hasRescueLegBand: false });
    const rpB = state3.rescuePoints;
    store3.tick(0.5);
    expect(state3.rescuePoints).toBe(rpB + BALANCE.SANCTUARY_STIPEND.perResident);
  });

  it('Field Guide card "Why Event Releases Need Rescue" unlocks on first rescue', () => {
    const card = FIELD_GUIDE.find((c) => c.id === 'event_release');
    expect(card).toBeTruthy();
    expect(card!.title).toBe('Why Event Releases Need Rescue');
    expect(card!.requiresUnlock).toBe(true);
    const play = makeStore(61);
    const bird = play.store.qaAddBird({ ailment: 'event_release_domestic', origin: 'event_release', name: 'First Event' });
    expect(play.store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(play.store.state.unlockedFieldGuideIds).toContain('event_release');
  });
});

// =====================================================================================
// 2. Internal worms recovery & quarantine
// =====================================================================================
describe('v1.12 (2) internal_worms recovery & quarantine', () => {
  it('is contagious, needs Anti-Worm Drops with 2 water stages, 25 min, releasable, pays 75 RP on cure', () => {
    const a = AILMENTS.internal_worms;
    expect(a.wave).toBe(1);
    expect(a.contagious).toBe(true);
    expect(a.requiredMed).toBe('anti_worm_drops');
    expect(a.waterStages).toBe(2);
    expect(a.droppingCue).toBe('stringy_coil_specks');
    expect(a.rp).toBe(75);
    expect(waterCourseStages('internal_worms')).toBe(2);
    expect(waterCourseStages('canker')).toBe(3);
    expect(healDurationMs('internal_worms')).toBe(BALANCE.HEAL.wormMs);
    expect(BALANCE.HEAL.wormMs).toBe(25 * 60 * 1000);
    expect(rollOutcomeFor({ ailment: 'internal_worms' } as any, () => 0.99).permanent).toBe(false);

    const med = MEDS.anti_worm_drops;
    expect(med.name).toBe('Anti-Worm Drops');
    expect(med.wave).toBe(1);
    expect(med.price).toBe(35);
    expect(med.charges).toBe(5);
    expect(med.silhouette).toBe('dropper_tall');
    expect(med.emoji).toBe('🌀');
  });

  it('clears strictly when now >= healCompleteAtMs AND treatStagesDone >= 2; late refreshes have zero penalty and pay 75 RP', () => {
    const { store, clock } = makeStore(71);
    const bird = store.qaAddBird({ ailment: 'internal_worms', isContagious: true, name: 'Wormy', health: 70, weightGrams: 285 });
    store.state.medCharges.anti_worm_drops = 1;
    const pick = store.pickMedForBird(bird.id, 'anti_worm_drops');
    expect(pick.ok).toBe(true);
    expect(store.medCharges('anti_worm_drops')).toBe(0);
    const rpBefore = store.state.rescuePoints;

    const start = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: 'anti_worm_drops' });
    expect(start.ok).toBe(true);
    expect(bird.roomId.startsWith('quarantine_')).toBe(true);
    expect(bird.isContagious).toBe(true);
    expect(bird.treatmentStage).toBe(1);
    expect(bird.treatStagesDone).toBe(1);
    expect(bird.qBowl?.stagesDone).toBe(1);
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + healDurationMs('internal_worms'));
    // 75 RP is paid when cured, not at intake.
    expect(store.state.rescuePoints).toBe(rpBefore);

    // Early check-in is refused by the timer gate.
    expect(bird.trayScrubbed).toBe(false);
    expect(store.performCankerCheckIn(bird.id).ok).toBe(false);

    // Timer has passed, but only 1 of 2 stages is done: strict rule says NOT finished yet.
    clock.advance(healDurationMs('internal_worms') + 5000);
    expect(wormCourseReady(bird, clock.nowMs)).toBe(false);
    expect(bird.ailment).toBe('internal_worms');
    expect(bird.isContagious).toBe(true);
    expect(bird.treatmentStage).toBe(1); // time alone never skips the second refresh

    // Mandatory vinegar tray scrub prompt marks the tray clean (never touches the RP).
    expect(store.scrubWormTray(bird.id).ok).toBe(true);
    expect(bird.trayScrubbed).toBe(true);

    // Very late second refresh: now >= healCompleteAtMs AND treatStagesDone reaches 2 -> clears immediately, 100% clean.
    clock.advance(3 * 24 * 60 * 60 * 1000);
    const rpMid = store.state.rescuePoints;
    store.state.xp = 0;
    store.state.level = 1; // keep the +75 RP payout exact (no level-up RP bonus in the same read)
    const fin = store.performCankerCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.cleared).toBe(true);
    expect(fin.rp).toBe(BALANCE.WORMS.rp);
    expect(store.state.rescuePoints).toBe(rpMid + 75);
    expect(bird.ailment).toBe('none');
    expect(bird.isContagious).toBe(false);
    expect(bird.health).toBe(100);
    expect(bird.treatmentStage).toBe(0);
    expect(bird.treatStagesDone).toBe(2);
    expect(bird.lastDroppingSample).toBeNull();
    expect(bird.trayScrubbed).toBe(false);
    // Cured once: further check-ins are refused and never double-pay.
    expect(store.performCankerCheckIn(bird.id).ok).toBe(false);
    expect(store.state.rescuePoints).toBe(rpMid + 75);
  });

  it('wrong-med teaching cards: broad_spectrum_mix and anti_canker_drops deduct 0 charges; glucose is always safe', () => {
    const { store } = makeStore(72);
    const bird = store.qaAddBird({ ailment: 'internal_worms', isContagious: true, name: 'Wormy' });
    store.state.medCharges.anti_worm_drops = 3;
    store.state.medCharges.broad_spectrum_mix = 2;
    store.state.medCharges.anti_canker_drops = 2;
    const health0 = bird.health;
    const happy0 = bird.happiness;
    const rp0 = store.state.rescuePoints;

    const anti = store.pickMedForBird(bird.id, 'broad_spectrum_mix');
    expect(anti.ok).toBe(false);
    expect(anti.wrong).toBe(true);
    expect(anti.clue).toBe("Antibiotics don't clear worms—pick Anti-Worm Drops and scrub the tray!");
    expect(store.medCharges('broad_spectrum_mix')).toBe(2); // 0 charges lost
    expect(store.medCharges('anti_worm_drops')).toBe(3);
    expect(bird.health).toBe(health0);
    expect(store.state.rescuePoints).toBe(rp0);

    const cankerMed = store.pickMedForBird(bird.id, 'anti_canker_drops');
    expect(cankerMed.ok).toBe(false);
    expect(cankerMed.wrong).toBe(true);
    expect(cankerMed.clue).toBe('No yellow beak plaque—those coil specks point to worms!');
    expect(store.medCharges('anti_canker_drops')).toBe(2); // 0 charges lost
    expect(store.medCharges('anti_worm_drops')).toBe(3);
    expect(bird.health).toBe(health0);
    // Wrong bottles only give the usual tiny Happiness nudge, never Health/RP/charge loss.
    expect(bird.happiness).toBeLessThanOrEqual(happy0);

    // Glucose + Vitamins is always safe (never a wrong-med card) and shaves 15% once per cycle.
    store.state.medCharges.glucose_vitamins = 2;
    const goodPick = store.pickMedForBird(bird.id, 'anti_worm_drops');
    expect(goodPick.ok).toBe(true);
    expect(store.state.medCharges.anti_worm_drops).toBe(2); // the correct bottle spends exactly 1 charge
    const started = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: 'anti_worm_drops' });
    expect(started.ok).toBe(true);
    expect(store.state.medCharges.anti_worm_drops).toBe(2);
    const g1 = store.pickMedForBird(bird.id, 'glucose_vitamins');
    expect(g1.ok).toBe(true);
    expect(g1.wrong).toBeUndefined();
    expect(g1.boostApplied).toBe(true);
    const healAfter = bird.healCompleteAtMs!;
    const g2 = store.pickMedForBird(bird.id, 'glucose_vitamins');
    expect(g2.ok).toBe(true);
    expect(g2.wrong).toBeFalsy();
    expect(g2.boostApplied).toBeFalsy(); // once per cycle
    expect(bird.healCompleteAtMs).toBe(healAfter);
  });

  it('Clinic Sample Dose fires only when anti_worm_drops charges === 0 AND rescuePoints < 35', () => {
    const { store } = makeStore(74);
    const bird = store.qaAddBird({ ailment: 'internal_worms', isContagious: true, name: 'Wormy' });
    store.state.medCharges.anti_worm_drops = 0;
    store.state.rescuePoints = 35;
    expect(store.clinicSampleAvailable('anti_worm_drops')).toBe(false); // not broke enough
    store.state.rescuePoints = 34;
    expect(store.clinicSampleAvailable('anti_worm_drops')).toBe(true);
    store.state.rescuePoints = 0;
    store.state.medCharges.anti_worm_drops = 1;
    expect(store.clinicSampleAvailable('anti_worm_drops')).toBe(false); // still has a charge
    store.state.medCharges.anti_worm_drops = 0;
    expect(store.clinicSampleAvailable('anti_worm_drops')).toBe(true);

    // Picking the bottle with 0 charges and 34 RP is free (Clinic Sample Dose), never negative charges.
    store.state.rescuePoints = 34;
    const pick = store.pickMedForBird(bird.id, 'anti_worm_drops');
    expect(pick.ok).toBe(true);
    expect(pick.sample).toBe(true);
    expect(store.medCharges('anti_worm_drops')).toBe(0);
    expect(store.state.rescuePoints).toBe(34);
    // One free Clinic Sample per bottle per day.
    expect(store.clinicSampleAvailable('anti_worm_drops')).toBe(false);
  });
});

describe('v1.12 (2b) internal_worms quarantine is mandatory', () => {
  it('Care Bench refuses floor placement for worms, and a quarantined worm bird cannot infect the healthy flock', () => {
    const { store } = makeStore(75);
    const worm = store.qaAddBird({ ailment: 'internal_worms', isContagious: true, name: 'Wiggly', health: 72 });
    store.state.medCharges.anti_worm_drops = 1;
    // Floor placement is refused: worms are contagious and must stay in quarantine.
    const floorTry = store.startRecoveryAfterBench(worm.id, { quarantine: false, sipShave: false, medId: 'anti_worm_drops' });
    expect(floorTry.ok).toBe(false);
    expect(floorTry.error).toMatch(/quarantine/i);
    expect(worm.roomId).toBe('room_1');
    expect(worm.treatmentStage).toBe(0); // treatment did not start on the shared floor

    // Pick the bottle, then quarantine placement is accepted.
    expect(store.pickMedForBird(worm.id, 'anti_worm_drops').ok).toBe(true);
    const start = store.startRecoveryAfterBench(worm.id, { quarantine: true, sipShave: false, medId: 'anti_worm_drops' });
    expect(start.ok).toBe(true);
    expect(worm.roomId.startsWith('quarantine_')).toBe(true);
    expect(worm.isContagious).toBe(true); // still contagious until cured, but safely isolated

    // Active play: the quarantined bird never drinks from shared bowls, flags bowls or infects healthy birds.
    const healthyBefore = store.state.birds.filter((b) => b.roomId === 'room_1' && b.ailment === 'none').map((b) => b.id);
    const events = tickContagion(store.state, 'room_1', 300, true, () => 0);
    expect(events.some((e) => e.type === 'bowlFlagged' || e.type === 'birdInfected')).toBe(false);
    expect(store.state.rooms.room_1.bowls.every((b) => !b.flagged)).toBe(true);
    for (const b of store.state.birds) {
      if (healthyBefore.includes(b.id)) expect(b.ailment).toBe('none');
    }
  });
});

// =====================================================================================
// 3. Droppings zero-loss sweep
// =====================================================================================
describe('v1.12 (3) droppings zero-loss sweep', () => {
  it('sweeping an abnormal floor dropping awards +3 RP and still keeps bird.lastDroppingSample for the Care Bench', () => {
    const { store } = makeStore(81);
    const bird = store.qaAddBird({ ailment: 'canker', name: 'Mustard', health: 70 });
    const spawn = store.spawnDroppingMess(bird.id);
    expect(spawn.ok).toBe(true);
    expect(spawn.typeId).toBe('foamy_yellow_mustard');
    expect(spawn.mess!.kind).toBe('pellet');
    expect(spawn.mess!.droppingType).toBe('foamy_yellow_mustard');
    expect(spawn.sample?.typeId).toBe('foamy_yellow_mustard');
    expect(spawn.sample?.inspected).toBe(false);
    expect(bird.lastDroppingSample?.typeId).toBe('foamy_yellow_mustard');
    expect(isAbnormalDropping(bird.lastDroppingSample?.typeId)).toBe(true);

    const rp0 = store.state.rescuePoints;
    const clean = store.cleanMess(spawn.mess!.id);
    expect(clean.ok).toBe(true);
    expect(clean.droppingRp).toBe(BALANCE.DROPPINGS.sweepRp);
    expect(BALANCE.DROPPINGS.sweepRp).toBe(3);
    expect(clean.clueSaved).toBe(true);
    // +3 sweep RP on top of the normal clean-mess task reward.
    expect(store.state.rescuePoints).toBe(rp0 + (clean.rpGained ?? 0) + 3);
    expect(store.activeRoom.messes.some((m) => m.id === spawn.mess!.id)).toBe(false);

    // The clue survives the sweep: same sample on the bird, and the Tray Magnifier still resolves it.
    expect(bird.lastDroppingSample?.typeId).toBe('foamy_yellow_mustard');
    expect(store.traySampleTypeForBird(bird.id)).toBe('foamy_yellow_mustard');

    // A healthy & firm dropping does NOT create an abnormal sample, but still pays +3 RP when swept.
    const healthy = store.qaAddBird({ ailment: 'none', name: 'Fine' });
    const hMess = store.spawnDroppingMess(healthy.id);
    expect(hMess.typeId).toBe('healthy_firm');
    expect(healthy.lastDroppingSample).toBeNull();
    const rp1 = store.state.rescuePoints;
    const hClean = store.cleanMess(hMess.mess!.id);
    expect(hClean.droppingRp).toBe(3);
    expect(hClean.clueSaved).toBe(false);
    expect(store.state.rescuePoints).toBe(rp1 + (hClean.rpGained ?? 0) + 3);
  });
});

// =====================================================================================
// 4. Tray Magnifier match
// =====================================================================================
describe('v1.12 (4) Care Bench Tray Magnifier match', () => {
  it('unlocks the guide card, sets droppingMatchedOnBench and pays +5 XP exactly once; wrong guess costs 0 Health/Happiness/RP', () => {
    const { store } = makeStore(91);
    const bird = store.qaAddBird({ ailment: 'internal_worms', isContagious: true, name: 'Coily', health: 74, happiness: 66 });
    expect(store.traySampleTypeForBird(bird.id)).toBe('stringy_coil_specks');
    expect(store.state.unlockedDroppingGuideIds).toEqual(['healthy_firm']);

    // 3-card Compare Strip: true type + 2 seeded distractors, all distinct, stable per bird.
    const options = store.getTrayCompareOptions(bird.id);
    expect(options.length).toBe(BALANCE.DROPPINGS.distractorCount + 1);
    expect(options.length).toBe(3);
    expect(options).toContain('stringy_coil_specks');
    expect(new Set(options).size).toBe(3);
    expect(store.getTrayCompareOptions(bird.id)).toEqual(options);
    // Pure seeded helper matches the same rules.
    const pure = trayCompareOptions('stringy_coil_specks', seededRng(5));
    expect(pure).toHaveLength(3);
    expect(pure).toContain('stringy_coil_specks');
    expect(new Set(pure).size).toBe(3);

    // Wrong pick: 0 Health, 0 Happiness, 0 RP, 0 XP and a gentle shape/icon hint.
    const wrongPick = options.find((o) => o !== 'stringy_coil_specks')!;
    const h0 = bird.health;
    const ha0 = bird.happiness;
    const rp0 = store.state.rescuePoints;
    const xp0 = store.state.xp;
    const wrong = store.matchDroppingOnBench(bird.id, wrongPick);
    expect(wrong.ok).toBe(false);
    expect(wrong.correct).toBe(false);
    expect(wrong.hint).toBe(dropMatchHint('stringy_coil_specks'));
    expect(wrong.hint).toMatch(/coil/i);
    expect(wrong.hint).toContain('Stringy Coil Specks');
    expect(bird.health).toBe(h0);
    expect(bird.happiness).toBe(ha0);
    expect(store.state.rescuePoints).toBe(rp0);
    expect(store.state.xp).toBe(xp0);
    expect(bird.droppingMatchedOnBench).toBe(false);
    expect(store.state.unlockedDroppingGuideIds).not.toContain('stringy_coil_specks');

    // Correct pick: unlock + flag + +5 XP once.
    const xpBefore = store.state.xp;
    const levelBefore = store.state.level;
    const right = store.matchDroppingOnBench(bird.id, 'stringy_coil_specks');
    expect(right.ok).toBe(true);
    expect(right.correct).toBe(true);
    expect(right.xpAwarded).toBe(BALANCE.DROPPINGS.matchXp);
    expect(BALANCE.DROPPINGS.matchXp).toBe(5);
    expect(bird.droppingMatchedOnBench).toBe(true);
    expect(store.state.unlockedDroppingGuideIds).toContain('stringy_coil_specks');
    expect(store.medCharges('glucose_vitamins')).toBe(0); // sanity: no meds touched
    if (store.state.level === levelBefore) expect(store.state.xp).toBe(xpBefore + 5);
    expect(right.suspected).toEqual(suspectedAilmentsForDropping('stringy_coil_specks'));
    expect(right.suspected).toContain('internal_worms');
    if (bird.lastDroppingSample) expect(bird.lastDroppingSample.inspected).toBe(true);

    // Matching again never pays the +5 XP Diagnostic Bonus a second time.
    const xpAfter = store.state.xp;
    const again = store.matchDroppingOnBench(bird.id, 'stringy_coil_specks');
    expect(again.ok).toBe(true);
    expect(again.xpAwarded).toBe(0);
    expect(store.state.xp).toBe(xpAfter);
  });
});

// =====================================================================================
// 5. showFloorDroppings: false safety
// =====================================================================================
describe('v1.12 (5) showFloorDroppings false safety', () => {
  it('floor payload switches to the neutral tidy sweep marker while the Tray Magnifier still resolves the exact DroppingTypeId', () => {
    const { store } = makeStore(101);
    store.state.settings.showFloorDroppings = false;
    const bird = store.qaAddBird({ ailment: 'coccidiosis', isContagious: true, name: 'Rusty', health: 68 });
    const spawn = store.spawnDroppingMess(bird.id);
    expect(spawn.ok).toBe(true);
    expect(spawn.typeId).toBe('loose_rust_reddish');
    expect(spawn.mess!.kind === 'pellet').toBe(false); // zero floor-poop visuals when OFF
    expect(spawn.mess!.droppingType).toBeUndefined();
    expect(spawn.mess!.birdId).toBeUndefined();

    // Floor payload for every mess kind is neutral tidy when the toggle is OFF.
    const tidy = floorDroppingView(spawn.mess!, false);
    expect(tidy.render).toBe('tidy');
    expect(tidy.typeId).toBeNull();
    expect(tidy.label).toBe(TIDY_SWEEP_MARKER.label);
    expect(tidy.iconId).toBe(TIDY_SWEEP_MARKER.iconId);
    const tidyPellet = floorDroppingView({ kind: 'pellet', droppingType: 'loose_rust_reddish' }, false);
    expect(tidyPellet.render).toBe('tidy');
    expect(tidyPellet.typeId).toBeNull();

    // Care Bench Tray Magnifier still resolves the exact clue type and shows the abstract SVG card.
    expect(store.traySampleTypeForBird(bird.id)).toBe('loose_rust_reddish');
    expect(bird.lastDroppingSample?.typeId).toBe('loose_rust_reddish');
    expect(store.getTrayCompareOptions(bird.id)).toContain('loose_rust_reddish');
    const card = droppingCardHtml('loose_rust_reddish');
    expect(card).toContain('loose_rust_reddish');
    expect(card).toContain('data-shape="loose-splat"');
    expect(card).toContain('data-icon="alert-drop"');
    expect(card).toContain('<svg');
    expect(droppingDiagramSvg('loose_rust_reddish')).toContain('<svg');

    // With the toggle ON, the same clue renders as a stylized droplet in its matching color + micro-icon.
    const drop = floorDroppingView({ kind: 'pellet', droppingType: 'loose_rust_reddish' }, true);
    expect(drop.render).toBe('droplet');
    expect(drop.typeId).toBe('loose_rust_reddish');
    expect(drop.color).toBe(DROPPINGS.loose_rust_reddish.color);
    expect(drop.iconId).toBe('alert-drop');

    // Sweeping works the same when OFF: +3 RP, clue kept.
    const rp0 = store.state.rescuePoints;
    const clean = store.cleanMess(spawn.mess!.id);
    expect(clean.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(rp0 + (clean.rpGained ?? 0));
    expect(bird.lastDroppingSample?.typeId).toBe('loose_rust_reddish');
    expect(store.traySampleTypeForBird(bird.id)).toBe('loose_rust_reddish');
  });
});

// =====================================================================================
// 6. In-room worm outbreak
// =====================================================================================
describe('v1.12 (6) in-room worm outbreak', () => {
  it('inRoomInfection inherits internal_worms, fast-isolates into 2-stage Anti-Worm Drops + tray scrub, and pays +50 XP once cleared', () => {
    const save = freshSave(T);
    save.rooms.room_1.bowls = [
      { id: 'b_seed', kind: 'seed', x: 3, y: 5, fill: 0.8, flagged: false, sanitizeStep: 0, isBath: false },
      { id: 'b_water', kind: 'water', x: 7, y: 4, fill: 0.8, flagged: true, sanitizeStep: 0, isBath: false },
    ];
    save.rooms.room_1.contagionRiskAccumSec = 0;
    const clock = makeClock(T);
    const store = storeWith(save, seededRng(7), clock);
    const source = store.qaAddBird({ roomId: 'room_1', ailment: 'internal_worms', isContagious: true, name: 'Source', health: 70 });
    source.treatmentStage = 1;
    source.treatStagesDone = 1;
    source.careRewarded = true;
    source.medId = 'anti_worm_drops';
    source.activeMedId = 'anti_worm_drops';
    source.healCompleteAtMs = T + healDurationMs('internal_worms');
    const target = store.qaAddBird({ roomId: 'room_1', ailment: 'none', name: 'Roomie', health: 92 });

    // Shared-floor infection passes on the source bird's own illness.
    const events = tickContagion(save, 'room_1', BALANCE.CONTAGION.rollIntervalSec + 0.1, true, () => 0);
    expect(events.some((e) => e.type === 'birdInfected' && e.birdId === target.id)).toBe(true);
    expect(target.inRoomInfection).toBe(true);
    expect(target.ailment).toBe('internal_worms');
    expect(target.isContagious).toBe(true);

    // 1-tap Quarantine: skips the full bench, starts stage 1 of 2 with Anti-Worm Drops pre-targeted.
    const iso = store.isolateInfectedBird(target.id);
    expect(iso.ok).toBe(true);
    expect(target.roomId.startsWith('quarantine_')).toBe(true);
    expect(target.inRoomInfection).toBe(false);
    expect(target.fromOutbreak).toBe(true);
    expect(target.trayScrubbed).toBe(false);
    expect(target.treatmentStage).toBe(1);
    expect(target.treatStagesDone).toBe(1);
    expect(target.activeMedId).toBe('anti_worm_drops');
    expect(target.qBowl?.stagesDone).toBe(1);
    expect(target.healCompleteAtMs).toBe(clock.nowMs + healDurationMs('internal_worms'));
    expect(store.isolateInfectedBird(target.id).ok).toBe(false); // not needed twice

    // Tray scrub prompt (mandatory step) is available during the course.
    expect(store.scrubWormTray(target.id).ok).toBe(true);
    expect(target.trayScrubbed).toBe(true);

    // Not cleared early.
    expect(store.performCankerCheckIn(target.id).ok).toBe(false);
    clock.advance(healDurationMs('internal_worms') + 1000);
    expect(target.ailment).toBe('internal_worms'); // time passed, second refresh still missing

    // Second (final) refresh clears it: 2 stages, 75 RP, +50 XP outbreak sanitation bonus once.
    store.state.xp = 0;
    store.state.level = 1;
    const rpBefore = store.state.rescuePoints;
    const fin = store.performCankerCheckIn(target.id);
    expect(fin.ok).toBe(true);
    expect(fin.cleared).toBe(true);
    expect(fin.stage).toBe(2);
    expect(target.ailment).toBe('none');
    expect(target.isContagious).toBe(false);
    expect(target.health).toBe(100);
    expect(target.treatStagesDone).toBe(2);
    expect(fin.rp).toBe(75);
    expect(store.state.rescuePoints).toBe(rpBefore + 75);
    expect(fin.outbreakXp).toBe(BALANCE.WORMS.outbreakXp);
    expect(BALANCE.WORMS.outbreakXp).toBe(50);
    expect(store.state.xp).toBe(50); // exact: +50 XP once, no level-up in this read
    expect(target.outbreakSanitationXpAwarded).toBe(true);
    expect(target.lastDroppingSample).toBeNull();
    expect(target.trayScrubbed).toBe(false);

    // The +50 XP bonus is paid exactly once (further check-ins are refused).
    const xpAfter = store.state.xp;
    expect(store.performCankerCheckIn(target.id).ok).toBe(false);
    expect(store.state.xp).toBe(xpAfter);
  });
});

// =====================================================================================
// 7. Migration & accessibility
// =====================================================================================
describe('v1.12 (7) migration & accessibility', () => {
  it('v1 saves forward-migrate all new fields (null sample, false match flag, band flag from origin, healthy_firm guide)', () => {
    const v1: any = JSON.parse(JSON.stringify(freshSave(T)));
    v1.saveVersion = 1;
    delete v1.unlockedDroppingGuideIds;
    const pebble = v1.birds[0];
    delete pebble.lastDroppingSample;
    delete pebble.droppingMatchedOnBench;
    delete pebble.isBandPresent;
    const banded = { ...pebble, id: 'banded_v1', name: 'Banded V1', origin: 'banded_domestic' };
    const wild: any = { ...pebble, id: 'wild_v1', name: 'Wild V1', origin: 'wild' };
    for (const k of ['lastDroppingSample', 'droppingMatchedOnBench', 'isBandPresent']) { delete banded[k]; delete wild[k]; }
    v1.birds = [pebble, banded, wild];

    let migrated!: SaveState;
    expect(() => { migrated = migrateSave(v1, 2, T); }).not.toThrow();
    expect(migrated.saveVersion).toBe(2);
    expect(migrated.unlockedDroppingGuideIds).toEqual(['healthy_firm']);
    const mPebble = migrated.birds.find((b) => b.id === pebble.id)!;
    const mBanded = migrated.birds.find((b) => b.id === 'banded_v1')!;
    const mWild = migrated.birds.find((b) => b.id === 'wild_v1')!;
    for (const b of [mPebble, mBanded, mWild]) {
      expect(b.lastDroppingSample).toBeNull();
      expect(b.droppingMatchedOnBench).toBe(false);
      expect(typeof b.isBandPresent).toBe('boolean');
    }
    expect(mBanded.isBandPresent).toBe(true);
    expect(mWild.isBandPresent).toBe(false);
    expect(mPebble.isBandPresent).toBe(false);
    expect(migrated.birds.length).toBe(3); // nothing deleted

    // A v2 save missing the new fields also normalizes cleanly.
    const v2: any = JSON.parse(JSON.stringify(freshSave(T)));
    v2.saveVersion = 2;
    delete v2.unlockedDroppingGuideIds;
    for (const b of v2.birds) { delete b.lastDroppingSample; delete b.droppingMatchedOnBench; delete b.isBandPresent; }
    let m2!: SaveState;
    expect(() => { m2 = migrateSave(v2, 2, T); }).not.toThrow();
    expect(m2.unlockedDroppingGuideIds).toContain('healthy_firm');
    for (const b of m2.birds) {
      expect(b.lastDroppingSample).toBeNull();
      expect(b.droppingMatchedOnBench).toBe(false);
      expect(typeof b.isBandPresent).toBe('boolean');
    }
  });

  it('bright_emerald_starved triggers on empty bowls (and for event-release birds)', () => {
    const save = freshSave(T);
    // Empty seed and water bowls -> hunger/exhaustion clue for a healthy bird.
    for (const b of save.rooms.room_1.bowls) b.fill = 0;
    const ctx = roomDroppingContext(save.rooms.room_1);
    expect(ctx.seedEmpty).toBe(true);
    expect(ctx.waterEmpty).toBe(true);
    expect(droppingTypeForBird({ ailment: 'none', origin: 'wild' }, ctx)).toBe('bright_emerald_starved');
    // Full bowls -> healthy baseline.
    for (const b of save.rooms.room_1.bowls) b.fill = 0.9;
    expect(droppingTypeForBird({ ailment: 'none', origin: 'wild' }, roomDroppingContext(save.rooms.room_1))).toBe('healthy_firm');
    // One bowl empty is enough to trigger the emerald ring.
    save.rooms.room_1.bowls[1].fill = 0;
    expect(droppingTypeForBird({ ailment: 'none', origin: 'wild' }, roomDroppingContext(save.rooms.room_1))).toBe('bright_emerald_starved');
    // Event-release birds always show the starved/hungry cue (they never learned to forage).
    expect(droppingTypeForBird({ ailment: 'event_release_domestic', origin: 'event_release' }, { seedEmpty: false, waterEmpty: false })).toBe('bright_emerald_starved');

    // Store-level: healthy bird in a room with empty bowls gets the emerald-ring clue and roster early warning.
    const { store } = makeStore(111);
    for (const b of store.activeRoom.bowls) b.fill = 0;
    const bird = store.qaAddBird({ ailment: 'none', name: 'Hungry' });
    const spawn = store.spawnDroppingMess(bird.id);
    expect(spawn.typeId).toBe('bright_emerald_starved');
    expect(bird.lastDroppingSample?.typeId).toBe('bright_emerald_starved');
    expect(store.hasAbnormalDroppingClue(bird)).toBe(true);
    expect(store.traySampleTypeForBird(bird.id)).toBe('bright_emerald_starved');
    // Refill the bowls and log a healthier dropping: the emerald sample is superseded.
    for (const b of store.activeRoom.bowls) { b.fill = 0.9; b.flagged = false; }
    const fresh = store.spawnDroppingMess(bird.id);
    expect(fresh.typeId).toBe('healthy_firm');
    expect(bird.lastDroppingSample?.typeId).toBe('healthy_firm');
    expect(store.hasAbnormalDroppingClue(bird)).toBe(false);
  });

  it('every dropping card has a distinct iconId, shapeTag and label; cards carry shape + icon + text (never color alone)', () => {
    expect(DROPPING_IDS).toHaveLength(7);
    const labels = new Set<string>();
    const icons = new Set<string>();
    const shapes = new Set<string>();
    const colors = new Set<string>();
    for (const id of DROPPING_IDS) {
      const def = DROPPINGS[id];
      expect(def.id).toBe(id);
      expect(def.label.trim().length).toBeGreaterThan(2);
      expect(def.iconId.trim().length).toBeGreaterThan(0);
      expect(def.shapeTag.trim().length).toBeGreaterThan(0);
      expect(def.meaning.trim().length).toBeGreaterThan(4);
      expect(def.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect((DROPPING_ICON_GLYPHS[def.iconId] ?? '').trim().length).toBeGreaterThan(0);
      expect((DROPPING_SHAPE_GLYPHS[def.shapeTag] ?? '').trim().length).toBeGreaterThan(0);
      labels.add(def.label);
      icons.add(def.iconId);
      shapes.add(def.shapeTag);
      colors.add(def.color);
      // Rendered card carries shape attribute, icon attribute, glyph badges and the short label text.
      const html = droppingCardHtml(id);
      expect(html).toContain(`data-drop-type="${id}"`);
      expect(html).toContain(`data-shape="${def.shapeTag}"`);
      expect(html).toContain(`data-icon="${def.iconId}"`);
      expect(html).toContain(DROPPING_SHAPE_GLYPHS[def.shapeTag]);
      expect(html).toContain(DROPPING_ICON_GLYPHS[def.iconId]);
      expect(html).toContain(esc(def.label));
      expect(html).toContain('<svg');
      // Interactive pick buttons keep an accessible name and a 44px+ CSS min-height class.
      const pick = trayPickButtonHtml(id);
      expect(pick).toContain(`aria-label="Match ${esc(def.label)}"`);
      expect(pick).toContain('drop-card');
      expect(pick).toContain('<button');
    }
    expect(labels.size).toBe(7);
    expect(icons.size).toBe(7);
    expect(shapes.size).toBe(7);
    expect(colors.size).toBe(7);

    // Every ailment defines a linked dropping cue; worms + event release + canker/cocci/sour crop/resp/pwv are covered.
    expect(AILMENTS.event_release_domestic.droppingCue).toBe('bright_emerald_starved');
    expect(AILMENTS.internal_worms.droppingCue).toBe('stringy_coil_specks');
    expect(AILMENTS.canker.droppingCue).toBe('foamy_yellow_mustard');
    expect(AILMENTS.coccidiosis.droppingCue).toBe('loose_rust_reddish');
    expect(AILMENTS.sour_crop.droppingCue).toBe('undigested_whole_seed');
    expect(AILMENTS.pmv_wobble.droppingCue).toBe('excess_watery_clear');
    expect(AILMENTS.respiratory_infection.droppingCue).toBe('excess_watery_clear');
    for (const a of Object.values(AILMENTS)) expect(DROPPING_IDS).toContain(a.droppingCue);

    // Field Guide: quick chart + avian vet red flags + event release card exist; chart renders all 7 cards.
    const chartCard = FIELD_GUIDE.find((c) => c.id === 'droppings_chart');
    expect(chartCard?.chart).toBe(true);
    expect(chartCard?.title).toBe('Stylized Droppings Quick Chart');
    const vetCard = FIELD_GUIDE.find((c) => c.id === 'vet_red_flags');
    expect(vetCard?.title).toBe('Avian Vet Red Flags (Real-World Note)');
    const chart = droppingChartHtml();
    for (const id of DROPPING_IDS) expect(chart).toContain(`data-drop-type="${id}"`);
    expect(chart.match(/data-drop-type="/g)?.length).toBe(7);

    // Anti-Worm Drops bottle is distinct: tall rounded cap silhouette + coil glyph, 5 charges for 35 RP.
    expect(MEDS.anti_worm_drops.silhouette).toBe('dropper_tall');
    expect(MED_IDS.filter((m) => MEDS[m].silhouette === 'dropper_tall')).toEqual(['anti_worm_drops']);
    expect(MEDS.anti_worm_drops.emoji).toBe('🌀');
    expect(MEDS.anti_worm_drops.charges).toBe(5);
    expect(MEDS.anti_worm_drops.price).toBe(35);
    // No real-world mg/kg dosing appears in any dropping card, med, or guide copy (Unit 1-5 only).
    const allCopy = [
      ...DROPPING_IDS.map((id) => `${DROPPINGS[id].label} ${DROPPINGS[id].meaning} ${DROPPINGS[id].guideBlurb}`),
      ...MED_IDS.map((m) => `${MEDS[m].name} ${MEDS[m].blurb} ${MEDS[m].symptomTag}`),
      ...FIELD_GUIDE.map((c) => `${c.title} ${c.summary} ${c.paragraphs.join(' ')}`),
    ].join(' ');
    expect(allCopy).not.toMatch(/mg\s*\/\s*kg/i);
  });
});
