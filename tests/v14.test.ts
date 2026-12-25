import { describe, expect, it } from 'vitest';
import { MORPHS, FANCY_MORPHS, SUPER_RARE_MORPHS, RARE_WILD_MORPHS, BANDED_DOMESTIC_MORPHS, MORPH_FEATURES, BREED_FEATURE_IDS, WILD_ACCENT_MORPHS } from '../src/data/breeds';
import { CATALOG, ENRICHMENT_POOL, getCatalogItem, LEGENDARY_DECOR_IDS, LEGENDARY_POOL } from '../src/data/catalog';
import { canBirdUseFurniture, furnitureLevels, furnitureRise, hideoutEntryTile, reachableHeights } from '../src/state/grid';
import type { Pigeon, PlacedItem, RoomState } from '../src/state/types';

function placed(uid: string, itemId: string, x: number, y: number): PlacedItem {
  return { uid, itemId, x, y, rotation: 0, trustedBirdIds: [], noveltySec: 0 } as PlacedItem;
}
function room(furniture: PlacedItem[]): RoomState {
  return { id: 'room_1', furniture, bowls: [], messes: [], birds: [] } as unknown as RoomState;
}
const disabled = { hasPermanentDisability: true, disabilityType: 'mild_limp' } as unknown as Pigeon;

