import { BALANCE } from '../data/balance';
import {
  BASIC_FURNITURE_IDS,
  CATALOG,
  ENRICHMENT_POOL,
  EPIC_COMMON_POOL,
  EPIC_RARE_POOL,
  LEGENDARY_ALL_IDS,
  LEGENDARY_DECOR_IDS,
  LEGENDARY_POOL,
  MYSTERY_CRATE_IDS,
  isMysteryCrate,
  itemTier,
  poolOdds,
} from '../data/catalog';
import { addFood, addToToyBin, nextUid, removeFromToyBin } from '../state/factories';
import type { DrawQueueItem, DrawRecord, Pigeon, SaveState } from '../state/types';

export type PoolEntry = { id: string; weight: number };

/** Weighted pick from a draw pool. */
export function pickWeighted(pool: PoolEntry[], rng: () => number = Math.random): string {
  const usable = pool.filter((e) => e.weight > 0);
  if (usable.length === 0) throw new Error('Draw pool is empty.');
  const total = usable.reduce((sum, e) => sum + e.weight, 0);
  let roll = rng() * total;
  for (const entry of usable) {
    roll -= entry.weight;
    if (roll < 0) return entry.id;
  }
  return usable[usable.length - 1].id;
}

export function releaseGoldChance(highCare: boolean): number {
  return BALANCE.DRAWS.baseGoldUpgradeChance + (highCare ? BALANCE.DRAWS.highCareGoldUpgradeBonus : 0);
}

export function isHighCareRelease(bird: Pigeon): boolean {
  // High-Care needs BOTH high Happiness and Trust 40+; wild intake stats are pinned in BALANCE.INTAKE.
  return bird.happiness >= BALANCE.HIGH_CARE.happiness && bird.trust >= BALANCE.HIGH_CARE.trust;
}

export function enrichmentOwned(save: SaveState, itemId: string): boolean {
  if (save.toyBin.some((t) => t.itemId === itemId && t.qty > 0)) return true;
  for (const room of Object.values(save.rooms)) {
    if (room.furniture.some((f) => f.itemId === itemId)) return true;
    if (room.props.some((p) => p.itemId === itemId)) return true;
  }
  return false;
}

function pushDraw(save: SaveState, item: Omit<DrawQueueItem, 'id'>, nowMs: number): DrawQueueItem {
  const full: DrawQueueItem = { ...item, tier: item.tier ?? itemTier(item.itemId), id: nextUid(save, 'draw') };
  save.pendingDrawQueue.push(full);
  const rec: DrawRecord = {
    id: full.id,
    pool: full.pool,
    itemId: full.itemId,
    duplicate: full.duplicate,
    tokens: full.tokensAwarded,
    atMs: nowMs,
  };
  save.drawHistory.push(rec);
  if (save.drawHistory.length > 200) save.drawHistory = save.drawHistory.slice(-200);
  return full;
}

/** Roll one Enrichment Draw. Duplicates stay as stackable Toy Bin copies by default and can be melted for 3 tokens. */
export function rollEnrichment(save: SaveState, source: string, rng: () => number = Math.random, nowMs: number = Date.now()): DrawQueueItem {
  const itemId = pickWeighted(ENRICHMENT_POOL, rng);
  const def = CATALOG[itemId];
  const duplicate = enrichmentOwned(save, itemId);
  addToToyBin(save, itemId, 1, true);
  return pushDraw(
    save,
    {
      pool: 'enrichment',
      itemId,
      duplicate,
      title: def?.name ?? itemId,
      subtitle: duplicate ? 'A duplicate copy! Keep it in the Toy Bin, or melt it for 3 Golden Feather Tokens.' : def?.blurb ?? '',
      icon: def?.emoji ?? '🎁',
      tokensAwarded: 0,
      duplicateChoiceOpen: duplicate,
      source,
    },
    nowMs,
  );
}

/**
 * Roll one Legendary Gacha spin.
 * Every 10th spin guarantees an unowned entry. Duplicates become 15 Golden Feather Tokens automatically.
 * Mystery Rescue Crates land physically at the Rescue Room door.
 */
