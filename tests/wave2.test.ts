import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { CITY_ZONES, CITY_ZONE_IDS, cityZoneDef } from '../src/data/cityZones';
import { FOODS, PLAYABLE_FOOD_IDS, baitProfileForFood } from '../src/data/foods';
import { AILMENTS, ALL_AILMENT_IDS, WAVE2_AILMENT_IDS } from '../src/data/ailments';
import { FANCY_MORPHS } from '../src/data/breeds';
import { CATALOG, LEGENDARY_POOL, PALETTES } from '../src/data/catalog';
import { FIELD_GUIDE, fieldGuideById } from '../src/data/fieldGuide';
import { releaseEligibility, createNestForPair } from '../src/systems/genetics';
import { healDurationMs } from '../src/data/balance';
import { migrateSave } from '../src/state/save';
import { freshSave, makeStore, seededRng } from './helpers';

describe('Wave 2 — data & content', () => {
  it('ships 4 city zones with Park Plaza free and the rest priced in RP', () => {
    expect(CITY_ZONE_IDS).toEqual(['park_plaza', 'rooftop_terrace', 'train_station', 'winter_plaza']);
    expect(cityZoneDef('park_plaza').unlockRp).toBe(0);
    expect(cityZoneDef('rooftop_terrace').unlockRp).toBe(350);
    expect(cityZoneDef('train_station').unlockRp).toBe(550);
    expect(cityZoneDef('winter_plaza').unlockRp).toBe(800);
    for (const id of CITY_ZONE_IDS) {
      expect(CITY_ZONES[id].theme.sky).toBeTruthy();
      expect(CITY_ZONES[id].blurb.length).toBeGreaterThan(10);
    }
  });

  it('makes both Wave 2 foods live in the store, pantry and city bait', () => {
    for (const id of ['sunflower_hearts', 'pigeon_grit'] as const) {
      expect(PLAYABLE_FOOD_IDS).toContain(id);
      expect(FOODS[id].name).toBeTruthy();
      expect(FOODS[id].roomPerk.length).toBeGreaterThan(5);
      expect(baitProfileForFood(id)).toBeTruthy();
      const { store } = makeStore();
      store.state.rescuePoints = 500;
      const before = store.state.pantry[id] ?? 0;
      expect(store.buyFood(id).ok).toBe(true);
      expect(store.state.pantry[id]).toBe(before + FOODS[id].stack);
    }
  });

  it('has 16 diagnosis cards / ailments and all Wave 2 cards in the Field Guide', () => {
    expect(ALL_AILMENT_IDS.filter((a) => a !== 'none' && a !== 'respiratory_fluffed').length).toBe(16);
    for (const id of WAVE2_AILMENT_IDS) {
      expect(AILMENTS[id].wave).toBe(2);
      expect(AILMENTS[id].template).toBeTruthy();
    }
    expect(AILMENTS.respiratory_fluffed.contagious).toBe(true);
    expect(AILMENTS.pmv_wobble.contagious).toBe(false);
    expect(AILMENTS.puncture_vet.contagious).toBe(false);
    for (const id of ['fluffed', 'pmv', 'nutrition_wave2', 'city_wave2', 'emergency']) {
      expect(fieldGuideById(id)).toBeTruthy();
    }
    expect(FIELD_GUIDE.length).toBeGreaterThanOrEqual(12);
  });

  it('adds new fancy morphs, legendary crates and Wave 2 paint swatches', () => {
    expect(FANCY_MORPHS).toContain('king');
    expect(FANCY_MORPHS).toContain('oriental_frill');
    expect(LEGENDARY_POOL.some((e) => e.id === 'mystery_crate_king')).toBe(true);
    expect(LEGENDARY_POOL.some((e) => e.id === 'mystery_crate_oriental_frill')).toBe(true);
    for (const id of ['mystery_crate_king', 'mystery_crate_oriental_frill']) {
      expect(CATALOG[id]).toBeTruthy();
    }
    expect(PALETTES.seafoam.unlockLevel).toBe(2);
    expect(PALETTES.apricot.unlockLevel).toBe(2);
    expect(PALETTES.terracotta.unlockLevel).toBe(3);
    expect(PALETTES.twilight.unlockLevel).toBe(4);
    const unlockIds = BALANCE.LEVEL_UNLOCKS.flatMap((u) => u.swatches);
    for (const id of ['seafoam', 'apricot', 'terracotta', 'twilight']) expect(unlockIds).toContain(id);
  });
});

