import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import {
  CATALOG,
  ENRICHMENT_POOL,
  EPIC_COMMON_POOL,
  EPIC_RARE_POOL,
  ITEM_TIERS,
  LEGENDARY_ALL_IDS,
  LEGENDARY_DECOR_IDS,
  MYSTERY_CRATE_IDS,
  getCatalogItem,
  itemTier,
  tierForPrice,
} from '../src/data/catalog';
import { createInitialState } from '../src/state/factories';
import { migrateSave } from '../src/state/save';
import { Store } from '../src/state/store';
import type { SaveState } from '../src/state/types';
import { freeSpinBadgeLabel, freeSpinCount, freeSpinHint, rollEpic } from '../src/systems/draws';
import { freshSave, makeStore, MemoryStorage, seededRng, sequenceRng } from './helpers';

const T = 1_700_000_000_000;

function storeWithRng(state: SaveState, rng: () => number): Store {
  return new Store({ state, storage: new MemoryStorage(), rng, now: () => T });
}

describe('v1.5 task rewards: XP and RP for routine care', () => {
  it('cleaning a mess gives XP and RP, and the RP is spendable in the Store', () => {
    const { store } = makeStore();
    store.state.rescuePoints = BALANCE.SHOP.basicFurniture.twig_bundle - BALANCE.RP.cleanMess;
    store.activeRoom.messes.push({ id: 'mess_t1', kind: 'pellet', x: 3, y: 3, contaminated: false, createdAtSec: 0 });
    const xp0 = store.state.xp;
    const res = store.cleanMess('mess_t1');
    expect(res.ok).toBe(true);
    expect(res.xpGained).toBe(BALANCE.XP.cleanMess);
    expect(res.rpGained).toBe(BALANCE.RP.cleanMess);
    expect(store.state.xp).toBe(xp0 + BALANCE.XP.cleanMess);
    expect(store.state.rescuePoints).toBe(BALANCE.SHOP.basicFurniture.twig_bundle);
    // Spend the task RP on a Store item.
    const buy = store.buyFurniture('twig_bundle');
    expect(buy.ok).toBe(true);
    expect(store.state.toyBin.some((t) => t.itemId === 'twig_bundle' && t.qty > 0)).toBe(true);
  });

  it('refilling a seed bowl pays XP + RP and dumping it pays nothing', () => {
    const { store } = makeStore();
    const seed = store.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    store.state.pantry.basic_seed = 5;
    seed.fill = 0;
    const xp0 = store.state.xp;
    const rp0 = store.state.rescuePoints;
    const refill = store.bowlAction(seed.id);
    expect(refill.ok).toBe(true);
    expect(refill.message).toMatch(/Refilled/i);
    expect(refill.message).toContain(`+${BALANCE.XP.refillBowl} XP`);
    expect(refill.message).toContain(`+${BALANCE.RP.refillBowl} RP`);
    expect(refill.xpGained).toBe(BALANCE.XP.refillBowl);
    expect(refill.rpGained).toBe(BALANCE.RP.refillBowl);
    expect(store.state.xp).toBe(xp0 + BALANCE.XP.refillBowl);
    expect(store.state.rescuePoints).toBe(rp0 + BALANCE.RP.refillBowl);

    const dump = store.bowlAction(seed.id);
    expect(dump.ok).toBe(true);
    expect(dump.xpGained).toBe(0);
    expect(dump.rpGained).toBe(0);
    expect(store.state.rescuePoints).toBe(rp0 + BALANCE.RP.refillBowl);
  });

  it('a free Emergency Basic Pinch refill pays XP only, and a water refill pays XP + RP', () => {
    const { store } = makeStore();
    const seed = store.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    store.state.pantry.basic_seed = 0;
    seed.fill = 0;
    const pinch = store.bowlAction(seed.id);
    expect(pinch.message).toMatch(/Emergency Basic Pinch/i);
    expect(pinch.xpGained).toBe(BALANCE.XP.refillBowl);
    expect(pinch.rpGained).toBe(0);

    const water = store.activeRoom.bowls.find((b) => b.kind === 'water')!;
    water.fill = 0;
    const res = store.bowlAction(water.id);
    expect(res.ok).toBe(true);
    expect(res.xpGained).toBe(BALANCE.XP.refillBowl);
    expect(res.rpGained).toBe(BALANCE.RP.refillBowl);
  });

  it('every sanitize step pays XP + RP, and the final refill pays the refill reward', () => {
    const { store } = makeStore();
    const bowl = store.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    bowl.flagged = true;
    bowl.sanitizeStep = 0;
    bowl.fill = 1;
    const steps = [store.bowlAction(bowl.id), store.bowlAction(bowl.id), store.bowlAction(bowl.id), store.bowlAction(bowl.id)];
    expect(steps.map((s) => s.xpGained)).toEqual([
      BALANCE.XP.sanitizeBowl,
      BALANCE.XP.sanitizeBowl,
      BALANCE.XP.sanitizeBowl,
      BALANCE.XP.refillBowl,
    ]);
    expect(steps.map((s) => s.rpGained)).toEqual([
      BALANCE.RP.sanitizeBowl,
      BALANCE.RP.sanitizeBowl,
      BALANCE.RP.sanitizeBowl,
      BALANCE.RP.refillBowl,
    ]);
    expect(bowl.flagged).toBe(false);
    expect(bowl.sanitizeStep).toBe(0);
  });

  it('petting, head-scritches, hand treats and tossing a loose toy give XP', () => {
    const { store } = makeStore();
    const bird = store.state.birds[0];
    bird.trust = 80;
    store.state.pantry.basic_seed = 10;
    const xp0 = store.state.xp;
    const pet = store.petBird(bird.id);
    expect(pet.ok).toBe(true);
    expect(pet.xpGained).toBe(BALANCE.XP.pet);
    const treat = store.handTreatBird(bird.id);
    expect(treat.ok).toBe(true);
    expect(treat.xpGained).toBe(BALANCE.XP.treat);
    const scritch = store.scritchBird(bird.id);
    expect(scritch.ok).toBe(true);
    expect(scritch.xpGained).toBe(BALANCE.XP.scritch);
    expect(scritch.rpGained).toBe(BALANCE.RP.scritch);
    expect(store.state.xp).toBe(xp0 + BALANCE.XP.pet + BALANCE.XP.treat + BALANCE.XP.scritch);

    store.activeRoom.props.push({
      id: 'prop_t1', itemId: 'twig_bundle', kind: 'twig', x: 3, y: 3, yaw: 0, ageSec: 0, usedSec: 99,
    });
    const xp1 = store.state.xp;
    const toss = store.tossLooseProp('prop_t1');
    expect(toss.ok).toBe(true);
    expect(toss.xpGained).toBe(BALANCE.XP.tossToy);
    expect(store.state.xp).toBe(xp1 + BALANCE.XP.tossToy);
  });

  it('placing an item from the Toy Bin pays XP + RP', () => {
    const { store } = makeStore();
    const buy = store.buyFurniture('cardboard_cubby');
    expect(buy.ok).toBe(true);
    const xp0 = store.state.xp;
    const rp0 = store.state.rescuePoints;
    let placed: { ok: boolean } = { ok: false };
    for (let y = 0; y < 12 && !placed.ok; y++) {
      for (let x = 0; x < 12 && !placed.ok; x++) {
        placed = store.placeFurnitureFromBin('cardboard_cubby', x, y, 0);
      }
    }
    expect(placed.ok).toBe(true);
    expect(store.state.xp).toBe(xp0 + BALANCE.XP.placeDecor);
    expect(store.state.rescuePoints).toBe(rp0 + BALANCE.RP.placeDecor);
  });

  it('daily caps stop refill-loop farming, and a new day resets the caps', () => {
    const { store, clock } = makeStore();
    const seed = store.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    store.state.pantry.basic_seed = 500;
    let xpTotal = 0;
    let rpTotal = 0;
    for (let i = 0; i < 30; i++) {
      store.bowlAction(seed.id); // dump (no reward)
      const res = store.bowlAction(seed.id); // refill
      xpTotal += res.xpGained ?? 0;
      rpTotal += res.rpGained ?? 0;
    }
    expect(xpTotal).toBe(BALANCE.TASKS.dailyXpCap);
    expect(rpTotal).toBe(BALANCE.TASKS.dailyRpCap);
    expect(store.state.taskXpToday).toBe(BALANCE.TASKS.dailyXpCap);
    expect(store.state.taskRpToday).toBe(BALANCE.TASKS.dailyRpCap);
    // Capped tasks give nothing more today.
    store.bowlAction(seed.id);
    const capped = store.bowlAction(seed.id);
    expect(capped.xpGained).toBe(0);
    expect(capped.rpGained).toBe(0);
    // Next day: caps reset and refill pays again.
    clock.advance(24 * 60 * 60 * 1000);
    store.bowlAction(seed.id);
    const nextDay = store.bowlAction(seed.id);
    expect(nextDay.xpGained).toBe(BALANCE.XP.refillBowl);
    expect(nextDay.rpGained).toBe(BALANCE.RP.refillBowl);
  });
});

