import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { CATALOG, SEASONAL_DECOR_IDS, SEASON_LABELS, getCatalogItem, itemTier, seasonalDecorSeason } from '../src/data/catalog';
import { buildFurnitureMesh } from '../src/engine/propFactory';
import { seasonFor } from '../src/state/clock';
import type { PlacedItem } from '../src/state/types';
import { makeStore } from './helpers';

/** Local noon on the 15th of a month (0 = January), so timezone never shifts the season. */
const localMonth = (month: number, day = 15): number => new Date(2026, month, day, 12, 0, 0).getTime();

function placed(itemId: string): PlacedItem {
  return { uid: `u_${itemId}`, itemId, x: 3, y: 3, rotation: 0, trustedBirdIds: [], noveltySec: 0 };
}

describe('v1.32 seasonal loft decor', () => {
  it('maps the device calendar to the four seasons', () => {
    expect(seasonFor(localMonth(0))).toBe('winter');
    expect(seasonFor(localMonth(1))).toBe('winter');
    expect(seasonFor(localMonth(2, 1))).toBe('spring');
    expect(seasonFor(localMonth(4, 31))).toBe('spring');
    expect(seasonFor(localMonth(5, 1))).toBe('summer');
    expect(seasonFor(localMonth(7, 31))).toBe('summer');
    expect(seasonFor(localMonth(8, 1))).toBe('autumn');
    expect(seasonFor(localMonth(10, 30))).toBe('autumn');
    expect(seasonFor(localMonth(11, 1))).toBe('winter');
    expect(seasonFor(localMonth(11, 31))).toBe('winter');
  });

  it('has one 1×1 cosmetic decor piece per season, each with its own price and render', () => {
    expect(SEASONAL_DECOR_IDS).toHaveLength(4);
    expect(SEASONAL_DECOR_IDS.map((id) => seasonalDecorSeason(id))).toEqual(['spring', 'summer', 'autumn', 'winter']);
    const renders = new Set<string>();
    for (const id of SEASONAL_DECOR_IDS) {
      const def = getCatalogItem(id)!;
      expect(def, id).toBeTruthy();
      expect(def.kind, id).toBe('furniture');
      expect(def.category, id).toBe('decor');
      expect(def.w, id).toBe(1);
      expect(def.d, id).toBe(1);
      expect(def.activity, id).toBeUndefined();
      expect(def.hideout, id).toBeFalsy();
      expect(def.season, id).toBe(seasonalDecorSeason(id));
      expect(SEASON_LABELS[def.season!], id).toBeTruthy();
      expect(BALANCE.SHOP.seasonalFurniture[id], id).toBeGreaterThan(0);
      expect(itemTier(id), id).toBe('blue');
      renders.add(def.render);
    }
    expect(renders.size).toBe(4);
    expect(seasonalDecorSeason('twig_bundle')).toBeNull();
    expect(seasonalDecorSeason('not_an_item')).toBeNull();
  });

  it('builds a real mesh for every seasonal piece', () => {
    for (const id of SEASONAL_DECOR_IDS) {
      const mesh = buildFurnitureMesh(placed(id));
      expect(mesh.children.length, id).toBeGreaterThan(0);
      expect(mesh.userData.itemId, id).toBe(id);
    }
  });

  it('sells only the in-season piece for RP and puts it in the Toy Bin', () => {
    const { store } = makeStore(5, localMonth(2, 10)); // spring
    store.state.rescuePoints = 1000;
    const price = BALANCE.SHOP.seasonalFurniture.spring_blossom_basket;
    const res = store.buySeasonalFurniture('spring_blossom_basket');
    expect(res.ok).toBe(true);
    expect(res.price).toBe(price);
    expect(store.state.rescuePoints).toBe(1000 - price);
    expect(store.state.toyBin.find((t) => t.itemId === 'spring_blossom_basket')?.qty).toBe(1);

    // Buying it again stacks a second copy.
    expect(store.buySeasonalFurniture('spring_blossom_basket').ok).toBe(true);
    expect(store.state.toyBin.find((t) => t.itemId === 'spring_blossom_basket')?.qty).toBe(2);
  });

  it('refuses out-of-season pieces without taking RP, and refuses non-seasonal items', () => {
    const { store } = makeStore(5, localMonth(2, 10)); // spring
    store.state.rescuePoints = 1000;
    const winter = store.buySeasonalFurniture('winter_snow_globe');
    expect(winter.ok).toBe(false);
    expect(winter.error).toContain('back in Winter');
    expect(store.state.rescuePoints).toBe(1000);
    expect(store.state.toyBin.some((t) => t.itemId === 'winter_snow_globe')).toBe(false);

    expect(store.buySeasonalFurniture('twig_bundle').ok).toBe(false);
    expect(store.buySeasonalFurniture('not_seasonal').ok).toBe(false);
  });

  it('refuses a purchase when RP is too low', () => {
    const { store } = makeStore(5, localMonth(2, 10)); // spring
    store.state.rescuePoints = 10;
    const res = store.buySeasonalFurniture('spring_blossom_basket');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Not enough RP');
    expect(store.state.rescuePoints).toBe(10);
    expect(store.state.toyBin.some((t) => t.itemId === 'spring_blossom_basket')).toBe(false);
  });

  it('moves the sale to the next season, but keeps owned pieces in the Toy Bin year-round', () => {
    const { store, clock } = makeStore(5, localMonth(2, 10)); // spring
    store.state.rescuePoints = 5000;
    expect(store.buySeasonalFurniture('spring_blossom_basket').ok).toBe(true);
    expect(store.buySeasonalFurniture('summer_sunflower_pot').ok).toBe(false);

    clock.nowMs = localMonth(5, 10); // summer
    expect(store.buySeasonalFurniture('summer_sunflower_pot').ok).toBe(true);
    expect(store.buySeasonalFurniture('spring_blossom_basket').ok).toBe(false);
    // The spring basket bought earlier is still yours to place.
    expect(store.state.toyBin.find((t) => t.itemId === 'spring_blossom_basket')?.qty).toBe(1);
  });

  it('lets God mode buy any seasonal piece at any time for free', () => {
    const { store } = makeStore(9, localMonth(2, 10)); // spring
    store.state.settings.godMode = true;
    store.state.rescuePoints = 0;
    const res = store.buySeasonalFurniture('winter_snow_globe');
    expect(res.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(0);
    expect(store.state.toyBin.find((t) => t.itemId === 'winter_snow_globe')?.qty).toBe(1);
    for (const id of SEASONAL_DECOR_IDS) expect(store.buySeasonalFurniture(id).ok, id).toBe(true);
  });

  it('keeps seasonal pieces out of the draw pools and the Basics shelf', () => {
    for (const id of SEASONAL_DECOR_IDS) {
      expect(CATALOG[id].rarity).toBe('enrichment');
      expect(BALANCE.SHOP.basicFurniture[id]).toBeUndefined();
    }
  });
});