describe('Wave 2 — save migration v1 -> v2', () => {
  it('migrates a real v1 save without losing birds, tokens, rooms or pantry stock', () => {
    const v1 = freshSave();
    v1.saveVersion = 1;
    v1.rescuePoints = 777;
    v1.goldenTokens = 42;
    v1.birds.push({ ...v1.birds[0], id: 'bird_v1_2', name: 'Biscuit', trust: 61 });
    v1.rooms.room_1.bowls[0].fill = 0.31;
    v1.pantry.basic_seed = 17;
    const raw: any = JSON.parse(JSON.stringify(v1));
    delete raw.pendingVetReturns;
    delete raw.unlockedFieldGuideIds;
    delete raw.unlockedCityZones;
    delete raw.pantry.sunflower_hearts;
    delete raw.pantry.pigeon_grit;

    const v2 = migrateSave(raw, 2, 1_700_000_000_000);
    expect(v2.saveVersion).toBe(2);
    expect(v2.birds.map((b) => b.name)).toEqual(['Pebble', 'Biscuit']);
    expect(v2.birds.find((b) => b.name === 'Biscuit')?.trust).toBe(61);
    expect(v2.rescuePoints).toBe(777);
    expect(v2.goldenTokens).toBe(42);
    expect(v2.rooms.room_1.bowls[0].fill).toBeCloseTo(0.31, 3);
    expect(v2.pantry.basic_seed).toBe(17);
    expect(v2.pantry.sunflower_hearts).toBe(0);
    expect(v2.pantry.pigeon_grit).toBe(0);
    expect(v2.unlockedCityZones).toEqual(['park_plaza']);
    expect(v2.pendingVetReturns).toEqual([]);
    expect(v2.unlockedFieldGuideIds).toEqual([]);
  });
});

describe('Wave 2 — city zones', () => {
  it('unlocks zones with RP and refuses locked trips', () => {
    const { store } = makeStore();
    store.state.rescuePoints = 100;
    expect(store.unlockCityZone('rooftop_terrace').ok).toBe(false);
    expect(store.state.city).toBeUndefined;
    store.state.pantry.basic_seed = 10;
    expect(store.startCityTrip('basic_seed', 'rooftop_terrace').ok).toBe(false);
    expect(store.startCityTrip('basic_seed', 'train_station').ok).toBe(false);

    store.state.rescuePoints = 400;
    expect(store.unlockCityZone('rooftop_terrace').ok).toBe(true);
    expect(store.state.rescuePoints).toBe(400 - BALANCE.CITY.maxCityZoneUnlockRp + (BALANCE.CITY.maxCityZoneUnlockRp - 350));
    expect(store.state.unlockedCityZones).toContain('rooftop_terrace');
    expect(store.unlockCityZone('rooftop_terrace').ok).toBe(false); // already unlocked

    expect(store.startCityTrip('basic_seed', 'rooftop_terrace').ok).toBe(true);
    expect(store.state.city?.zoneId).toBe('rooftop_terrace');
    const cityBirds = store.state.birds.filter((b) => b.roomId === 'city');
    expect(cityBirds.length).toBeGreaterThanOrEqual(5);
    expect(cityBirds.every((b) => b.ailment !== 'banded_lost' || b.baitProfile === 'fancy')).toBe(true);
  });

  it('winter plaza + Sunflower Hearts calls weak / fluffed birds and zone favourites add weak birds', () => {
    const { store } = makeStore(77);
    store.state.firstTripDone = true;
    store.state.rescuePoints = 800;
    expect(store.unlockCityZone('winter_plaza').ok).toBe(true);
    store.state.pantry.sunflower_hearts = 5;
    expect(store.startCityTrip('sunflower_hearts', 'winter_plaza').ok).toBe(true);
    const birds = store.state.birds.filter((b) => b.roomId === 'city');
    const weak = birds.filter((b) => b.baitProfile === 'weak');
    expect(weak.length).toBeGreaterThanOrEqual(1);
    expect(weak.every((b) => b.baitProfile === 'weak' && AILMENTS[b.ailment].id === b.ailment)).toBe(true);

    // Zone favourite: basic_seed in the train station forces at least one weak bird too.
    const s2 = makeStore(5).store;
    s2.state.firstTripDone = true;
    s2.state.rescuePoints = 550;
    expect(s2.unlockCityZone('train_station').ok).toBe(true);
    s2.state.pantry.basic_seed = 10;
    expect(s2.startCityTrip('basic_seed', 'train_station').ok).toBe(true);
    const b2 = s2.state.birds.filter((b) => b.roomId === 'city');
    expect(b2.some((b) => b.baitProfile === 'weak')).toBe(true);
  });

  it('train station doubles the tourist bread hazard chance over Park Plaza', () => {
    let park = 0;
    let train = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const a = makeStore(seed).store;
      a.state.firstTripDone = true;
      a.state.pantry.basic_seed = 5;
      expect(a.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
      if (a.throwFood(0, 1, 1.5).breadDropped) park++;

      const b = makeStore(seed).store;
      b.state.firstTripDone = true;
      b.state.rescuePoints = 600;
      expect(b.unlockCityZone('train_station').ok).toBe(true);
      b.state.pantry.basic_seed = 5;
      expect(b.startCityTrip('basic_seed', 'train_station').ok).toBe(true);
      if (b.throwFood(0, 1, 1.5).breadDropped) train++;
    }
    expect(train).toBeGreaterThan(park * 1.3);
  });

  it('rooftop terrace boosts domestic fancy finds', () => {
    let parkFancy = 0;
    let roofFancy = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const a = makeStore(seed).store;
      a.state.firstTripDone = true;
      a.state.pantry.maple_peas = 5;
      expect(a.startCityTrip('maple_peas', 'park_plaza').ok).toBe(true);
      parkFancy += a.state.birds.filter((b) => b.roomId === 'city' && b.baitProfile === 'fancy').length;

      const b = makeStore(seed).store;
      b.state.firstTripDone = true;
      b.state.rescuePoints = 400;
      expect(b.unlockCityZone('rooftop_terrace').ok).toBe(true);
      b.state.pantry.maple_peas = 5;
      expect(b.startCityTrip('maple_peas', 'rooftop_terrace').ok).toBe(true);
      roofFancy += b.state.birds.filter((b) => b.roomId === 'city' && b.baitProfile === 'fancy').length;
    }
    expect(roofFancy).toBeGreaterThan(parkFancy);
  });
});

