import { BALANCE, xpForNextLevel } from '../data/balance';
import { AILMENTS } from '../data/ailments';
import { addToToyBin, clamp } from '../state/factories';
import type { AilmentId, SaveState } from '../state/types';

export interface XpAwardResult {
  xpAwarded: number;
  levelsGained: number;
  newLevel: number;
  rpAwarded: number;
  unlocks: string[];
}

/** Award XP and process any level-ups. Level-ups grant +100 RP and cosmetic/guide unlocks. */
export function awardXp(save: SaveState, amount: number): XpAwardResult {
  const result: XpAwardResult = { xpAwarded: amount, levelsGained: 0, newLevel: save.level, rpAwarded: 0, unlocks: [] };
  if (amount <= 0) return result;
  save.xp += amount;
  let guard = 0;
  while (save.xp >= xpForNextLevel(save.level) && guard < 100) {
    guard++;
    save.xp -= xpForNextLevel(save.level);
    save.level += 1;
    result.levelsGained += 1;
    save.rescuePoints += BALANCE.RP.levelUp;
    result.rpAwarded += BALANCE.RP.levelUp;
    result.unlocks.push(`Level ${save.level}! +${BALANCE.RP.levelUp} RP`);
    for (const unlock of BALANCE.LEVEL_UNLOCKS) {
      if (unlock.level === save.level) {
        // Ensure each unlock is granted once.
        const key = `unlock_level_${unlock.level}`;
        if (!save.achievements[key]?.claimed) {
          save.achievements[key] = { progress: 1, claimed: true, unlockedAtMs: Date.now() };
          addToToyBin(save, unlock.poster, 1, true);
          result.unlocks.push(`Paint swatches: ${unlock.swatches.join(', ')}`);
          result.unlocks.push(`Poster added to Toy Bin: ${unlock.poster.replace('poster_', '').replace(/_/g, ' ')}`);
          result.unlocks.push(`Field Guide page unlocked: ${unlock.guidePage}`);
        }
      }
    }
  }
  result.newLevel = save.level;
  return result;
}

export function awardRescuePoints(save: SaveState, amount: number): number {
  const safe = Math.max(0, Math.round(amount));
  save.rescuePoints += safe;
  return safe;
}

export function aiAilmentRp(ailment: AilmentId): number {
  return AILMENTS[ailment]?.rp ?? BALANCE.RP.stringfoot;
}

export function levelProgress(save: SaveState): { current: number; next: number; pct: number } {
  const next = xpForNextLevel(save.level);
  return { current: save.xp, next, pct: clamp(save.xp / next, 0, 1) };
}

export function levelUnlockedPalettes(level: number): string[] {
  return BALANCE.LEVEL_UNLOCKS.filter((u) => u.level <= level).flatMap((u) => u.swatches);
}

export function levelUnlockedGuideIds(level: number): string[] {
  return BALANCE.LEVEL_UNLOCKS.filter((u) => u.level <= level).map((u) => u.guidePage);
}