describe('v1.5 Epic Spin gacha', () => {
  it('a new player starts with one free Epic Spin and the spin is consumed', () => {
    const state = createInitialState(T);
    expect(state.epicSpins).toBe(BALANCE.GACHA.starterEpicSpins);
    expect(BALANCE.GACHA.starterEpicSpins).toBe(1);
    const { store } = makeStore();
    expect(store.state.epicSpins).toBe(1);
    const spin = store.spinEpicGacha();
    expect(spin.ok).toBe(true);
    expect(store.state.epicSpins).toBe(0);
    expect(spin.queueItem?.source).toBe('Epic Spin');
    expect(['green', 'blue', 'gold']).toContain(spin.queueItem?.tier);
    const again = store.spinEpicGacha();
    expect(again.ok).toBe(false);
    expect(store.state.epicSpins).toBe(0);
  });

  it('gold outcome gives a Legendary item from the Legendary pool', () => {
    const store = storeWithRng(freshSave(T), sequenceRng([0.05, 0.1, 0.2]));
    const spin = store.spinEpicGacha();
    expect(spin.ok).toBe(true);
    expect(spin.tier).toBe('gold');
    expect(spin.queueItem?.tier).toBe('gold');
    expect(spin.queueItem?.pool).toBe('legendary');
    expect(LEGENDARY_ALL_IDS).toContain(spin.itemId);
    expect(itemTier(spin.itemId!)).toBe('gold');
    const saved = store.state;
    const gotIt = saved.ownedLegendaries.includes(spin.itemId!) || (saved.pendingCrates ?? []).some((c) => c.itemId === spin.itemId);
    expect(gotIt).toBe(true);
  });

  it('blue and green outcomes give Rare and Common Toy Bin items of the matching rank', () => {
    const blueStore = storeWithRng(freshSave(T), sequenceRng([0.35, 0.1]));
    const blue = blueStore.spinEpicGacha();
    expect(blue.ok).toBe(true);
    expect(blue.tier).toBe('blue');
    expect(blue.queueItem?.tier).toBe('blue');
    expect(EPIC_RARE_POOL.map((e) => e.id)).toContain(blue.itemId);
    expect(itemTier(blue.itemId!)).toBe('blue');
    expect(blueStore.state.toyBin.some((t) => t.itemId === blue.itemId && t.qty > 0)).toBe(true);

    const greenStore = storeWithRng(freshSave(T), sequenceRng([0.85, 0.1]));
    const green = greenStore.spinEpicGacha();
    expect(green.ok).toBe(true);
    expect(green.tier).toBe('green');
    expect(green.queueItem?.tier).toBe('green');
    expect(EPIC_COMMON_POOL.map((e) => e.id)).toContain(green.itemId);
    expect(itemTier(green.itemId!)).toBe('green');
    expect(greenStore.state.toyBin.some((t) => t.itemId === green.itemId && t.qty > 0)).toBe(true);
  });

  it('rollEpic follows the published odds over many pulls (seeded PRNG)', () => {
    const save = createInitialState(T);
    const rng = seededRng(4242);
    const counts = { green: 0, blue: 0, gold: 0 };
    const N = 3000;
    for (let i = 0; i < N; i++) counts[rollEpic(save, 'Test', rng, T).tier ?? 'green']++;
    expect(counts.gold / N).toBeGreaterThan(BALANCE.GACHA.epicGoldChance - 0.04);
    expect(counts.gold / N).toBeLessThan(BALANCE.GACHA.epicGoldChance + 0.04);
    expect(counts.blue / N).toBeGreaterThan(BALANCE.GACHA.epicBlueChance - 0.05);
    expect(counts.blue / N).toBeLessThan(BALANCE.GACHA.epicBlueChance + 0.05);
    expect(counts.green).toBeGreaterThan(0);
  });
});