describe('v1.4 inclusive paths: ramps, bridges and stairs', () => {
  it('keeps every path piece step at 0.9 or less and ties rise to its top level', () => {
    for (const def of Object.values(CATALOG)) {
      if (!Array.isArray(def.levels) || def.levels.length === 0) continue;
      const levels = [...def.levels].sort((a, b) => a - b);
      for (let i = 1; i < levels.length; i++) {
        expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(0.9001);
      }
      // Ramps and stairs serve their top step; a sky bridge is stood on at its deck (lowest level) and links upward.
      const top = levels[levels.length - 1];
      // A two-level elevated link (sky bridge) keeps its deck height; ramps, stairs and towers serve their top step.
      const expectedRise = def.elevated && !def.ramp && levels.length === 2 && levels[0] > 0 ? levels[0] : top;
      expect(def.rise).toBe(expectedRise);
      expect(furnitureRise(def.id)).toBe(def.rise);
    }
  });

  it('adds the six new path pieces to the catalog and the Enrichment Draw pool', () => {
    for (const id of ['low_padded_ramp', 'grippy_carpet_staircase', 'switchback_ramp', 'rope_rail_sky_bridge', 'wobble_balance_plank', 'stepping_stone_hoppers']) {
      expect(getCatalogItem(id), id).toBeTruthy();
      expect(ENRICHMENT_POOL.some((e) => e.id === id), id).toBe(true);
    }
    expect(furnitureLevels('grippy_carpet_staircase')).toEqual([0.45, 1.35]);
    expect(furnitureLevels('switchback_ramp')).toEqual([0, 0.45, 1.35]);
    expect(furnitureLevels('rope_rail_sky_bridge')).toEqual([1.35, 2.2]);
  });

  it('lets a disabled bird climb a staircase chain to a 2.2 tower but not a lone low ramp', () => {
    const loft = placed('loft', 'legendary_hanging_loft_gym', 6, 6); // 2x2 at cols 6-7, rows 6-7
    const stairs = placed('stairs', 'grippy_carpet_staircase', 5, 7); // touches (6,7)
    const lowRamp = placed('low', 'low_padded_ramp', 4, 6); // touches loft only through empty gap

    expect(canBirdUseFurniture(room([]), disabled, loft)).toBe(false);
    expect(canBirdUseFurniture(room([loft, lowRamp]), disabled, loft)).toBe(false);
    expect(canBirdUseFurniture(room([loft, stairs]), disabled, loft)).toBe(true);

    const lowOnly = room([placed('perch', 'bark_branch_perch', 3, 3), placed('ramp', 'cozy_ramp', 2, 3)]);
    expect(canBirdUseFurniture(lowOnly, disabled, lowOnly.furniture[0])).toBe(true);
    expect(reachableHeights(lowOnly).has(0.45)).toBe(true);
  });

  it('lets a switchback ramp reach a 1.35 shelf and keeps a lone sky bridge out of floor reach', () => {
    const shelf = placed('shelf', 'wide_flat_wall_shelf', 5, 5);
    const zig = placed('zig', 'switchback_ramp', 3, 4); // 2x2 at cols 3-4, rows 4-5, touches (5,5)
    expect(canBirdUseFurniture(room([shelf, zig]), disabled, shelf)).toBe(true);
    expect(canBirdUseFurniture(room([shelf]), disabled, shelf)).toBe(false);
    const bridgeOnly = room([placed('bridge', 'rope_rail_sky_bridge', 6, 6)]);
    expect(reachableHeights(bridgeOnly).has(1.35)).toBe(false);
  });

  it('marks the wide plank swing and low hideouts as disabled-friendly', () => {
    const swing = placed('swing', 'wide_plank_swing', 2, 2);
    expect(canBirdUseFurniture(room([swing]), disabled, swing)).toBe(true);
    const nest = placed('nest', 'seagrass_basket_nest', 1, 1);
    expect(canBirdUseFurniture(room([nest]), disabled, nest)).toBe(true);
    const loftBox = placed('box', 'wooden_loft_hideout_box', 7, 7);
    expect(canBirdUseFurniture(room([loftBox]), disabled, loftBox)).toBe(false);
  });

  it('gives every new hideout a front entry tile and adds the new nooks and shelves to the pool', () => {
    for (const id of ['seagrass_basket_nest', 'fruit_crate_condo', 'mossy_arch_igloo', 'wooden_loft_hideout_box']) {
      expect(getCatalogItem(id)?.hideout, id).toBe(true);
      expect(hideoutEntryTile(id, 4, 4, 0), id).not.toBeNull();
      expect(ENRICHMENT_POOL.some((e) => e.id === id), id).toBe(true);
    }
    for (const id of ['wide_flat_wall_shelf', 'corner_lookout_platform']) {
      expect(getCatalogItem(id)?.elevated, id).toBe(true);
      expect(ENRICHMENT_POOL.some((e) => e.id === id), id).toBe(true);
    }
  });

  it('adds four high-interactivity Legendary items to the Legendary spin pool and Token shelf', () => {
    for (const id of ['legendary_seed_bar', 'legendary_ornament_mobile', 'legendary_faux_tree', 'legendary_cardboard_castle']) {
      expect(getCatalogItem(id)?.rarity, id).toBe('legendary');
      expect((LEGENDARY_DECOR_IDS as readonly string[]).includes(id), id).toBe(true);
      expect(LEGENDARY_POOL.some((e) => e.id === id), id).toBe(true);
    }
    // The faux tree and cardboard castle are hideouts, so they get a front entry tile.
    expect(hideoutEntryTile('legendary_faux_tree', 3, 3, 0)).not.toBeNull();
    expect(hideoutEntryTile('legendary_cardboard_castle', 3, 3, 0)).not.toBeNull();
  });

  it('v1.4 breed roster: every morph is well formed and the new tier pools are complete', () => {
    for (const [id, def] of Object.entries(MORPHS)) {
      expect(def.id, id).toBe(id);
      expect(def.weight[0]).toBeLessThan(def.weight[1]);
    }
    for (const id of ['spread_black', 'brown_bar', 'dilute_silver', 'almond', 'golden_winged', 'mosaic', 'ice_pigeon', 'harlequin', 'homer', 'release_dove', 'runt', 'roller', 'old_german_owl', 'pouter', 'trumpeter', 'modena', 'capuchine', 'silky_fantail'] as const) {
      expect(MORPHS[id], id).toBeTruthy();
    }
    expect(MORPHS.runt.weight[0]).toBeGreaterThanOrEqual(420);
    expect(SUPER_RARE_MORPHS).toEqual(['golden_winged', 'mosaic', 'harlequin']);
    expect(RARE_WILD_MORPHS).toContain('spread_black');
    expect(BANDED_DOMESTIC_MORPHS).toEqual(['homer', 'release_dove', 'runt', 'roller']);
    for (const id of FANCY_MORPHS) expect(MORPHS[id]?.fancy, id).toBe(true);
    const allWild: string[] = [...WILD_ACCENT_MORPHS, ...RARE_WILD_MORPHS, ...SUPER_RARE_MORPHS, 'ice_pigeon'];
    for (const id of allWild) expect((MORPHS as Record<string, { fancy?: boolean }>)[id]?.fancy, id).toBe(false);
    for (const id of ['fantail', 'jacobin', 'frillback', 'lahore', 'archangel', 'old_german_owl', 'pouter', 'trumpeter', 'oriental_frill', 'modena', 'capuchine', 'silky_fantail'] as const) {
      expect(MORPH_FEATURES[id], id).toBeTruthy();
    }
    expect(new Set(BREED_FEATURE_IDS).size).toBe(new Set(Object.values(MORPH_FEATURES)).size);
  });
});