export function rollLegendary(save: SaveState, source: string, rng: () => number = Math.random, nowMs: number = Date.now()): DrawQueueItem {
  save.legendaryPityCounter += 1;
  const owned = new Set(save.ownedLegendaries);
  const unowned = LEGENDARY_POOL.filter((e) => !owned.has(e.id));
  const hardPity = save.legendaryPityCounter >= BALANCE.DRAWS.legendaryHardPity;
  const forceUnowned = hardPity && unowned.length > 0;
  let itemId: string;
  if (forceUnowned) {
    itemId = pickWeighted(unowned, rng);
  } else {
    itemId = pickWeighted(LEGENDARY_POOL, rng);
  }
  const def = CATALOG[itemId];
  const duplicate = owned.has(itemId);
  let tokensAwarded = 0;
  let subtitle = def?.blurb ?? '';
  let icon = def?.emoji ?? '🌟';

  if (duplicate && isMysteryCrate(itemId)) {
    // Mystery Rescue Crates always bring a fresh bird. The player picks: keep the new bird, or exchange the crate for 15 Tokens.
    const exchange = BALANCE.DRAWS.duplicateTokens.legendary;
    save.pendingCrates.push({ id: nextUid(save, 'crate'), itemId, roomId: save.activeRoomId, landedAtMs: nowMs });
    subtitle = `Another ${def?.name ?? 'Mystery Rescue Crate'} landed at the door! Keep the new bird, or exchange the crate for ${exchange} Golden Feather Tokens.`;
    return pushDraw(
      save,
      {
        pool: 'legendary',
        itemId,
        duplicate: true,
        duplicateKind: 'crate',
        title: def?.name ?? itemId,
        subtitle,
        icon,
        tokensAwarded: exchange,
        duplicateChoiceOpen: true,
        source,
      },
      nowMs,
    );
  }
  if (duplicate) {
    tokensAwarded = BALANCE.DRAWS.duplicateTokens.legendary;
    save.goldenTokens += tokensAwarded;
    subtitle = `Duplicate! Converted to ${tokensAwarded} Golden Feather Tokens.`;
    icon = '🪶';
  } else {
    save.legendaryPityCounter = 0;
    save.ownedLegendaries.push(itemId);
    if (isMysteryCrate(itemId)) {
      save.pendingCrates.push({ id: nextUid(save, 'crate'), itemId, roomId: save.activeRoomId, landedAtMs: nowMs });
      subtitle = 'A Mystery Rescue Crate landed by the Rescue Room door! Open it when you have room.';
    } else {
      addToToyBin(save, itemId, 1, true);
      subtitle = def?.blurb ?? '';
    }
  }

  return pushDraw(
    save,
    {
      pool: 'legendary',
      itemId,
      duplicate,
      title: def?.name ?? itemId,
      subtitle,
      icon,
      tokensAwarded,
      duplicateChoiceOpen: false,
      source,
    },
    nowMs,
  );
}

/**
 * v1.5: Roll one Epic Spin. New keepers get one free spin with a real chance at a gold Legendary item.
 * Odds: gold = BALANCE.GACHA.epicGoldChance, blue = BALANCE.GACHA.epicBlueChance, otherwise green.
 * Gold uses the normal Legendary pool (pity, duplicates and Mystery Crates work as usual).
 * Blue and green items land in the Toy Bin; duplicates can stay or be melted for 3 Golden Feather Tokens.
 */
export function rollEpic(save: SaveState, source: string, rng: () => number = Math.random, nowMs: number = Date.now()): DrawQueueItem {
  const G = BALANCE.GACHA;
  const roll = rng();
  if (roll < G.epicGoldChance) {
    const item = rollLegendary(save, source, rng, nowMs);
    item.tier = 'gold';
    return item;
  }
  const blue = roll < G.epicGoldChance + G.epicBlueChance;
  const pool = blue ? EPIC_RARE_POOL : EPIC_COMMON_POOL;
  const itemId = pickWeighted(pool.length > 0 ? pool : ENRICHMENT_POOL, rng);
  const def = CATALOG[itemId];
  const duplicate = enrichmentOwned(save, itemId);
  addToToyBin(save, itemId, 1, true);
  return pushDraw(
    save,
    {
      pool: 'enrichment',
      tier: blue ? 'blue' : 'green',
      itemId,
      duplicate,
      title: def?.name ?? itemId,
      subtitle: duplicate ? 'A duplicate copy! Keep it in the Toy Bin, or melt it for 3 Golden Feather Tokens.' : def?.blurb ?? '',
      icon: def?.emoji ?? '✨',
      tokensAwarded: 0,
      duplicateChoiceOpen: duplicate,
      source,
    },
    nowMs,
  );
}

export interface ReleaseDrawResult {
  draws: DrawQueueItem[];
  goldUpgrade: boolean;
  extraLegendary: boolean;
  highCare: boolean;
  goldChance: number;
}

