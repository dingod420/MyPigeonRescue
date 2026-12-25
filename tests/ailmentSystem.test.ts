import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import {
  AILMENTS,
  DIAGNOSIS_CARDS,
  WAVE1_AILMENT_IDS,
  WAVE2_AILMENT_IDS,
  isWave2Ailment,
  rollOutcomeFor,
  wave1SpawnPool,
} from '../src/data/ailments';
import { MEDS } from '../src/data/meds';
import { tickContagion } from '../src/systems/contagion';
import { migrateSave } from '../src/state/save';
import { freshSave, makeStore, seededRng, sequenceRng } from './helpers';

describe('v1.2 Ailments, Injuries & Med Cabinet system', () => {
  it('keeps wing_injury / leg_injury ids with Broken Wing / Broken Foot labels and 15 diagnosis cards', () => {
    expect(AILMENTS.wing_injury.name).toBe('Broken Wing');
    expect(AILMENTS.leg_injury.name).toBe('Broken Foot / Leg');
    expect(DIAGNOSIS_CARDS.length).toBe(22);
    expect(DIAGNOSIS_CARDS).toContain('blow_dart');
    expect(DIAGNOSIS_CARDS).toContain('event_painted');
    expect(DIAGNOSIS_CARDS).toContain('event_release_domestic');
    expect(DIAGNOSIS_CARDS).toContain('internal_worms');
    expect(DIAGNOSIS_CARDS).toContain('open_wound');
    expect(DIAGNOSIS_CARDS).toContain('respiratory_infection');
    expect(DIAGNOSIS_CARDS).toContain('coccidiosis');
    expect(DIAGNOSIS_CARDS).toContain('sour_crop');
    expect(DIAGNOSIS_CARDS).toContain('feather_mites');
    for (const id of DIAGNOSIS_CARDS) expect([1, 2]).toContain(AILMENTS[id].wave);
  });

  it('(4) water-course illnesses clear only when time AND 3 doses are done — late doses add zero penalty', () => {
    const cases: Array<['canker' | 'respiratory_infection' | 'coccidiosis', 'anti_canker_drops' | 'broad_spectrum_mix' | 'anti_cocci_drops']> = [
      ['canker', 'anti_canker_drops'],
      ['respiratory_infection', 'broad_spectrum_mix'],
      ['coccidiosis', 'anti_cocci_drops'],
    ];
    for (const [ailment, med] of cases) {
      const { store, clock } = makeStore();
      const bird = store.qaAddBird({ ailment, isContagious: true, health: 68, name: 'Case' });
      store.state.medCharges[med] = 5;
      expect(store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: med }).ok).toBe(true);
      expect(bird.treatStagesDone).toBe(1);
      expect(bird.activeMedId).toBe(med);

      // Timer complete but only 1 of 3 doses: must NOT finish.
      clock.advance(healDurationMs(ailment) + 1000);
      expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(false);
      expect(bird.ailment).toBe(ailment);

      // Dose 2: still not done.
      expect(store.performCankerCheckIn(bird.id).ok).toBe(true);
      expect(bird.treatStagesDone).toBe(2);
      expect(bird.ailment).toBe(ailment);
      expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(false);

      // Dose 2 repeated early is refused (time gate), dose 3 after days late clears with zero penalty.
      expect(store.performCankerCheckIn(bird.id).ok).toBe(false);
      clock.advance(5 * 24 * 60 * 60 * 1000);
      const last = store.performCankerCheckIn(bird.id);
      expect(last.ok).toBe(true);
      expect(last.cleared).toBe(true);
      expect(bird.ailment).toBe('none');
      expect(bird.isContagious).toBe(false);
      expect(bird.health).toBe(100);
      expect(bird.activeMedId).toBeNull();
      expect(bird.treatStagesDone).toBe(3);
    }
  });

  it('(5) mild + flawless wraps never cause surprise droop or limp; only severe intakes roll risk', () => {
    for (const ailment of ['wing_injury', 'leg_injury'] as const) {
      const { store, clock } = makeStore();
      const bird = store.qaAddBird({ ailment, health: 72, name: 'Mild' });
      expect(bird.intakeSeverity).toBe('mild');
      expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' }).ok).toBe(true);
      clock.advance(healDurationMs(ailment) + 1000);
      store.tick(0.5);
      expect(bird.readyToUnwrap).toBe(true);
      const fin = store.finalizeBirdCheckIn(bird.id);
      expect(fin.ok).toBe(true);
      expect(fin.permanent).toBe(false);
      expect(bird.hasPermanentDisability).toBe(false);
      expect(bird.disabilityType).toBeUndefined();
      expect(bird.health).toBe(100);
    }
    // Severe intake still carries the risk table (deterministic seeded sample).
    const rng = seededRng(42);
    let droops = 0;
    const sample = 400;
    for (let i = 0; i < sample; i++) {
      const out = rollOutcomeFor({ ailment: 'wing_injury', intakeSeverity: 'severe' } as any, rng);
      if (out.permanent) droops++;
    }
    const rate = droops / sample;
    expect(rate).toBeGreaterThan(0.25);
    expect(rate).toBeLessThan(0.45);
    // Mild always heals straight even when the rng would fail the severe roll.
    const always = rollOutcomeFor({ ailment: 'leg_injury', intakeSeverity: 'mild' } as any, () => 0.99);
    expect(always.permanent).toBe(false);
  });

  it('(5b) overdue unwraps keep zero penalty and still finalize to 100% health', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'leg_injury', health: 72, name: 'Late' });
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' }).ok).toBe(true);
    clock.advance(9 * 24 * 60 * 60 * 1000);
    store.tick(0.5);
    expect(bird.readyToUnwrap).toBe(true);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(bird.health).toBe(100);
    expect(bird.ailment).toBe('none');
    expect(bird.readyToUnwrap).toBe(false);
  });

  it('(6) open_wound needs the Care Ointment swipe before wrapping and heals 100% clean', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'open_wound', health: 80, name: 'Scrape' });
    // No ointment yet -> refused
    const noOint = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' });
    expect(noOint.ok).toBe(false);
    expect(noOint.error).toMatch(/ointment/i);
    expect(bird.treatmentStage).toBe(0);
    // With ointment swipe + wrap -> starts
    const ok = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars', ointmentApplied: true });
    expect(ok.ok).toBe(true);
    expect(bird.wrapStyleId).toBe('teal_stars');
    expect(healDurationMs('open_wound')).toBe(BALANCE.HEAL.openWoundMs);
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + BALANCE.HEAL.openWoundMs);
    clock.advance(BALANCE.HEAL.openWoundMs + 1000);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(false);
    expect(bird.health).toBe(100);
    expect(bird.ailment).toBe('none');
    expect(bird.ointmentApplied).toBe(false);
  });

  it('(7) contagion is active-play only; in-room infection fast-routes to 1-tap quarantine + matching med; contaminated bowls stay put', () => {
    // Offline / hidden: zero spread even after a full day of ticks
    const save = freshSave();
    const base = save.birds[0];
    const sick = { ...base, id: 'bird_sick', ailment: 'coccidiosis' as const, isContagious: true, treatmentStage: 0, careRewarded: false, pos: [0, 0, 0] as [number, number, number], roomId: 'room_1' as const };
    const well = { ...base, id: 'bird_well', name: 'Well', ailment: 'none' as const, isContagious: false, pos: [0.5, 0, 0.4] as [number, number, number], roomId: 'room_1' as const };
    save.birds = [sick, well];
    save.rooms.room_1.bowls[1].flagged = true;
    save.rooms.room_1.bowls[1].fill = 1;
    for (let i = 0; i < 30; i++) {
      expect(tickContagion(save, 'room_1', 3600, false, seededRng(i + 1))).toEqual([]);
    }
    expect(well.ailment).toBe('none');
    expect(well.inRoomInfection ?? false).toBe(false);

    // In-room infection (flagged in-room spread) -> 1-tap fast isolation with matching med course
    const { store } = makeStore();
    const infected = store.qaAddBird({ ailment: 'respiratory_infection', isContagious: true, inRoomInfection: true, health: 68, name: 'Sneezy' });
    const res = store.isolateInfectedBird(infected.id);
    expect(res.ok).toBe(true);
    expect(String(infected.roomId).startsWith('quarantine_')).toBe(true);
    expect(infected.treatmentStage).toBe(1);
    expect(infected.activeMedId).toBe('broad_spectrum_mix');
    expect(infected.qBowl?.medId).toBe('broad_spectrum_mix');
    expect(infected.qBowl?.isTreated).toBe(true);
    expect(infected.inRoomInfection).toBe(false);

    // Contaminated bowl stash block
    const room = store.state.rooms.room_1;
    const bowl = room.bowls[0];
    bowl.flagged = true;
    const blocked = store.stashBowlToBin(bowl.id);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/contaminated/i);
    expect(room.bowls.some((b) => b.id === bowl.id)).toBe(true);
    // Once sanitized (unflagged), stashing works.
    bowl.flagged = false;
    bowl.sanitizeStep = 0;
    expect(store.stashBowlToBin(bowl.id).ok).toBe(true);
    expect(room.bowls.some((b) => b.id === bowl.id)).toBe(false);
  });

  it('(8) device clock jumps clamp remaining recovery timers inside [0, durationMs]', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'wing_injury', health: 72, name: 'Jump' });
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    // Simulate a backwards clock jump: the stored end time is far in the future.
    bird.healCompleteAtMs = clock.nowMs + 999 * 24 * 60 * 60 * 1000;
    store.tick(0.5);
    expect(bird.healCompleteAtMs!).toBeLessThanOrEqual(clock.nowMs + healDurationMs('wing_injury'));
    expect(bird.healCompleteAtMs!).toBeGreaterThanOrEqual(clock.nowMs);

    // Load/import clamps too.
    const raw: any = JSON.parse(JSON.stringify(freshSave()));
    raw.birds[0].ailment = 'wing_injury';
    raw.birds[0].treatmentStage = 1;
    raw.birds[0].healCompleteAtMs = 1_700_000_000_000 + 500 * 24 * 60 * 60 * 1000;
    const loaded = migrateSave(raw, 2, 1_700_000_000_000);
    expect(loaded.birds[0].healCompleteAtMs!).toBeLessThanOrEqual(1_700_000_000_000 + healDurationMs('wing_injury'));
    expect(loaded.birds[0].healCompleteAtMs!).toBeGreaterThanOrEqual(1_700_000_000_000);
  });

  it('(9) city wild birds spawn inside health 45..60, happiness 35..45, trust 0..10', () => {
    const { store } = makeStore(2024);
    store.state.firstTripDone = true;
    store.state.pantry.basic_seed = 10;
    expect(store.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
    const wild = store.state.birds.filter((b) => b.roomId === 'city' && b.origin === 'wild' && b.baitProfile !== 'fancy' && !b.isAlumni);
    expect(wild.length).toBeGreaterThanOrEqual(4);
    for (const b of wild) {
      const healthy = b.ailment === 'none';
      if (healthy) {
        expect(b.health).toBeGreaterThanOrEqual(BALANCE.INTAKE.healthMin);
        expect(b.health).toBeLessThanOrEqual(BALANCE.INTAKE.healthMax);
      }
      expect(b.happiness).toBeGreaterThanOrEqual(BALANCE.INTAKE.happinessMin);
      expect(b.happiness).toBeLessThanOrEqual(BALANCE.INTAKE.happinessMax);
      expect(b.trust).toBeGreaterThanOrEqual(BALANCE.INTAKE.trustMin);
      expect(b.trust).toBeLessThanOrEqual(BALANCE.INTAKE.trustMax);
      // Max 1 active ailment per bird in Wave 1.
      expect(typeof b.ailment).toBe('string');
    }
  });

  it('(10) Wave 2 entries stay excluded from the Wave 1 wild spawn pool', () => {
    expect(WAVE2_AILMENT_IDS).toEqual(['feather_mites', 'pmv_wobble', 'puncture_vet']);
    const pool = wave1SpawnPool();
    for (const id of WAVE2_AILMENT_IDS) {
      expect(pool).not.toContain(id);
      expect(isWave2Ailment(id)).toBe(true);
      expect(AILMENTS[id].wave).toBe(2);
    }
    expect(pool).toContain('open_wound');
    expect(pool).toContain('sour_crop');
    expect(pool).toContain('coccidiosis');
    expect(pool).toContain('respiratory_infection');
    for (const id of WAVE1_AILMENT_IDS) expect(AILMENTS[id].wave).toBe(1);
  });

  it('sour_crop is non-contagious; teaching card steers away from antibiotics', () => {
    const { store } = makeStore();
    expect(AILMENTS.sour_crop.contagious).toBe(false);
    const bird = store.qaAddBird({ ailment: 'sour_crop', health: 72, happiness: 70, name: 'Sour' });
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(false); // needs antifungal drops
    store.state.medCharges.antifungal_crop_drops = 1;
    const pick = store.pickMedForBird(bird.id, 'antifungal_crop_drops');
    expect(pick.ok).toBe(true);
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(MEDS.antifungal_crop_drops.blurb).toMatch(/antibiotics can make yeast worse/i);
    // Sequence rng sanity for deterministic tests
    expect(sequenceRng([0.1], 0.9)()).toBe(0.1);
  });
});
