import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { localDayKey, mainMedPickAfter, MED_IDS, wildMiteNote, wrongMedClue } from '../src/data/meds';
import { medShelfHtml } from '../src/ui/medCabinet';
import { migrateSave } from '../src/state/save';
import { freshSave, makeStore, MemoryStorage, seededRng } from './helpers';
import { Store } from '../src/state/store';

const T = 1_700_000_000_000;
function storeWith(state: ReturnType<typeof freshSave>, seed = 7): Store {
  return new Store({ state, storage: new MemoryStorage(), rng: seededRng(seed), now: () => T });
}

describe('v1.4 wild-bird feather mites co-treatment', () => {
  it('every wild city bird arrives with feather mites alongside its main ailment', () => {
    const save = freshSave(T);
    const store = storeWith(save, 5);
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    const wild = store.state.birds.filter((b) => b.roomId === 'city' && b.origin === 'wild');
    expect(wild.length).toBeGreaterThan(0);
    for (const b of wild) expect(b.needsMiteTreatment).toBe(true);

    // Later trips (wild flockmates) carry mites too.
    store.returnToRoomFromCity();
    store.state.firstTripDone = true;
    store.state.birds = store.state.birds.filter((b) => b.roomId !== 'city');
    expect(store.startCityTrip('safflower').ok).toBe(true);
    const wild2 = store.state.birds.filter((b) => b.roomId === 'city' && b.origin === 'wild');
    expect(wild2.length).toBeGreaterThan(0);
    for (const b of wild2) expect(b.needsMiteTreatment).toBe(true);
  });

  it('requires Mite Mist with the main treatment before recovery can start', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Mitey', roomId: 'room_1' });
    bird.needsMiteTreatment = true;
    store.state.medCharges.mite_mist = 1;

    // Main-ailment-only recovery is refused until mites are treated.
    const early = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null });
    expect(early.ok).toBe(false);
    expect(early.error).toMatch(/mite/i);

    // Mite Mist is the correct bottle for a wild bird, not a wrong-med pick.
    const pick = store.pickMedForBird(bird.id, 'mite_mist');
    expect(pick.ok).toBe(true);
    expect((pick as any).wrong).toBeUndefined();
    expect(bird.miteMedGiven).toBe(true);
    expect(store.state.medCharges.mite_mist).toBe(0);
    expect(bird.happiness).toBeGreaterThanOrEqual(80);

    // v1.51: a second Mite Mist pick is a safe repeat: already applied, no charge, no Happiness loss.
    const happyBefore = bird.happiness;
    const again = store.pickMedForBird(bird.id, 'mite_mist');
    expect(again.ok).toBe(true);
    expect(again.alreadyApplied).toBe(true);
    expect((again as any).wrong).toBeUndefined();
    expect(bird.happiness).toBe(happyBefore);
    expect(store.state.medCharges.mite_mist).toBe(0);

    // Now recovery starts with the main treatment.
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null });
    expect(start.ok).toBe(true);
    expect(bird.treatmentStage).toBe(1);
  });

  it('works for a Med Cabinet main ailment: two correct bottles, wrong bottles still cost nothing', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'canker', name: 'Bandit', roomId: 'room_1' });
    bird.needsMiteTreatment = true;
    store.state.medCharges.mite_mist = 1;
    store.state.medCharges.anti_canker_drops = 1;

    // Main bottle first, then Mite Mist: both accepted.
    expect(store.pickMedForBird(bird.id, 'anti_canker_drops').ok).toBe(true);
    const mite = store.pickMedForBird(bird.id, 'mite_mist');
    expect(mite.ok).toBe(true);
    expect(bird.activeMedId).toBe('anti_canker_drops'); // co-med does not replace the main medicine
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: 'anti_canker_drops' });
    expect(start.ok).toBe(true);
  });

  it('non-wild birds do not need Mite Mist; it stays a wrong pick for them', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Sanctuary', roomId: 'room_1' });
    // v1.54: a wrong pick is judged only when a bottle is in stock (an empty bottle costs nothing).
    store.state.medCharges.mite_mist = 2;
    const pick = store.pickMedForBird(bird.id, 'mite_mist');
    expect(pick.ok).toBe(false);
    expect(pick.wrong).toBe(true);
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null });
    expect(start.ok).toBe(true);
  });

  it('uses a Clinic Sample Dose for Mite Mist when RP is below the bottle price', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Broke', roomId: 'room_1' });
    bird.needsMiteTreatment = true;
    store.state.medCharges.mite_mist = 0;
    store.state.rescuePoints = Math.max(0, BALANCE.STARTER.rescuePoints - BALANCE.SHOP.enrichmentTicket);
    store.state.rescuePoints = 0;
    expect(store.clinicSampleAvailable('mite_mist')).toBe(true);
    const res = store.pickMedForBird(bird.id, 'mite_mist');
    expect(res.ok).toBe(true);
    expect(res.sample).toBe(true);
    expect(bird.miteMedGiven).toBe(true);
  });
});

