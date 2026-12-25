import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { CATALOG, ENRICHMENT_POOL, LEGENDARY_DECOR_IDS, LEGENDARY_POOL, poolOdds } from '../src/data/catalog';
import {
  isHighCareRelease,
  releaseGoldChance,
  resolveEnrichmentDuplicate,
  rollEnrichment,
  rollLegendary,
  rollReleaseDraws,
  tradeTokens,
} from '../src/systems/draws';
import { freshSave, seededRng, sequenceRng } from './helpers';

describe('draws.ts — odds, pity, duplicates and tokens', () => {
  it('uses base 10% Gold Upgrade chance and +5% High-Care bonus', () => {
    expect(releaseGoldChance(false)).toBeCloseTo(0.1, 10);
    expect(releaseGoldChance(true)).toBeCloseTo(0.15, 10);

    // First rng value is the gold-upgrade roll.
    const s1 = freshSave();
    const low = rollReleaseDraws(s1, { highCare: true }, sequenceRng([0.14], 0.3), 1000);
    expect(low.goldUpgrade).toBe(true);
    expect(low.draws[0].pool).toBe('legendary');

    const s2 = freshSave();
    const high = rollReleaseDraws(s2, { highCare: false }, sequenceRng([0.12], 0.3), 1000);
    expect(high.goldUpgrade).toBe(false);
    expect(high.draws[0].pool).toBe('enrichment');

    const s3 = freshSave();
    const standard = rollReleaseDraws(s3, { highCare: true }, sequenceRng([0.08], 0.3), 1000);
    expect(standard.goldUpgrade).toBe(true);
  });

  it('grants a bonus Legendary spin every 5th wild release and resets the counter', () => {
    const save = freshSave();
    save.releasePityCounter = 4;
    const res = rollReleaseDraws(save, { highCare: false }, sequenceRng([0.99], 0.3), 1000);
    expect(res.goldUpgrade).toBe(false);
    expect(res.extraLegendary).toBe(true);
    expect(res.draws).toHaveLength(2);
    expect(res.draws[0].pool).toBe('enrichment');
    expect(res.draws[1].pool).toBe('legendary');
    expect(save.releasePityCounter).toBe(0);

    // Not a 5th release -> one draw only.
    const res2 = rollReleaseDraws(save, { highCare: false }, sequenceRng([0.99], 0.3), 1000);
    expect(res2.extraLegendary).toBe(false);
    expect(res2.draws).toHaveLength(1);
    expect(save.releasePityCounter).toBe(1);
  });

  it('10-spin hard pity guarantees an unowned Legendary even when RNG keeps picking the same owned item', () => {
    const save = freshSave();
    // Adversarial setup: the first weighted item is already owned, and RNG 0.0 keeps picking it.
    save.ownedLegendaries = ['legendary_rainfall_fountain'];
    const results = [];
    for (let i = 0; i < 10; i++) results.push(rollLegendary(save, 'test', () => 0.0, 1000 + i));
    for (let i = 0; i < 9; i++) {
      expect(results[i].duplicate).toBe(true);
      expect(results[i].tokensAwarded).toBe(BALANCE.DRAWS.duplicateTokens.legendary);
    }
    // 10th spin is forced to a different, unowned entry.
    expect(results[9].duplicate).toBe(false);
    expect(results[9].itemId).not.toBe('legendary_rainfall_fountain');
    expect(save.ownedLegendaries.length).toBe(2);
    expect(save.goldenTokens).toBe(9 * 15);
    expect(save.legendaryPityCounter).toBe(0);
  });

  it('never yields more than 9 consecutive duplicate Legendary spins while unowned entries remain', () => {
    const save = freshSave();
    const rng = seededRng(99);
    let streak = 0;
    let maxStreak = 0;
    for (let i = 0; i < 40; i++) {
      const item = rollLegendary(save, 'test', rng, 1000 + i);
      if (item.duplicate) {
        streak++;
        maxStreak = Math.max(maxStreak, streak);
      } else {
        streak = 0;
      }
    }
    expect(maxStreak).toBeLessThanOrEqual(BALANCE.DRAWS.legendaryHardPity - 1);
  });

  it('converts Legendary duplicates automatically to 15 Golden Feather Tokens', () => {
    const save = freshSave();
    save.ownedLegendaries = ['legendary_rainfall_fountain'];
    const res = rollLegendary(save, 'test', () => 0.0, 1000);
    expect(res.duplicate).toBe(true);
    expect(res.tokensAwarded).toBe(15);
    expect(save.goldenTokens).toBe(15);
    // Item was not added twice.
    expect(save.toyBin.filter((t) => t.itemId === 'legendary_rainfall_fountain')).toHaveLength(0);
    // Duplicate counter moved toward hard pity.
    expect(save.legendaryPityCounter).toBe(1);
  });

  it('Enrichment duplicates stack in the Toy Bin or melt for 3 tokens', () => {
    const save = freshSave();
    save.toyBin = [];
    const first = rollEnrichment(save, 'test', () => 0.0, 1000);
    expect(first.itemId).toBe('twig_bundle');
    expect(first.duplicate).toBe(false);
    const second = rollEnrichment(save, 'test', () => 0.0, 1001);
    expect(second.duplicate).toBe(true);
    expect(second.duplicateChoiceOpen).toBe(true);
    expect(save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty).toBe(2);

    expect(resolveEnrichmentDuplicate(save, second.id, false)).toBe(true);
    expect(save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty).toBe(1);
    expect(save.goldenTokens).toBe(3);
    expect(resolveEnrichmentDuplicate(save, second.id, false)).toBe(false);

    const third = rollEnrichment(save, 'test', () => 0.0, 1002);
    expect(third.duplicate).toBe(true);
    expect(resolveEnrichmentDuplicate(save, third.id, true)).toBe(true);
    expect(save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty).toBe(2);
    expect(save.goldenTokens).toBe(3);
  });

  it('mystery crates from Legendary pulls land at the door and track ownership', () => {
    const save = freshSave();
    // Pick a crate: find an rng value that lands in a crate's slice.
    const total = LEGENDARY_POOL.reduce((s, e) => s + e.weight, 0);
    let acc = 0;
    let crateId = '';
    let target = 0;
    for (const e of LEGENDARY_POOL) {
      if (e.id.startsWith('mystery_crate_')) {
        crateId = e.id;
        target = (acc + e.weight / 2) / total;
        break;
      }
      acc += e.weight;
    }
    expect(crateId).toBeTruthy();
    const res = rollLegendary(save, 'test', () => target, 1000);
    expect(res.itemId).toBe(crateId);
    expect(save.pendingCrates.some((c) => c.itemId === crateId && c.roomId === 'room_1')).toBe(true);
    expect(save.ownedLegendaries).toContain(crateId);
  });

  it('token shelf prices and grants match 50 / 80 / 10', () => {
    expect(BALANCE.TOKENS.legendaryDecorCost).toBe(50);
    expect(BALANCE.TOKENS.mysteryCrateCost).toBe(80);
    expect(BALANCE.TOKENS.choicePackCost).toBe(10);
    const save = freshSave();
    save.goldenTokens = 50;
    const decorId = LEGENDARY_DECOR_IDS[0];
    const r1 = tradeTokens(save, 'legendary_decor', { itemId: decorId, nowMs: 1000 });
    expect(r1.ok).toBe(true);
    expect(save.goldenTokens).toBe(0);
    expect(save.ownedLegendaries).toContain(decorId);
    expect(save.toyBin.find((t) => t.itemId === decorId)?.qty).toBe(1);
    expect(tradeTokens(save, 'legendary_decor', { itemId: decorId }).ok).toBe(false);

    save.goldenTokens = 80;
    const r2 = tradeTokens(save, 'mystery_crate', { itemId: 'mystery_crate_lahore', nowMs: 1000 });
    expect(r2.ok).toBe(true);
    expect(save.goldenTokens).toBe(0);
    expect(save.pendingCrates.some((c) => c.itemId === 'mystery_crate_lahore')).toBe(true);

    // 10-Token Choice Pack: guaranteed Uncommon/Rare Enrichment pick + 2 fancy twig bundles (no cheap peanuts).
    save.goldenTokens = 10;
    const peanutsBefore = save.pantry.peanuts;
    const twigsBeforePack = save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty ?? 0;
    const rPack = tradeTokens(save, 'choice_pack', { rng: () => 0.3 });
    expect(rPack.ok).toBe(true);
    expect(save.goldenTokens).toBe(0);
    expect(save.pantry.peanuts).toBe(peanutsBefore);
    expect(save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty).toBe(twigsBeforePack + 2);
    expect(rPack.queueItem?.title).toContain('Choice Pack');

    save.goldenTokens = 10;
    const twigsBefore = save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty ?? 0;
    expect(tradeTokens(save, 'twig_pack').ok).toBe(true);
    expect(save.toyBin.find((t) => t.itemId === 'twig_bundle')?.qty).toBe(twigsBefore + 3);

    save.goldenTokens = 9;
    expect(tradeTokens(save, 'choice_pack').ok).toBe(false);
  });

  it('High-Care release check requires 75%+ Happiness AND 40%+ Trust', () => {
    const save = freshSave();
    const bird = save.birds[0];
    bird.happiness = 75;
    bird.trust = 0;
    expect(isHighCareRelease(bird)).toBe(false); // one peanut no longer buys High-Care
    bird.trust = 40;
    expect(isHighCareRelease(bird)).toBe(true);
    bird.happiness = 74.9;
    bird.trust = 90;
    expect(isHighCareRelease(bird)).toBe(false);
  });

  it('exposes fully transparent odds for both pools', () => {
    const enrichment = poolOdds(ENRICHMENT_POOL);
    expect(enrichment.length).toBe(ENRICHMENT_POOL.length);
    expect(enrichment.every((e) => e.name && e.pct.endsWith('%'))).toBe(true);
    const legendary = poolOdds(LEGENDARY_POOL);
    expect(legendary.length).toBe(LEGENDARY_POOL.length);
    expect(legendary.length).toBe(LEGENDARY_POOL.length);
    expect(legendary.some((e) => e.id === 'mystery_crate_king')).toBe(true);
    expect(legendary.some((e) => e.id === 'mystery_crate_oriental_frill')).toBe(true);
    expect(legendary.every((e) => CATALOG[e.id])).toBe(true);
  });
});