/**
 * Standard wild release reward:
 *   - 1 Enrichment Draw, with 10% (+5% High-Care) chance to upgrade to Legendary.
 *   - Every 5th wild release adds 1 Legendary spin.
 * Caller must have already checked release eligibility.
 */
export function rollReleaseDraws(
  save: SaveState,
  opts: { highCare: boolean; source?: string },
  rng: () => number = Math.random,
  nowMs: number = Date.now(),
): ReleaseDrawResult {
  const source = opts.source ?? 'Wild release';
  const goldChance = releaseGoldChance(opts.highCare);
  const goldUpgrade = rng() < goldChance;
  const draws: DrawQueueItem[] = [];
  draws.push(goldUpgrade ? rollLegendary(save, `${source} · Gold Upgrade`, rng, nowMs) : rollEnrichment(save, source, rng, nowMs));

  let extraLegendary = false;
  save.releasePityCounter += 1;
  if (save.releasePityCounter >= BALANCE.DRAWS.releasePityEvery) {
    save.releasePityCounter = 0;
    extraLegendary = true;
    draws.push(rollLegendary(save, `${source} · 5th-release Legendary`, rng, nowMs));
  }
  return { draws, goldUpgrade, extraLegendary, highCare: opts.highCare, goldChance };
}

/** Award an Enrichment Draw if the 3-rescue streak is due. Returns null if not due. */
export function rollStreakDrawIfDue(save: SaveState, rng: () => number = Math.random, nowMs: number = Date.now()): DrawQueueItem | null {
  if (save.rescueStreak < BALANCE.DRAWS.enrichmentStreakEvery) return null;
  save.rescueStreak -= BALANCE.DRAWS.enrichmentStreakEvery;
  return rollEnrichment(save, 'Rescue streak reward', rng, nowMs);
}

/** Resolve a duplicate Enrichment draw: keep the Toy Bin copy, or melt it for 3 tokens. */
export function resolveEnrichmentDuplicate(save: SaveState, drawId: string, keepCopy: boolean): boolean {
  const item = save.pendingDrawQueue.find((d) => d.id === drawId);
  if (!item || item.pool !== 'enrichment' || !item.duplicate || !item.duplicateChoiceOpen) return false;
  if (!keepCopy) {
    removeFromToyBin(save, item.itemId, 1);
    item.tokensAwarded = BALANCE.DRAWS.duplicateTokens.enrichment;
    save.goldenTokens += item.tokensAwarded;
    item.subtitle = `Melted into ${item.tokensAwarded} Golden Feather Tokens.`;
    const rec = save.drawHistory.find((r) => r.id === drawId);
    if (rec) rec.tokens = item.tokensAwarded;
  } else {
    item.subtitle = 'Kept as a stackable Toy Bin copy.';
  }
  item.duplicateChoiceOpen = false;
  return true;
}

/**
 * Resolve a duplicate Mystery Crate draw.
 *  - keepBird = true: the new crate stays at the door for a fresh fancy bird (multiple Fantails allowed).
 *  - keepBird = false: the crate is exchanged for 15 Golden Feather Tokens.
 */
export function resolveCrateDuplicate(save: SaveState, drawId: string, keepBird: boolean): boolean {
  const item = save.pendingDrawQueue.find((d) => d.id === drawId);
  if (!item || item.pool !== 'legendary' || item.duplicateKind !== 'crate' || !item.duplicateChoiceOpen) return false;
  if (keepBird) {
    item.subtitle = 'Kept! The Mystery Rescue Crate is waiting by the Rescue Room door.';
  } else {
    const idx = save.pendingCrates.findIndex((c) => c.itemId === item.itemId);
    if (idx < 0) return false;
    save.pendingCrates.splice(idx, 1);
    save.goldenTokens += item.tokensAwarded;
    item.subtitle = `Crate exchanged for ${item.tokensAwarded} Golden Feather Tokens.`;
    const rec = save.drawHistory.find((r) => r.id === drawId);
    if (rec) rec.tokens = item.tokensAwarded;
  }
  item.duplicateChoiceOpen = false;
  return true;
}

export type TokenTradeKind = 'legendary_decor' | 'mystery_crate' | 'choice_pack' | 'twig_pack';

export interface TokenTradeResult {
  ok: boolean;
  error?: string;
  message?: string;
  queueItem?: DrawQueueItem;
}