describe('v1.5 fix: new wild intake can be completed on the Care Bench floor path', () => {
  it('buys an empty Mite Mist bottle on the shelf, then starts floor recovery for a wild stringfoot intake', () => {
    const { store } = makeStore(31, T);
    store.state.medCharges.mite_mist = 0;
    store.state.rescuePoints = 120;
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Crumb', roomId: 'room_1' });
    bird.needsMiteTreatment = true;
    bird.pendingTriage = true;

    // Empty bottles the player can afford get a Buy button; a stocked bottle does not.
    const shelf = medShelfHtml({ selectedId: null, charges: store.state.medCharges, sampleAvailable: (id) => store.clinicSampleAvailable(id), rp: store.state.rescuePoints });
    expect(shelf).toContain('data-buy-med="mite_mist"');
    expect(shelf).toContain('Buy · 35 RP');
    expect((shelf.match(/data-buy-med=/g) ?? []).length).toBe(MED_IDS.length);
    store.state.medCharges.mite_mist = 1;
    const stocked = medShelfHtml({ selectedId: null, charges: store.state.medCharges, sampleAvailable: (id) => store.clinicSampleAvailable(id), rp: 120 });
    expect(stocked).not.toContain('data-buy-med="mite_mist"');
    expect((stocked.match(/data-buy-med=/g) ?? []).length).toBe(MED_IDS.length - 1);

    // With no bottle and no sample, the pick and the floor recovery are refused (the old blocker).
    store.state.medCharges.mite_mist = 0;
    expect(store.pickMedForBird(bird.id, 'mite_mist').ok).toBe(false);
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null }).ok).toBe(false);

    // Buy on the spot, pick Mite Mist, start recovery on the room floor.
    expect(store.buyMed('mite_mist').ok).toBe(true);
    expect(store.state.rescuePoints).toBe(120 - 35);
    expect(store.state.medCharges.mite_mist).toBe(5);
    expect(store.pickMedForBird(bird.id, 'mite_mist').ok).toBe(true);
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null });
    expect(start.ok).toBe(true);
    expect(bird.pendingTriage).toBe(false);
    expect(bird.treatmentStage).toBe(1);
    expect(bird.roomId).toBe('room_1');
    expect(bird.pos[1]).toBe(0);
    expect(bird.qRoomId).toBeUndefined();
    expect(bird.healCompleteAtMs).toBeGreaterThan(T);
  });

  it('shows no Buy button for a bottle that is free through the Clinic Sample Dose', () => {
    const { store } = makeStore(31, T);
    store.state.medCharges.mite_mist = 0;
    store.state.rescuePoints = 20; // below the 35 RP Mite Mist price -> free sample
    const miteOnly = medShelfHtml({ selectedId: null, charges: store.state.medCharges, sampleAvailable: (id) => store.clinicSampleAvailable(id), rp: store.state.rescuePoints, ids: ['mite_mist'] });
    expect(miteOnly).not.toContain('data-buy-med="mite_mist"');
    expect(miteOnly).toContain('Clinic Sample: Free');
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Broke', roomId: 'room_1' });
    bird.needsMiteTreatment = true;
    const pick = store.pickMedForBird(bird.id, 'mite_mist');
    expect(pick.ok).toBe(true);
    expect(pick.sample).toBe(true);
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null }).ok).toBe(true);
  });
});

