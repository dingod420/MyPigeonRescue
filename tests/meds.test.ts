import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import {
  AILMENT_MED,
  MEDS,
  MED_BOTTLE_CHARGES,
  MED_IDS,
  isMedId,
  medForAilment,
  requiredMedFor,
  wrongMedClue,
} from '../src/data/meds';
import { freshSave, makeStore } from './helpers';
import { migrateSave } from '../src/state/save';

describe('meds.ts — Med Cabinet catalogue & wrong-med teaching (v1.2)', () => {
  it('defines all 9 stylized bottles with price, 5 charges, silhouette and symptom tag', () => {
    expect(MED_IDS).toEqual([
      'basic_vet_wrap',
      'care_ointment',
      'glucose_vitamins',
      'anti_canker_drops',
      'broad_spectrum_mix',
      'anti_cocci_drops',
      'antifungal_crop_drops',
      'mite_mist',
      'anti_worm_drops',
    ]);
    const silhouettes = new Set<string>();
    for (const id of MED_IDS) {
      const m = MEDS[id];
      expect(MED_BOTTLE_CHARGES).toBe(5);
      expect(m.charges).toBe(5);
      expect(m.price).toBeGreaterThanOrEqual(15);
      expect(m.symptomTag.length).toBeGreaterThan(10);
      expect(m.blurb.length).toBeGreaterThan(10);
      silhouettes.add(m.silhouette);
      expect(isMedId(id)).toBe(true);
    }
    // Colorblind-safe: at least 5 visually distinct silhouette families.
    expect(silhouettes.size).toBeGreaterThanOrEqual(5);
    expect(isMedId('bleach')).toBe(false);
    expect(MEDS.basic_vet_wrap.price).toBe(15);
    expect(MEDS.care_ointment.price).toBe(20);
    expect(MEDS.glucose_vitamins.price).toBe(20);
    for (const id of ['anti_canker_drops', 'broad_spectrum_mix', 'anti_cocci_drops', 'antifungal_crop_drops', 'mite_mist'] as const) {
      expect(MEDS[id].price).toBeGreaterThanOrEqual(30);
      expect(MEDS[id].price).toBeLessThanOrEqual(40);
    }
    // No real-world mg/kg prescriptions in any UI string.
    for (const id of MED_IDS) expect(MEDS[id].blurb).not.toMatch(/mg\/kg/i);
  });

  it('maps every illness to its correct cabinet bottle', () => {
    expect(AILMENT_MED.canker).toBe('anti_canker_drops');
    expect(AILMENT_MED.respiratory_infection).toBe('broad_spectrum_mix');
    expect(AILMENT_MED.coccidiosis).toBe('anti_cocci_drops');
    expect(AILMENT_MED.sour_crop).toBe('antifungal_crop_drops');
    expect(AILMENT_MED.pmv_wobble).toBe('glucose_vitamins');
    expect(AILMENT_MED.feather_mites).toBe('mite_mist');
    expect(AILMENT_MED.open_wound).toBe('care_ointment');
    expect(AILMENT_MED.wing_injury).toBe('basic_vet_wrap');
    expect(AILMENT_MED.leg_injury).toBe('basic_vet_wrap');
    // Physical injuries are not gated by the cabinet; they wrap with the always-owned Basic Vet Wrap.
    expect(requiredMedFor('wing_injury')).toBeNull();
    expect(requiredMedFor('leg_injury')).toBeNull();
    expect(requiredMedFor('canker')).toBe('anti_canker_drops');
    expect(medForAilment('sour_crop')).toBe('antifungal_crop_drops');
  });

  it('wrong med: 0 charges spent, 0 Health lost, -5 Happiness, exact teaching cards', () => {
    const { store } = makeStore();
    // Sour crop + antibiotics
    const sour = store.qaAddBird({ ailment: 'sour_crop', health: 72, happiness: 60, name: 'Lemon' });
    store.state.medCharges.broad_spectrum_mix = 2;
    const r1 = store.pickMedForBird(sour.id, 'broad_spectrum_mix');
    expect(r1.ok).toBe(false);
    expect(r1.wrong).toBe(true);
    expect(r1.clue).toBe('Antibiotics don\'t fight yeast and can make it worse—try Antifungal Crop Drops!');
    expect(store.state.medCharges.broad_spectrum_mix).toBe(2);
    expect(sour.health).toBe(72);
    expect(sour.happiness).toBe(55);
    expect(sour.activeMedId ?? null).toBeNull();

    // PMV + antibiotics
    const pmv = store.qaAddBird({ ailment: 'pmv_wobble', health: 78, happiness: 60, name: 'Spin' });
    const r2 = store.pickMedForBird(pmv.id, 'broad_spectrum_mix');
    expect(r2.wrong).toBe(true);
    expect(r2.clue).toBe('Viruses don\'t respond to antibiotics—switch to Glucose + Vitamins, warmth & rest!');
    expect(store.state.medCharges.broad_spectrum_mix).toBe(2);
    expect(pmv.health).toBe(78);
    expect(pmv.happiness).toBe(55);

    // Anti-canker drops on a non-canker case
    const resp = store.qaAddBird({ ailment: 'respiratory_infection', health: 70, happiness: 50, name: 'Wheeze' });
    store.state.medCharges.anti_canker_drops = 3;
    const r3 = store.pickMedForBird(resp.id, 'anti_canker_drops');
    expect(r3.wrong).toBe(true);
    expect(r3.clue).toBe('No yellow plaque inside the beak—Anti-Canker Drops won\'t fight this!');
    expect(store.state.medCharges.anti_canker_drops).toBe(3);
    expect(resp.health).toBe(70);
    expect(wrongMedClue('canker', 'anti_canker_drops')).toBe('');
  });

  it('glucose_vitamins is always safe, shaves 15% once per recovery cycle, never triggers a wrong-med error, and spends nothing when it cannot boost', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'wing_injury', health: 72, name: 'Wingy' });
    store.state.medCharges.glucose_vitamins = 3;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' }).ok).toBe(true);
    const before = bird.healCompleteAtMs!;
    const base = healDurationMs('wing_injury');
    const expectShave = Math.round(base * BALANCE.BENCH.glucoseShavePct);
    expect(BALANCE.BENCH.glucoseShavePct).toBe(0.15);

    const g1 = store.pickMedForBird(bird.id, 'glucose_vitamins');
    expect(g1.ok).toBe(true);
    expect(g1.wrong).toBeUndefined();
    expect(g1.boostApplied).toBe(true);
    expect(bird.vitaminBoostApplied).toBe(true);
    expect(bird.healCompleteAtMs).toBe(before - expectShave);
    expect(store.state.medCharges.glucose_vitamins).toBe(2);
    expect(clock.nowMs).toBe(1_700_000_000_000);

    // Second use: no further shave, never a wrong-med error, no charge spent.
    const mid = bird.healCompleteAtMs!;
    const g2 = store.pickMedForBird(bird.id, 'glucose_vitamins');
    expect(g2.ok).toBe(true);
    expect(g2.boostApplied).toBe(false);
    expect(g2.wrong).toBeUndefined();
    expect(bird.healCompleteAtMs).toBe(mid);
    expect(store.state.medCharges.glucose_vitamins).toBe(2);

    // v1.51: before recovery starts the bottle is safe but does nothing and spends nothing.
    const sour = store.qaAddBird({ ailment: 'sour_crop', health: 72, happiness: 60, name: 'Lemon' });
    const g3 = store.pickMedForBird(sour.id, 'glucose_vitamins');
    expect(g3.wrong).toBeUndefined();
    expect(g3.ok).toBe(false);
    expect(g3.error).toMatch(/Start recovery first/);
    expect(sour.vitaminBoostApplied).toBe(false);
    expect(sour.happiness).toBe(60);
    expect(store.state.medCharges.glucose_vitamins).toBe(2);

    // v1.51: an empty bottle with no free sample never boosts or marks a running recovery.
    const bird2 = store.qaAddBird({ ailment: 'wing_injury', health: 72, name: 'Twig' });
    expect(store.startRecoveryAfterBench(bird2.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' }).ok).toBe(true);
    const beforeEmpty = bird2.healCompleteAtMs!;
    store.state.medCharges.glucose_vitamins = 0;
    store.state.rescuePoints = MEDS.glucose_vitamins.price;
    expect(store.clinicSampleAvailable('glucose_vitamins')).toBe(false);
    const empty = store.pickMedForBird(bird2.id, 'glucose_vitamins');
    expect(empty.ok).toBe(false);
    expect(empty.error).toMatch(/empty/);
    expect(bird2.healCompleteAtMs).toBe(beforeEmpty);
    expect(bird2.vitaminBoostApplied).toBe(false);
  });

  it('Clinic Sample Dose triggers ONLY when charges are 0 AND rescuePoints is below the bottle price', () => {
    const { store } = makeStore();
    const bird = store.qaAddBird({ ailment: 'canker', health: 68, isContagious: true, name: 'Dots' });
    const price = MEDS.anti_canker_drops.price;

    // 0 charges, RP below price -> free single Clinic Sample Dose
    store.state.medCharges.anti_canker_drops = 0;
    store.state.rescuePoints = price - 1;
    expect(store.clinicSampleAvailable('anti_canker_drops')).toBe(true);
    const sample = store.pickMedForBird(bird.id, 'anti_canker_drops');
    expect(sample.ok).toBe(true);
    expect(sample.sample).toBe(true);
    expect(store.state.rescuePoints).toBe(price - 1);
    expect(bird.activeMedId).toBe('anti_canker_drops');

    // 0 charges, RP can afford the bottle -> NO sample
    const bird2 = store.qaAddBird({ ailment: 'canker', health: 68, isContagious: true, name: 'Spots' });
    store.state.medCharges.anti_canker_drops = 0;
    store.state.rescuePoints = price;
    expect(store.clinicSampleAvailable('anti_canker_drops')).toBe(false);
    const noSample = store.pickMedForBird(bird2.id, 'anti_canker_drops');
    expect(noSample.ok).toBe(false);
    expect(noSample.sample).toBeUndefined();

    // 1 charge, RP 0 -> NO sample, but the charge works
    store.state.medCharges.anti_canker_drops = 1;
    store.state.rescuePoints = 0;
    expect(store.clinicSampleAvailable('anti_canker_drops')).toBe(false);
    const paid = store.pickMedForBird(bird2.id, 'anti_canker_drops');
    expect(paid.ok).toBe(true);
    expect(paid.sample).toBe(false);
    expect(store.state.medCharges.anti_canker_drops).toBe(0);
  });

  it('buyMed spends RP and adds 5 charges; normalize keeps medCharges safe on old saves', () => {
    const { store } = makeStore();
    store.state.rescuePoints = 100;
    const res = store.buyMed('anti_cocci_drops');
    expect(res.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(100 - MEDS.anti_cocci_drops.price);
    expect(store.state.medCharges.anti_cocci_drops).toBe(5);
    store.state.rescuePoints = 0;
    expect(store.buyMed('anti_cocci_drops').ok).toBe(false);

    const raw: any = JSON.parse(JSON.stringify(freshSave()));
    delete raw.medCharges;
    raw.birds[0].activeMedId = 'bleach';
    raw.birds[0].treatStagesDone = 99;
    const loaded = migrateSave(raw, 2, 1_700_000_000_000);
    expect(loaded.medCharges.anti_canker_drops).toBe(0);
    expect(Object.keys(loaded.medCharges).length).toBe(9);
    expect(loaded.birds[0].activeMedId).toBeNull();
    expect(loaded.birds[0].treatStagesDone).toBeLessThanOrEqual(3);
  });
});