/** Golden Feather Token trade-in shelf: 50 decor, 80 mystery crate, 10 Choice Pack (guaranteed Uncommon/Rare Enrichment pick + 2 fancy twig bundles) or rare twig pack. */
export function tradeTokens(
  save: SaveState,
  kind: TokenTradeKind,
  opts: { itemId?: string; rng?: () => number; nowMs?: number } = {},
): TokenTradeResult {
  const rng = opts.rng ?? Math.random;
  const nowMs = opts.nowMs ?? Date.now();
  switch (kind) {
    case 'legendary_decor': {
      const cost = BALANCE.TOKENS.legendaryDecorCost;
      const itemId = opts.itemId;
      if (!itemId || !(LEGENDARY_DECOR_IDS as readonly string[]).includes(itemId)) return { ok: false, error: 'Pick a Legendary decor piece first.' };
      if (save.ownedLegendaries.includes(itemId)) return { ok: false, error: 'You already own that Legendary decor.' };
      if (save.goldenTokens < cost) return { ok: false, error: `You need ${cost} Golden Feather Tokens.` };
      save.goldenTokens -= cost;
      save.ownedLegendaries.push(itemId);
      addToToyBin(save, itemId, 1, true);
      const def = CATALOG[itemId];
      const queueItem = pushDraw(save, { pool: 'legendary', itemId, duplicate: false, title: def.name, subtitle: 'Chosen from the Token Trade-In Shelf.', icon: def.emoji, tokensAwarded: 0, duplicateChoiceOpen: false, source: 'Token shelf' }, nowMs);
      return { ok: true, message: `${def.name} added to your Toy Bin!`, queueItem };
    }
    case 'mystery_crate': {
      const cost = BALANCE.TOKENS.mysteryCrateCost;
      const itemId = opts.itemId;
      if (!itemId || !(MYSTERY_CRATE_IDS as readonly string[]).includes(itemId)) return { ok: false, error: 'Pick a Mystery Rescue Crate first.' };
      if (save.goldenTokens < cost) return { ok: false, error: `You need ${cost} Golden Feather Tokens.` };
      save.goldenTokens -= cost;
      if (!save.ownedLegendaries.includes(itemId)) save.ownedLegendaries.push(itemId);
      save.pendingCrates.push({ id: nextUid(save, 'crate'), itemId, roomId: save.activeRoomId, landedAtMs: nowMs });
      const def = CATALOG[itemId];
      const queueItem = pushDraw(save, { pool: 'legendary', itemId, duplicate: false, title: def.name, subtitle: 'Landed by the Rescue Room door. Open the crate when you have room!', icon: def.emoji, tokensAwarded: 0, duplicateChoiceOpen: false, source: 'Token shelf' }, nowMs);
      return { ok: true, message: `${def.name} is waiting at the door.`, queueItem };
    }
    case 'choice_pack': {
      // 10 Tokens is 1/5 of a Legendary: never sell cheap RP peanuts here. Give a real pick plus fancy twigs.
      const cost = BALANCE.TOKENS.choicePackCost;
      if (save.goldenTokens < cost) return { ok: false, error: `You need ${cost} Golden Feather Tokens.` };
      // Uncommon/Rare tier = the low-weight fancy enrichment items (draw-only pools), never cheap basics or twigs.
      // v1.51: also exclude the green-rank Store basics (cubby, ramp, hoppers, basket nest, igloo, wall shelf).
      const choices = ENRICHMENT_POOL.filter((e) => e.weight <= 5 && !(BASIC_FURNITURE_IDS as readonly string[]).includes(e.id));
      const itemId = pickWeighted(choices.length > 0 ? choices : ENRICHMENT_POOL, rng);
      const def = CATALOG[itemId];
      const duplicate = enrichmentOwned(save, itemId);
      save.goldenTokens -= cost;
      addToToyBin(save, itemId, 1, true);
      addToToyBin(save, 'twig_bundle', BALANCE.TOKENS.choicePackTwigs, true);
      const queueItem = pushDraw(
        save,
        {
          pool: 'enrichment',
          itemId,
          duplicate,
          title: `${def?.emoji ?? '🎁'} Choice Pack: ${def?.name ?? itemId}`,
          subtitle: `Uncommon/Rare Enrichment pick + ${BALANCE.TOKENS.choicePackTwigs} fancy Twig Bundles added to your Toy Bin.`,
          icon: def?.emoji ?? '🎁',
          tokensAwarded: 0,
          duplicateChoiceOpen: false,
          source: 'Token shelf · Choice Pack',
        },
        nowMs,
      );
      return { ok: true, message: `Choice Pack: ${def?.name ?? itemId} + ${BALANCE.TOKENS.choicePackTwigs} fancy Twig Bundles!`, queueItem };
    }
    case 'twig_pack': {
      const cost = BALANCE.TOKENS.twigPackCost;
      if (save.goldenTokens < cost) return { ok: false, error: `You need ${cost} Golden Feather Tokens.` };
      save.goldenTokens -= cost;
      addToToyBin(save, 'twig_bundle', BALANCE.TOKENS.twigPackAmount, true);
      void rng;
      return { ok: true, message: `Rare twig pack: +${BALANCE.TOKENS.twigPackAmount} Twig Bundles in your Toy Bin.` };
    }
    default:
      return { ok: false, error: 'Unknown trade-in.' };
  }
}