describe('v1.5 mite flow audit, diagnostic display and rename', () => {
  it('a wild bird whose main ailment is feather mites needs only one Mite Mist pick', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'feather_mites', name: 'Speckle', roomId: 'room_1' });
    bird.needsMiteTreatment = true;
    store.state.medCharges.mite_mist = 2;

    const pick = store.pickMedForBird(bird.id, 'mite_mist');
    expect(pick.ok).toBe(true);
    expect(bird.miteMedGiven).toBe(true);
    expect(bird.activeMedId).toBe('mite_mist');
    expect(store.state.medCharges.mite_mist).toBe(1); // one charge covers main + co-mites
    // The bench keeps Mite Mist as the main pick because it is the needed bottle for this case.
    expect(mainMedPickAfter(null, 'mite_mist', 'mite_mist')).toBe('mite_mist');

    const start = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: 'mite_mist' });
    expect(start.ok).toBe(true);
    expect(bird.treatmentStage).toBe(1);
  });

  it('a Mite Mist co-pick never replaces the main-ailment bottle on the Med Cabinet step', () => {
    const needed = 'anti_canker_drops' as const;
    // Main bottle first, then Mite Mist: the main pick stays.
    expect(mainMedPickAfter(needed, 'mite_mist', needed)).toBe(needed);
    // Mite Mist first: there is still no main pick until the main bottle is chosen.
    expect(mainMedPickAfter(null, 'mite_mist', needed)).toBeNull();
    // Main bottle after Mite Mist: the main pick is set.
    expect(mainMedPickAfter(null, needed, needed)).toBe(needed);
    // Injury case (no cabinet bottle needed): the last correct pick is only for the shelf highlight.
    expect(mainMedPickAfter(null, 'mite_mist', null)).toBe('mite_mist');
    // A wrong Mite Mist pick gives a feather-mite clue instead of the generic line.
    expect(wrongMedClue('stringfoot', 'mite_mist')).toMatch(/feather mites/i);
    expect(wrongMedClue('canker', 'mite_mist')).toMatch(/mite mist/i);
  });

  it('shows feather mites in the diagnostic step for wild rescues only', () => {
    const untreated = wildMiteNote({ needsMiteTreatment: true });
    expect(untreated).toMatch(/Feather mites/i);
    expect(untreated).toMatch(/every wild pigeon carries/i);
    expect(untreated).toContain('Mite Mist');
    expect(wildMiteNote({ needsMiteTreatment: true, miteMedGiven: true })).toBe('');
    expect(wildMiteNote({})).toBe('');
  });

  it('rescued wild pigeons can be renamed, and name + mite state survive a save round trip', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Pigeon 7', roomId: 'room_1', origin: 'wild' });
    bird.needsMiteTreatment = true;

    expect(store.renameBird(bird.id, '   ').ok).toBe(false);
    expect(store.renameBird(bird.id, '  Biscuit  ').ok).toBe(true);
    expect(bird.name).toBe('Biscuit');
    expect(store.renameBird(bird.id, 'A very long pigeon name indeed').ok).toBe(true);
    expect(bird.name.length).toBe(16);

    store.state.medCharges.mite_mist = 1;
    expect(store.pickMedForBird(bird.id, 'mite_mist').ok).toBe(true);
    const raw: any = JSON.parse(JSON.stringify(store.state));
    const loaded = migrateSave(raw, 2, T);
    const saved = loaded.birds.find((b) => b.id === bird.id)!;
    expect(saved.name).toBe('A very long pige');
    expect(saved.needsMiteTreatment).toBe(true);
    expect(saved.miteMedGiven).toBe(true);
    expect(saved.origin).toBe('wild');
  });
});