describe('Wave 2 — new ailments reuse the 4 mini-game templates', () => {
  it('Fluffed runs a 3-stage treated-water course, clears, and becomes releasable', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'respiratory_fluffed', isContagious: true, health: 70, name: 'Puff' });
    const res = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: 'broad_spectrum_mix' });
    expect(res.ok).toBe(true);
    expect(bird.medId).toBe('broad_spectrum_mix');
    expect(bird.treatmentStage).toBe(1);
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + healDurationMs('respiratory_fluffed'));
    expect(store.state.rescuePoints).toBeGreaterThanOrEqual(AILMENTS.respiratory_fluffed.rp);
    // Cannot finalize outside the water-course path.
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(false);

    for (let stage = 2; stage <= BALANCE.HEAL.fluffedStages; stage++) {
      clock.advance(healDurationMs('respiratory_fluffed') + 1000);
      const ci = store.performCankerCheckIn(bird.id);
      expect(ci.ok).toBe(true);
      expect(ci.stage).toBe(stage);
      if (stage < BALANCE.HEAL.fluffedStages) {
        expect(ci.cleared).toBe(false);
        expect(bird.ailment).toBe('respiratory_fluffed');
      } else {
        expect(ci.cleared).toBe(true);
      }
    }
    expect(bird.ailment).toBe('none');
    expect(bird.isContagious).toBe(false);
    expect(bird.health).toBe(100);
    // Still in the quarantine tote until the player moves the cleared bird back to the room floor.
    expect(store.releaseFromQuarantine(bird.id).ok).toBe(true);
    expect(bird.roomId).toBe('room_1');
    const elig = releaseEligibility(store.state, bird.id);
    expect(elig.eligible).toBe(true);
  });

  it('PMV wobble ends as a permanent Sanctuary Resident after the final check', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'pmv_wobble', health: 78, name: 'Wobble' });
    const res = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, medId: 'glucose_vitamins' });
    expect(res.ok).toBe(true);
    expect(bird.medId).toBe('glucose_vitamins');
    expect(healDurationMs('pmv_wobble')).toBe(BALANCE.HEAL.pmvMs);
    clock.advance(BALANCE.HEAL.pmvMs + 1000);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(true);
    expect(bird.hasPermanentDisability).toBe(true);
    expect(bird.disabilityType).toBe('wobble');
    expect(bird.ailment).toBe('none');
    expect(bird.health).toBe(100);
    const elig = releaseEligibility(store.state, bird.id);
    expect(elig.eligible).toBe(false);
  });

  it('Cat-bite puncture goes to the avian vet van and returns healthy with the emergency Field Guide badge', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'puncture_vet', health: 88, name: 'Mochi' });
    const sent = store.sendBirdToVetTransport(bird.id);
    expect(sent.ok).toBe(true);
    expect(sent.atMs).toBe(clock.nowMs + BALANCE.HEAL.vetTransportMs);
    expect(store.state.pendingVetReturns.map((b) => b.name)).toEqual(['Mochi']);
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
    expect(store.state.unlockedFieldGuideIds).not.toContain('emergency');

    // Not due yet: still at the vet.
    clock.advance(BALANCE.HEAL.vetTransportMs - 60_000);
    store.processVetReturns();
    expect(store.state.pendingVetReturns.length).toBe(1);
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);

    // Overnight return via tick (offline-safe wall-clock).
    clock.advance(120_000);
    store.tick(1);
    const back = store.state.birds.find((b) => b.id === bird.id);
    expect(back).toBeTruthy();
    expect(back!.ailment).toBe('none');
    expect(back!.health).toBe(100);
    expect(back!.roomId).toBe('room_1');
    expect(back!.atVet).toBe(false);
    expect(store.state.pendingVetReturns.length).toBe(0);
    expect(store.state.unlockedFieldGuideIds).toContain('emergency');
  });
});