// ---- Achievements ------------------------------------------------------------------

export type AchievementKind = 'badge' | 'trophy';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  target: number;
  emoji: string;
  legendaryReward: boolean;
  /** v1.11: every award gives XP when unlocked. */
  xp: number;
  /** v1.11: badges sit in the awards list; trophies can be hung on a room wall in Decorate. */
  kind: AchievementKind;
}

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  { id: 'first_rescue', name: 'First Helping Hand', desc: 'Finish your first treatment mini-game.', target: 1, emoji: '🩹', legendaryReward: false, xp: 20, kind: 'badge' },
  { id: 'first_release', name: 'Fly Free', desc: 'Release your first healthy wild pigeon.', target: 1, emoji: '🕊️', legendaryReward: false, xp: 20, kind: 'badge' },
  { id: 'releases_5', name: 'Five Fond Farewells', desc: 'Release 5 healthy wild pigeons.', target: 5, emoji: '🎈', legendaryReward: false, xp: 30, kind: 'badge' },
  { id: 'releases_10', name: 'Sky Full of Friends', desc: 'Release 10 healthy wild pigeons.', target: 10, emoji: '🌈', legendaryReward: false, xp: 50, kind: 'trophy' },
  { id: 'rescues_10', name: 'Neighborhood Hero', desc: 'Complete 10 rescue treatments.', target: 10, emoji: '🏅', legendaryReward: true, xp: 60, kind: 'trophy' },
  { id: 'outbreak_clear', name: 'Clean Flock Recovery', desc: 'Clear a contagious outbreak with the 3-step checklist.', target: 1, emoji: '🧼', legendaryReward: true, xp: 40, kind: 'trophy' },
  { id: 'first_bond', name: 'Two Hearts', desc: 'Help two pigeons become Bonded Mates.', target: 1, emoji: '💞', legendaryReward: false, xp: 25, kind: 'badge' },
  { id: 'first_hatch', name: 'Tiny Puffball', desc: 'Let an egg hatch into a squab.', target: 1, emoji: '🐣', legendaryReward: false, xp: 25, kind: 'badge' },
  { id: 'decorator', name: 'Cozy Nest-Maker', desc: 'Place 5 pieces of furniture across your rooms.', target: 5, emoji: '🛋️', legendaryReward: false, xp: 20, kind: 'badge' },
  { id: 'alumni_wave', name: 'Hello Again', desc: 'Wave hello to a released Alumni visitor in the city.', target: 1, emoji: '👋', legendaryReward: false, xp: 15, kind: 'badge' },
  { id: 'first_pet', name: 'Gentle Hands', desc: 'Pet a pigeon for the first time.', target: 1, emoji: '🤚', legendaryReward: false, xp: 10, kind: 'badge' },
  { id: 'coo_pet', name: 'Star Struck', desc: 'Pet the Coo of the Day star.', target: 1, emoji: '⭐', legendaryReward: false, xp: 15, kind: 'badge' },
  { id: 'golden_feather', name: 'Feather Finder', desc: 'Catch 3 golden feathers on different days.', target: 3, emoji: '🪶', legendaryReward: false, xp: 20, kind: 'badge' },
  { id: 'mess_10', name: 'Spotless Sanctuary', desc: 'Clean 10 messy spots.', target: 10, emoji: '🧽', legendaryReward: false, xp: 20, kind: 'badge' },
  { id: 'tidy_trio', name: 'Tidy Tornado', desc: 'Earn a Tidy Streak bonus.', target: 1, emoji: '🧹', legendaryReward: false, xp: 15, kind: 'badge' },
  { id: 'level_5', name: 'Rising Star', desc: 'Reach Level 5.', target: 5, emoji: '🌟', legendaryReward: false, xp: 30, kind: 'trophy' },
  { id: 'pins_6', name: 'Pin Collector', desc: 'Collect 6 Flock Album pins.', target: 6, emoji: '📔', legendaryReward: false, xp: 25, kind: 'trophy' },
];