describe('v1.5 Legendary Spin Gacha', () => {
  it('a new player starts with one free Legendary Spin that gives a gold Legendary item', () => {
    const state = createInitialState(T);
    expect(state.legendarySpins).toBe(BALANCE.GACHA.starterLegendarySpins);
    expect(BALANCE.GACHA.starterLegendarySpins).toBe(1);
    const { store } = makeStore();
    expect(store.state.legendarySpins).toBe(1);
    const spin = store.spinLegendaryGacha();
    expect(spin.ok).toBe(true);
    expect(spin.free).toBe(true);
    expect(store.state.legendarySpins).toBe(0);
    expect(store.state.goldenTokens).toBe(0); // the free spin costs no tokens
    expect(spin.queueItem?.pool).toBe('legendary');
    expect(spin.queueItem?.tier).toBe('gold');
    expect(spin.queueItem?.source).toBe('Legendary Spin');
    expect(LEGENDARY_ALL_IDS).toContain(spin.itemId);
    expect(store.state.pendingDrawQueue.length).toBe(1);
    // No free spin and no tokens: refused, nothing queued.
    const poor = store.spinLegendaryGacha();
    expect(poor.ok).toBe(false);
    expect(poor.error).toContain('25');
    expect(store.state.pendingDrawQueue.length).toBe(1);
  });

  it('uses the free spin before tokens, then spends 25 Golden Feather Tokens per spin', () => {
    const { store } = makeStore();
    const cost = BALANCE.TOKENS.legendarySpinCost;
    store.state.goldenTokens = cost;
    const first = store.spinLegendaryGacha();
    expect(first.ok).toBe(true);
    expect(first.free).toBe(true);
    expect(store.state.goldenTokens).toBe(cost);
    const second = store.spinLegendaryGacha();
    expect(second.ok).toBe(true);
    expect(second.free).toBe(false);
    expect(store.state.goldenTokens).toBe(0);
    expect(store.state.legendarySpins).toBe(0);
    expect(store.state.pendingDrawQueue.length).toBe(2);
    for (const d of store.state.pendingDrawQueue) {
      expect(d.pool).toBe('legendary');
      expect(d.tier).toBe('gold');
      expect(LEGENDARY_ALL_IDS).toContain(d.itemId);
    }
  });

  it('saves keep legendarySpins, and old saves without it load as 0', () => {
    const state = freshSave();
    state.legendarySpins = 2;
    const loaded = migrateSave(JSON.parse(JSON.stringify(state)), 2, T);
    expect(loaded.legendarySpins).toBe(2);
    const raw = JSON.parse(JSON.stringify(freshSave()));
    delete raw.legendarySpins;
    expect(migrateSave(raw, 2, T).legendarySpins).toBe(0);
  });
});