describe('Wave 2 — pantry food perks', () => {
  it('Sunflower Hearts shave 3 minutes off recovery once per case', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'wing_injury', health: 82, name: 'Sunny' });
    store.state.pantry.sunflower_hearts = 3;
    const res = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false });
    expect(res.ok).toBe(true);
    const before = bird.healCompleteAtMs!;
    const treat = store.handTreatBird(bird.id, 'sunflower_hearts');
    expect(treat.ok).toBe(true);
    expect(bird.sunflowerBoosted).toBe(true);
    expect(bird.healCompleteAtMs).toBe(before - BALANCE.FOOD_PERKS.sunflowerRestShaveMs);
    // Second sunflower on the same case gives no extra shave.
    const second = store.handTreatBird(bird.id, 'sunflower_hearts');
    expect(second.ok).toBe(true);
    expect(bird.healCompleteAtMs).toBe(before - BALANCE.FOOD_PERKS.sunflowerRestShaveMs);
    expect(store.state.pantry.sunflower_hearts).toBe(1);
    expect(clock.nowMs).toBe(1_700_000_000_000);
  });

  it('Pigeon Grit shortens an incubating egg by 30% once per egg', () => {
    const { store } = makeStore();
    const a = store.qaAddBird({ name: 'Mama', ailment: 'none', trust: 70, happiness: 85, isBondedMate: true, bondTargetId: 'pending_papa' });
    const b = store.qaAddBird({ name: 'Papa', ailment: 'none', trust: 70, happiness: 85, isBondedMate: true, bondTargetId: a.id });
    a.bondTargetId = b.id;
    const nest = createNestForPair(store.state, 'room_1', a.id, b.id, 2, 2);
    nest.eggState = 'incubating';
    nest.eggTimerSec = BALANCE.GENETICS.eggSec;
    nest.gritBoosted = false;
    store.state.pantry.pigeon_grit = 2;
    const treat = store.handTreatBird(a.id, 'pigeon_grit');
    expect(treat.ok).toBe(true);
    expect(nest.gritBoosted).toBe(true);
    expect(nest.eggTimerSec).toBeCloseTo(BALANCE.GENETICS.eggSec * (1 - BALANCE.FOOD_PERKS.gritEggBoostPct), 1);
    // Second grit on the same egg gives no extra boost.
    store.handTreatBird(a.id, 'pigeon_grit');
    expect(nest.eggTimerSec).toBeCloseTo(BALANCE.GENETICS.eggSec * (1 - BALANCE.FOOD_PERKS.gritEggBoostPct), 1);
  });
});