describe('v1.6 fix: Clinic Sample Dose is limited (no endless free Mite Mist)', () => {
  it('gives one free Mite Mist dose per bottle each day, then asks for RP', () => {
    const { store, clock } = makeStore(31, T);
    store.state.medCharges.mite_mist = 0;
    store.state.rescuePoints = 20; // below the 35 RP Mite Mist price
    const a = store.qaAddBird({ ailment: 'stringfoot', name: 'Ash', roomId: 'room_1', origin: 'wild' });
    a.needsMiteTreatment = true;
    expect(store.clinicSampleAvailable('mite_mist')).toBe(true);
    expect(store.clinicSampleUsedToday('mite_mist')).toBe(false);
    const first = store.pickMedForBird(a.id, 'mite_mist');
    expect(first.ok).toBe(true);
    expect(first.sample).toBe(true);
    expect(a.miteMedGiven).toBe(true);
    expect(store.state.rescuePoints).toBe(20);
    // Today's free dose for Mite Mist is now used.
    expect(store.clinicSampleAvailable('mite_mist')).toBe(false);
    expect(store.clinicSampleUsedToday('mite_mist')).toBe(true);
    expect(store.state.clinicSampleUses.mite_mist).toBe(1);

    // A second wild bird on the same day gets no free Mite Mist, and recovery stays blocked.
    const b = store.qaAddBird({ ailment: 'stringfoot', name: 'Birch', roomId: 'room_1', origin: 'wild' });
    b.needsMiteTreatment = true;
    const second = store.pickMedForBird(b.id, 'mite_mist');
    expect(second.ok).toBe(false);
    expect(second.sample).toBeUndefined();
    expect(b.miteMedGiven).toBeFalsy();
    expect(store.state.medCharges.mite_mist).toBe(0);
    expect(store.startRecoveryAfterBench(b.id, { quarantine: false, sipShave: false, wrapStyleId: null, medId: null }).ok).toBe(false);

    // The shelf switches from "Clinic Sample: Free" to an empty bottle with a disabled Buy button.
    const shelf = medShelfHtml({ selectedId: null, charges: store.state.medCharges, sampleAvailable: (id) => store.clinicSampleAvailable(id), rp: store.state.rescuePoints, ids: ['mite_mist'] });
    expect(shelf).not.toContain('Clinic Sample: Free');
    expect(shelf).toContain('Empty · 35 RP');
    expect(shelf).toMatch(/data-buy-med="mite_mist" disabled/);

    // Next day the free daily dose resets, so a broke player is never stuck forever.
    clock.advance(24 * 60 * 60 * 1000);
    expect(store.clinicSampleAvailable('mite_mist')).toBe(true);
    expect(store.clinicSampleUsedToday('mite_mist')).toBe(false);
    const nextDay = store.pickMedForBird(b.id, 'mite_mist');
    expect(nextDay.ok).toBe(true);
    expect(nextDay.sample).toBe(true);
    expect(b.miteMedGiven).toBe(true);
    expect(store.state.rescuePoints).toBe(20);
  });

  it('still lets a broke player with today’s dose unused treat a wild bird that needs two bottles', () => {
    const { store } = makeStore(31, T);
    store.state.medCharges.mite_mist = 0;
    store.state.medCharges.anti_canker_drops = 0;
    store.state.rescuePoints = 0;
    const bird = store.qaAddBird({ ailment: 'canker', name: 'Bandit', roomId: 'room_1', origin: 'wild' });
    bird.needsMiteTreatment = true;
    expect(store.clinicSampleAvailable('anti_canker_drops')).toBe(true);
    expect(store.clinicSampleAvailable('mite_mist')).toBe(true);
    expect(store.pickMedForBird(bird.id, 'anti_canker_drops')).toMatchObject({ ok: true, sample: true });
    expect(store.pickMedForBird(bird.id, 'mite_mist')).toMatchObject({ ok: true, sample: true });
    expect(bird.activeMedId).toBe('anti_canker_drops');
    expect(bird.miteMedGiven).toBe(true);
    // Each bottle has its own daily dose: using one does not consume the other.
    expect(store.clinicSampleUsedToday('anti_canker_drops')).toBe(true);
    expect(store.clinicSampleUsedToday('mite_mist')).toBe(true);
    expect(store.state.rescuePoints).toBe(0); // the two free doses cost nothing
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, wrapStyleId: null, medId: 'anti_canker_drops' });
    expect(start.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(BALANCE.RP.canker); // only the normal recovery reward comes in
  });

  it('re-tapping the main bottle already picked for a bird spends no second charge or sample', () => {
    const { store } = makeStore(31, T);
    store.state.medCharges.mite_mist = 2;
    const bird = store.qaAddBird({ ailment: 'feather_mites', name: 'Speckle', roomId: 'room_1', origin: 'wild' });
    bird.needsMiteTreatment = true;
    expect(store.pickMedForBird(bird.id, 'mite_mist').ok).toBe(true);
    expect(store.state.medCharges.mite_mist).toBe(1);
    const again = store.pickMedForBird(bird.id, 'mite_mist');
    expect(again.ok).toBe(true);
    expect(again.alreadyApplied).toBe(true);
    expect(again.sample).toBeUndefined();
    expect(store.state.medCharges.mite_mist).toBe(1);

    // Free sample path: a repeated tap must not count as a second sample use.
    const { store: s2 } = makeStore(31, T);
    s2.state.medCharges.anti_canker_drops = 0;
    s2.state.rescuePoints = 0;
    const canker = s2.qaAddBird({ ailment: 'canker', name: 'Cank', roomId: 'room_1' });
    expect(s2.pickMedForBird(canker.id, 'anti_canker_drops')).toMatchObject({ ok: true, sample: true });
    expect(s2.clinicSampleAvailable('anti_canker_drops')).toBe(false);
    const again2 = s2.pickMedForBird(canker.id, 'anti_canker_drops');
    expect(again2.ok).toBe(true);
    expect(again2.alreadyApplied).toBe(true);
    expect(again2.sample).toBeUndefined();
    expect(s2.state.clinicSampleUses.anti_canker_drops).toBe(1);
  });

  it('keeps the daily Clinic Sample counter across a save round trip and clears it on a new day', () => {
    const { store } = makeStore(31, T);
    store.state.medCharges.mite_mist = 0;
    store.state.rescuePoints = 20;
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Ash', roomId: 'room_1', origin: 'wild' });
    bird.needsMiteTreatment = true;
    expect(store.pickMedForBird(bird.id, 'mite_mist')).toMatchObject({ ok: true, sample: true });
    const raw: any = JSON.parse(JSON.stringify(store.state));
    const sameDay = migrateSave(raw, 2, T);
    expect(sameDay.clinicSampleDay).toBe(localDayKey(T));
    expect(sameDay.clinicSampleUses.mite_mist).toBe(1);
    const nextDay = migrateSave(raw, 2, T + 24 * 60 * 60 * 1000);
    expect(nextDay.clinicSampleDay).toBeNull();
    expect(nextDay.clinicSampleUses).toEqual({});
    // Old saves without these fields load clean.
    const legacy: any = { ...raw };
    delete legacy.clinicSampleDay;
    delete legacy.clinicSampleUses;
    const migrated = migrateSave(legacy, 2, T);
    expect(migrated.clinicSampleDay).toBeNull();
    expect(migrated.clinicSampleUses).toEqual({});
  });
});