export function achievementValue(save: SaveState, id: string): number {
  switch (id) {
    case 'first_rescue':
    case 'rescues_10':
      return save.totalRescues;
    case 'first_release':
    case 'releases_5':
    case 'releases_10':
      return save.totalReleases;
    case 'outbreak_clear':
      return save.outbreaksCleared;
    case 'first_bond': {
      const bonded = save.birds.filter((b) => b.isBondedMate && b.bondTargetId).length;
      return Math.floor(bonded / 2);
    }
    case 'first_hatch':
      return save.hatchedCount;
    case 'decorator':
      return Object.values(save.rooms).reduce((sum, r) => sum + (r.id === 'aviary_1' ? 0 : r.furniture.length), 0);
    case 'level_5':
      return save.level;
    case 'pins_6':
      return save.flockAlbum?.length ?? 0;
    case 'alumni_wave':
    case 'first_pet':
    case 'coo_pet':
    case 'golden_feather':
    case 'mess_10':
    case 'tidy_trio':
      return save.achievements[id]?.progress ?? 0;
    default:
      return 0;
  }
}

export interface AchievementUpdate {
  completed: AchievementDef[];
  legendaryRewards: number;
}

/** Recompute progress and return newly-completed achievements. Caller may roll Legendary rewards. */
export function updateAchievements(save: SaveState, nowMs: number = Date.now()): AchievementUpdate {
  const completed: AchievementDef[] = [];
  let legendaryRewards = 0;
  for (const def of ACHIEVEMENT_DEFS) {
    const prev = save.achievements[def.id] ?? { progress: 0, claimed: false };
    const value = Math.min(def.target, achievementValue(save, def.id));
    prev.progress = Math.max(prev.progress, value);
    if (prev.progress >= def.target && !prev.claimed) {
      prev.claimed = true;
      prev.unlockedAtMs = nowMs;
      completed.push(def);
      if (def.legendaryReward) legendaryRewards += 1;
    }
    save.achievements[def.id] = prev;
  }
  return { completed, legendaryRewards };
}

export function bumpAchievementProgress(save: SaveState, id: string, amount = 1): void {
  const prev = save.achievements[id] ?? { progress: 0, claimed: false };
  prev.progress += amount;
  save.achievements[id] = prev;
}

export function recordAlumniWave(save: SaveState): void {
  bumpAchievementProgress(save, 'alumni_wave', 1);
  const prev = save.achievements.alumni_wave;
  if (prev.progress >= 1 && !prev.claimed) {
    prev.claimed = true;
    prev.unlockedAtMs = Date.now();
  }
}

export function drawOdds(pool: 'enrichment' | 'legendary'): Array<{ id: string; name: string; pct: string; weight: number }> {
  return poolOdds(pool === 'enrichment' ? ENRICHMENT_POOL : LEGENDARY_POOL);
}

export function ownedLegendaryCount(save: SaveState): number {
  return LEGENDARY_ALL_IDS.filter((id) => save.ownedLegendaries.includes(id)).length;
}

/** v1.6: how many free spins (Epic + Legendary) the player can use right now. */
export function freeSpinCount(save: Pick<SaveState, 'epicSpins' | 'legendarySpins'>): number {
  return Math.max(0, Math.floor(Number(save.epicSpins) || 0)) + Math.max(0, Math.floor(Number(save.legendarySpins) || 0));
}

/** v1.6: short badge label for available free spins (e.g. "Free" or "Free ×2"), or '' when none. */
export function freeSpinBadgeLabel(save: Pick<SaveState, 'epicSpins' | 'legendarySpins'>): string {
  const n = freeSpinCount(save);
  if (n <= 0) return '';
  return n === 1 ? 'Free' : `Free ×${n}`;
}

/** v1.6: one-line HUD hint that points to the free spins in Store → Gacha, or '' when none are left. */
export function freeSpinHint(save: Pick<SaveState, 'epicSpins' | 'legendarySpins'>): string {
  const n = freeSpinCount(save);
  if (n <= 0) return '';
  return n === 1
    ? '🎰 You have a free spin! Open Store → Gacha to use it.'
    : `🎰 You have ${n} free spins! Open Store → Gacha to use them.`;
}
