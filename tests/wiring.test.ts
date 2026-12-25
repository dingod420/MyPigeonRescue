import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BANDED_DOMESTIC_MORPHS, MORPH_FEATURES } from '../src/data/breeds';
import { CATALOG, ENRICHMENT_POOL, LEGENDARY_DECOR_IDS, LEGENDARY_POOL, getCatalogItem } from '../src/data/catalog';
import { createBird } from '../src/state/factories';
import { hideoutEntryTile } from '../src/state/grid';
import { Store } from '../src/state/store';
import { createNestForPair, mixOffspringFeatures, tickNests } from '../src/systems/genetics';
import type { BreedFeatureId, Pigeon } from '../src/state/types';
import { freshSave, makeStore, MemoryStorage, seededRng } from './helpers';

const T = 1_700_000_000_000;
function storeWith(state: ReturnType<typeof freshSave>, seed = 7): Store {
  return new Store({ state, storage: new MemoryStorage(), rng: seededRng(seed), now: () => T });
}

describe('v1.4 wiring: banded spawns, gacha spin, basic shelf, trait mixing', () => {
  it('Basic shelf: buys a starter item with RP and puts it in the Toy Bin', () => {
    const { store } = makeStore(31, T);
    store.state.rescuePoints = 1000;
    const price = BALANCE.SHOP.basicFurniture.low_padded_ramp;
    expect(price).toBeGreaterThan(0);
    const res = store.buyFurniture('low_padded_ramp');
    expect(res.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(1000 - price);
    expect(store.state.toyBin.find((t) => t.itemId === 'low_padded_ramp')?.qty).toBe(1);

    // Twig bundle works too (loose toy, 25 RP).
    expect(store.buyFurniture('twig_bundle').ok).toBe(true);
    expect(store.state.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty).toBe(1);
    expect(BALANCE.SHOP.basicFurniture.twig_bundle).toBe(25);

    // Unknown or non-shelf items are refused.
    expect(store.buyFurniture('legendary_cardboard_castle').ok).toBe(false);
    expect(store.buyFurniture('not_an_item').ok).toBe(false);

    // Low RP is refused without a purchase.
    const rpBefore = store.state.rescuePoints;
    store.state.rescuePoints = 5;
    expect(store.buyFurniture('wide_flat_wall_shelf').ok).toBe(false);
    expect(store.state.rescuePoints).toBe(5);
    store.state.rescuePoints = rpBefore;
  });

  it('Gacha spin: spends Golden Feather Tokens and queues one Legendary draw', () => {
    const { store } = makeStore(31, T);
    const cost = BALANCE.TOKENS.legendarySpinCost;
    store.state.legendarySpins = 0; // v1.5: free new-keeper spins are spent first; this checks the token price
    store.state.goldenTokens = 0;
    const poor = store.spinLegendaryGacha();
    expect(poor.ok).toBe(false);
    expect(store.state.pendingDrawQueue.length).toBe(0);

    store.state.goldenTokens = cost * 2 + 5;
    const before = store.state.goldenTokens;
    const res = store.spinLegendaryGacha();
    expect(res.ok).toBe(true);
    expect(store.state.goldenTokens).toBe(before - cost);
    expect(res.queueItem).toBeTruthy();
    expect(store.state.pendingDrawQueue[0].id).toBe(res.queueItem!.id);
    expect(LEGENDARY_POOL.some((e) => e.id === res.itemId)).toBe(true);
  });

  it('Banded spawns: Maple Peas calls a banded domestic; normal trips can roll one', () => {
    const save = freshSave(T);
    save.firstTripDone = true;
    save.pantry.basic_seed = 100;
    save.pantry.maple_peas = 20;
    const store = storeWith(save, 9);

    // Maple Peas guarantees a banded domestic on the trip.
    expect(store.startCityTrip('maple_peas').ok).toBe(true);
    let cityBirds = store.state.birds.filter((b) => b.roomId === 'city');
    const banded = cityBirds.filter((b) => (BANDED_DOMESTIC_MORPHS as readonly string[]).includes(b.morph));
    expect(banded.length).toBeGreaterThanOrEqual(1);
    for (const b of banded) {
      expect(b.origin).toBe('banded_domestic');
      expect(b.ailment).toBe('banded_lost');
      expect(b.hasRescueLegBand).toBe(true);
      expect(b.bandCode).toBeTruthy();
    }
    expect(store.returnToRoomFromCity().ok).toBe(true);

    // Small seeded loop: basic seed trips should bring at least one banded domestic.
    let foundExtra = false;
    for (let trip = 0; trip < 14 && !foundExtra; trip++) {
      store.state.birds = store.state.birds.filter((b) => b.roomId !== 'city');
      expect(store.startCityTrip('basic_seed').ok).toBe(true);
      cityBirds = store.state.birds.filter((b) => b.roomId === 'city');
      if (cityBirds.some((b) => (BANDED_DOMESTIC_MORPHS as readonly string[]).includes(b.morph))) foundExtra = true;
      expect(store.returnToRoomFromCity().ok).toBe(true);
    }
    expect(foundExtra).toBe(true);
  });

  it('Chick traits mix: each parent trait passes at 30%, the chick keeps its own breed trait', () => {
    const fantail = { morph: 'fantail' as const };
    const frillback = { morph: 'frillback' as const };
    const none = () => 0.9;
    const all = () => 0.0;

    // No inheritance roll succeeds: only the chick's own breed trait.
    expect(mixOffspringFeatures(fantail, frillback, 'blue_bar', none)).toEqual([]);
    expect(mixOffspringFeatures(fantail, frillback, 'fantail', none)).toEqual(['fantail_tail']);

    // Both parent traits pass: curled wings AND upright tail fan.
    const mixed = mixOffspringFeatures(fantail, frillback, 'blue_bar', all);
    expect(new Set(mixed)).toEqual(new Set<BreedFeatureId>(['fantail_tail', 'frillback_curls']));

    // A chick that is itself a fancy breed keeps its own trait too.
    const own = mixOffspringFeatures(fantail, frillback, 'jacobin', all);
    expect(own).toContain('jacobin_ruff');
    expect(own).toContain('fantail_tail');
    expect(own).toContain('frillback_curls');

    // Hatch wiring: two fancy parents produce a squab with breedFeatures set.
    const save = freshSave(T);
    save.birds = [];
    const a = createBird(save, { roomId: 'room_1', origin: 'banded_domestic', morph: 'fantail', name: 'Fan', health: 100, pos: [3, 0, 3] }, seededRng(3));
    const b = createBird(save, { roomId: 'room_1', origin: 'banded_domestic', morph: 'frillback', name: 'Curl', health: 100, pos: [4, 0, 3] }, seededRng(4));
    a.favActivity = 'hideout';
    b.favActivity = 'hideout';
    a.bondTargetId = b.id; a.isBondedMate = true; a.bondScore = 100;
    b.bondTargetId = a.id; b.isBondedMate = true; b.bondScore = 100;
    save.birds.push(a, b);
    const nest = createNestForPair(save, 'room_1', a.id, b.id, 1, 1);
    nest.twigs = 5;
    nest.eggState = 'incubating';
    nest.eggTimerSec = 2;
    const events = tickNests(save, 'room_1', 3, true, () => 0, T);
    expect(events.some((e) => e.type === 'squabHatched')).toBe(true);
    const squab = save.birds.find((x) => x.lifeStage === 'squab') as Pigeon | undefined;
    expect(squab).toBeTruthy();
    expect(Array.isArray(squab!.breedFeatures)).toBe(true);
    const expectedOwn = MORPH_FEATURES[squab!.morph];
    if (expectedOwn) expect(squab!.breedFeatures).toContain(expectedOwn);
    expect(squab!.breedFeatures).toEqual(expect.arrayContaining(['fantail_tail', 'frillback_curls']));
  });

  it('New items carry behavior tags (path, hideout or activity) and are reachable from a pool', () => {
    const poolIds = new Set([...ENRICHMENT_POOL.map((e) => e.id), ...LEGENDARY_POOL.map((e) => e.id)]);
    const newItems = [
      'low_padded_ramp', 'grippy_carpet_staircase', 'switchback_ramp', 'rope_rail_sky_bridge', 'wobble_balance_plank', 'stepping_stone_hoppers',
      'seagrass_basket_nest', 'fruit_crate_condo', 'mossy_arch_igloo', 'wooden_loft_hideout_box', 'wide_flat_wall_shelf', 'corner_lookout_platform',
      'legendary_seed_bar', 'legendary_ornament_mobile', 'legendary_faux_tree', 'legendary_cardboard_castle',
    ];
    for (const id of newItems) {
      const def = getCatalogItem(id)!;
      expect(def, id).toBeTruthy();
      expect(poolIds.has(id), id).toBe(true);
      // Every item is either a path piece, a hideout or tagged with an AI activity so birds use it.
      expect(Boolean(def.ramp || def.hideout || def.activity), id).toBe(true);
      if (def.hideout) expect(hideoutEntryTile(id, 4, 4, 0), id).not.toBeNull();
      expect(CATALOG[id].kind, id).toBe('furniture');
    }
    // Behavior tags drive the AI: ramp pieces have step levels, activities are valid tags.
    expect(furnitureLevelsOk('switchback_ramp')).toBe(true);
    expect(LEGENDARY_DECOR_IDS.includes('legendary_cardboard_castle' as never)).toBe(true);
  });
});

function furnitureLevelsOk(id: string): boolean {
  const def = getCatalogItem(id);
  return Array.isArray(def?.levels) && def!.levels!.length >= 2 && def!.ramp === true;
}