describe('v1.5 item ranks: green, blue, gold', () => {
  it('every catalog item has one rank, and all legendary items are gold', () => {
    for (const def of Object.values(CATALOG)) {
      expect(['green', 'blue', 'gold']).toContain(def.tier);
    }
    for (const id of LEGENDARY_ALL_IDS) expect(itemTier(id)).toBe('gold');
    expect(LEGENDARY_DECOR_IDS.every((id) => itemTier(id) === 'gold')).toBe(true);
    expect(MYSTERY_CRATE_IDS.every((id) => itemTier(id) === 'gold')).toBe(true);
    expect(LEGENDARY_ALL_IDS.length).toBe(15);
    expect(getCatalogItem('legendary_rainfall_fountain')?.tier).toBe('gold');
  });

  it('has green, blue and gold items, including blue and green Epic Spin pools', () => {
    const tiers = Object.values(CATALOG).map((d) => d.tier);
    expect(tiers.filter((t) => t === 'green').length).toBeGreaterThan(0);
    expect(tiers.filter((t) => t === 'blue').length).toBeGreaterThan(0);
    expect(tiers.filter((t) => t === 'gold').length).toBe(15);
    expect(itemTier('twig_bundle')).toBe('green');
    expect(itemTier('ceramic_fountain_bath')).toBe('blue');
    expect(itemTier('not_a_real_item')).toBe('green');
    expect(EPIC_RARE_POOL.length).toBeGreaterThan(0);
    expect(EPIC_COMMON_POOL.length).toBeGreaterThan(0);
    for (const e of ENRICHMENT_POOL) expect(['green', 'blue']).toContain(itemTier(e.id));
    expect(EPIC_RARE_POOL.every((e) => itemTier(e.id) === 'blue')).toBe(true);
    expect(EPIC_COMMON_POOL.every((e) => itemTier(e.id) === 'green')).toBe(true);
    expect(tierForPrice(15)).toBe('green');
    expect(tierForPrice(80)).toBe('blue');
    expect(ITEM_TIERS.gold.name).toBe('Legendary');
    expect(ITEM_TIERS.blue.name).toBe('Rare');
    expect(ITEM_TIERS.green.name).toBe('Common');
  });

  it('saves keep epicSpins and task reward fields, and old saves without epicSpins load as 0', () => {
    const state = freshSave();
    state.epicSpins = 2;
    state.taskRewardDay = '2023-11-14';
    state.taskXpToday = 12;
    state.taskRpToday = 3;
    state.birds[0].petTimesMs = [111111, 222222, 333333];
    const loaded = migrateSave(JSON.parse(JSON.stringify(state)), 2, T);
    expect(loaded.birds[0].petTimesMs).toEqual([111111, 222222, 333333]);
    expect(loaded.epicSpins).toBe(2);
    expect(loaded.taskRewardDay).toBe('2023-11-14');
    expect(loaded.taskXpToday).toBe(12);
    expect(loaded.taskRpToday).toBe(3);
    const raw = JSON.parse(JSON.stringify(state));
    delete raw.epicSpins;
    delete raw.taskRewardDay;
    delete raw.taskXpToday;
    delete raw.taskRpToday;
    const old = migrateSave(raw, 2, T);
    expect(old.epicSpins).toBe(0);
    expect(old.taskRewardDay).toBeNull();
    expect(old.taskXpToday).toBe(0);
    expect(old.taskRpToday).toBe(0);
  });
});

describe('v1.6 available free spin indicator helpers', () => {
  it('counts free Epic + Legendary spins and builds the badge label and HUD hint', () => {
    const { store } = makeStore(31, T);
    // New keeper: 1 free Epic Spin + 1 free Legendary Spin.
    expect(store.state.epicSpins).toBe(1);
    expect(store.state.legendarySpins).toBe(1);
    expect(freeSpinCount(store.state)).toBe(2);
    expect(freeSpinBadgeLabel(store.state)).toBe('Free ×2');
    expect(freeSpinHint(store.state)).toBe('🎰 You have 2 free spins! Open Store → Gacha to use them.');

    // Use the Epic Spin: one free spin stays.
    expect(store.spinEpicGacha().ok).toBe(true);
    expect(freeSpinCount(store.state)).toBe(1);
    expect(freeSpinBadgeLabel(store.state)).toBe('Free');
    expect(freeSpinHint(store.state)).toBe('🎰 You have a free spin! Open Store → Gacha to use it.');

    // Use the Legendary Spin: nothing is shown any more.
    expect(store.spinLegendaryGacha().ok).toBe(true);
    expect(freeSpinCount(store.state)).toBe(0);
    expect(freeSpinBadgeLabel(store.state)).toBe('');
    expect(freeSpinHint(store.state)).toBe('');
  });

  it('only counts the spins that are actually free (paid Legendary spins need tokens)', () => {
    const { store } = makeStore(31, T);
    store.state.epicSpins = 0;
    store.state.legendarySpins = 0;
    store.state.goldenTokens = BALANCE.TOKENS.legendarySpinCost;
    expect(freeSpinCount(store.state)).toBe(0);
    expect(freeSpinBadgeLabel(store.state)).toBe('');
    // A paid Legendary Spin works, but it does not create a free spin.
    const paid = store.spinLegendaryGacha();
    expect(paid.ok).toBe(true);
    expect(paid.free).toBe(false);
    expect(freeSpinCount(store.state)).toBe(0);
  });
});
