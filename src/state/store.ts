import { BALANCE, healDurationMs } from '../data/balance';
import { FIRST_PLAY_GUIDE_DONE, clampGuideStep, recoveryDurationMs } from '../data/firstPlayGuide';
import { AILMENTS, ailmentRp, intakeSeverityFor, rollOutcomeFor } from '../data/ailments';
import { isWeatherPreset } from '../engine/weatherSystem';
import {
  ACTIVITY_IDS,
  ACTIVITY_IDS as ALL_ACTIVITIES,
  ATTITUDE_IDS,
  COMMON_MORPHS,
  FANCY_MORPHS,
  ID_BAND_COLORS,
  WILD_ACCENT_MORPHS,
  RARE_WILD_MORPHS,
  BANDED_DOMESTIC_MORPHS,
  pickRandom,
} from '../data/breeds';
import {
  BENCH_TOOLS,
  BUSYWORK_UPGRADES,
  CATALOG,
  BASIC_FURNITURE_IDS,
  PALETTES,
  SEASON_LABELS,
  getCatalogItem,
  isMysteryCrate,
  crateMorph,
  seasonalDecorSeason,
} from '../data/catalog';
import { CITY_AMBIENT_SPOTS, CITY_BOUNDS, CITY_HIGH_LEDGE_SPOTS, FIRST_TRIP_STRINGFOOT_POS, RETRY_LEDGES } from '../data/cityLayout';
import { FOODS, PLAYABLE_FOOD_IDS, baitProfileForFood, foodStack } from '../data/foods';
import { CITY_ZONE_IDS, cityZoneDef, isCityZoneId } from '../data/cityZones';
import { adopterMeetsNeeds, adoptionApplicantsFor, adoptionNeeds } from '../data/adoption';
import { MEDS, MED_BOTTLE_CHARGES, emptyMedCharges, isMedId, isWaterCourseAilment, localDayKey, medForAilment, requiredMedFor, waterCourseStages, wrongMedClue, type MedId } from '../data/meds';
import {
  DROPPINGS,
  dropMatchHint,
  droppingTypeForBird,
  isAbnormalDropping,
  isDroppingTypeId,
  linkedAilmentForDropping,
  roomDroppingContext,
  suspectedAilmentsForDropping,
  trayCompareOptions,
} from '../data/droppings';
import {
  EVENT_RELEASE_NO_SCATTER,
  eventReleaseMissPos,
  eventReleaseShouldScatter,
  rollEventReleaseBand,
  rollEventReleaseMorph,
  rollEventReleaseSpawn,
  rollEventReleaseWeight,
} from '../systems/cityTrip';
import { FIELD_GUIDE } from '../data/fieldGuide';
import { applyPet, applyScritch, applyTug, treatMath } from '../systems/interactions';
import { deterministicSex } from '../systems/sex';
import { isSanctuaryResident } from '../systems/genetics';
import {
  cellCenter,
  canMoveFurniture,
  canPlaceFurniture,
  canRemoveFurniture,
  canToggleWindow,
  isWindowTileBlocked,
  keyOf,
  nearestMessTile,
  nearestOpenTile,
  worldToTile,
  bowlWorldCenter,
} from './grid';
import { applyWallClock, clampDt, dayKey, formatClock, formatDuration, isHealingReadyAt, seasonFor } from './clock';
import { STARTER_KIT_ORDER } from '../systems/guidePlanner';
import {
  addFood,
  addToToyBin,
  clamp,
  createAviaryState,
  createBird,
  createInitialState,
  makePlacedItem,
  nextUid,
  removeFromToyBin,
  roomBirdCount,
  roomCapacity,
  roomExpansionTier,
  roomFullHint,
  roomFullMessage,
  toyBinQty,
} from './factories';
import {
  exportSaveCode,
  hasNewerLocalSave,
  importSaveCode,
  loadBackupSave,
  loadSave,
  saveToLocal,
  type SaveStorage,
} from './save';
import type {
  AilmentId,
  AlbumMilestone,
  AlbumPin,
  BaitProfile,
  BirdRoomId,
  CityPile,
  CitySession,
  CityZoneId,
  DrawQueueItem,
  DroppingSample,
  DroppingTypeId,
  ItemTier,
  FoodId,
  Mess,
  LooseProp,
  LoosePropKind,
  MorphId,
  EventPaintColor,
  Nest,
  Pigeon,
  RoomEventChip,
  RoomState,
  RoomZoneId,
  SaveState,
  Settings,
  WallSide,
  WallTrophy,
} from './types';
import {
  allContagiousBirdsForRoom,
  getContagionChecklist,
  isContagiousActive,
  isQuarantined,
  nextBowlSanitizeStep,
  nextQuarantineRoomId,
  outbreakCauseFor,
  performCankerCheckIn as runCankerCheckIn,
  tickContagion,
  type ContagionEvent,
} from '../systems/contagion';
import {
  awardRescuePoints,
  awardXp,
  type XpAwardResult,
} from '../systems/economy';
import {
  ACHIEVEMENT_DEFS,
  bumpAchievementProgress,
  isHighCareRelease,
  resolveCrateDuplicate as resolveCrateDupDraw,
  enrichmentOwned,
  resolveEnrichmentDuplicate as resolveDuplicateDraw,
  rollEnrichment,
  rollEpic,
  rollLegendary,
  rollReleaseDraws,
  rollStreakDrawIfDue,
  tradeTokens as runTokenTrade,
  updateAchievements,
  type ReleaseDrawResult,
  type TokenTradeKind,
  type TokenTradeResult,
} from '../systems/draws';
import { BATH_TIME_POOL_ID, bathTimeBirds } from '../systems/bathTime';
import {
  adoptionBlockedMessage,
  adoptionEligibility,
  canMoveBirdToRoom,
  depositTwigAtNest,
  detachLeavingParentsFromNests,
  ensureCourtingNestForPair,
  finalCheckDurationHint,
  getBondedMate,
  isDomesticLineage,
  isParentRaisingYoung,
  moveBirdToRoom as geneticsMoveBird,
  needsFinalCheck,
  releaseBlockedMessage,
  releaseEligibility,
  swapEggForFegg as geneticsSwapEgg,
  tickBonding,
  tickNests,
  type GeneticsEvent,
  type MoveCheck,
  type ReleaseEligibility,
  type ReleaseGateReason,
} from '../systems/genetics';

/** v1.12: ailment -> stylized dropping cue map (built once from AILMENTS). */
const AILMENT_DROPPING_CUES: Partial<Record<AilmentId, DroppingTypeId>> = Object.fromEntries(
  Object.values(AILMENTS).map((a) => [a.id, a.droppingCue]),
) as Partial<Record<AilmentId, DroppingTypeId>>;

/** v1.38: new city rescue cases unlock their own Field Guide card on the first rescue. */
const V138_GUIDE_UNLOCKS: Partial<Record<AilmentId, { id: string; title: string }>> = {
  partial_blind: { id: 'partial_blind', title: 'Partially Blind Pigeons: Cloudy Eye' },
  blind: { id: 'blind', title: 'Blind Pigeons: A Safe Forever Home' },
  crop_blockage: { id: 'crop_blockage', title: 'Crop Blockage: Too Much Bread' },
  hawk_attack: { id: 'hawk_attack', title: 'Hawk Attack: Shock and Scratches' },
  bullied_scalp: { id: 'bullied_scalp', title: 'Bullied & Pecked: Scalp Wounds' },
};

export type ToastTone = 'info' | 'good' | 'warn' | 'bad';

export type StoreEvent =
  | { type: 'toast'; text: string; tone: ToastTone; icon?: string }
  | { type: 'fx'; name: string; payload?: Record<string, unknown> }
  | { type: 'levelUp'; level: number; unlocks: string[] }
  | { type: 'drawQueued'; count: number }
  | { type: 'breadTip' }
  | { type: 'capture'; result: string; birdId?: string }
  | { type: 'state'; reason: string };

export interface StoreOptions {
  state?: SaveState;
  storage?: SaveStorage;
  rng?: () => number;
  now?: () => number;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export interface FinishCaptureResult extends ActionResult {
  result?: 'all_clear' | 'captured' | 'carrier_full' | 'room_full' | 'miss' | 'miss_healthy';
  carrierCount?: number;
  carrierCap?: number;
  ledgeName?: string;
  xp?: number;
}

export interface BenchPlacementOptions {
  quarantine: boolean;
  sipShave: boolean;
  wrapStyleId?: string | null;
  /** v1.2: the medicine picked on the Care Bench shelf. Illness cases must match the correct medicine. */
  medId?: MedId | null;
  /** v1.2: open_wound needs the Care Ointment swipe done before wrapping. */
  ointmentApplied?: boolean;
}

export interface StartRecoveryResult extends ActionResult {
  nextCheckAtMs?: number;
  xp?: number;
  rp?: number;
  drawAwarded?: boolean;
  quarantineSlot?: string;
}

/** v1.43: what one Speed Up can end at once. */
export type SpeedUpTarget = { kind: 'birdRecovery' | 'birdDna'; birdId: string };

/** v1.48: room-wide mood that adjusts every bird's Happiness (messes + crowding). */
export interface RoomMood {
  count: number;
  cap: number;
  crowded: boolean;
  crowdOffset: number;
  messPenalty: number;
  /** Floor messes in the room. The bird card names this count next to the penalty. */
  messCount: number;
  raisingYoung: boolean;
}

export class Store {
  state: SaveState;
  storage?: SaveStorage;
  rng: () => number;
  now: () => number;
  isActive = true;
  /** v1.28: message from the last local load attempt (for example "restored your backup save"). */
  loadWarning: string | null = null;
  /** v1.28: true when this tab started from the backup after the primary save failed to load. */
  restoredFromBackup = false;
  /** v1.28: true when the browser holds a save from a newer game version; this tab must not overwrite it. */
  newerSaveObserved = false;

  private changeListeners = new Set<(reason: string) => void>();
  private eventListeners = new Set<(event: StoreEvent) => void>();
  // v1.23 cloud save: notified after each successful local save.
  private saveListeners = new Set<() => void>();
  private autosaveAccum = 0;
  private proximityAccum = 0;
  // v1.10: quick mess-cleaning streak (in memory only; a short session bonus, not a saved promise).
  private tidyCount = 0;
  private tidyLastAtMs = 0;
  private messTimers: Partial<Record<RoomZoneId, number>> = {};
  private lastTickEmit = 0;

  constructor(opts: StoreOptions = {}) {
    this.rng = opts.rng ?? Math.random;
    this.now = opts.now ?? (() => Date.now());
    this.storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (opts.state) {
      this.state = opts.state;
    } else {
      const loaded = loadSave(this.now(), this.storage);
      this.state = loaded.state;
      this.loadWarning = loaded.error ?? null;
      this.restoredFromBackup = loaded.restoredFromBackup === true;
      this.newerSaveObserved = loaded.newerSaveObserved === true;
      if (!loaded.fresh) {
        // A new app-open session counts toward the fegg "at least 1 new session" rule.
        this.state.sessionCounter += 1;
        this.state.activeSessionSec = 0;
      }
    }
    applyWallClock(this.state, this.now());
    if (this.state.pendingVetReturns.length > 0) this.processVetReturns();
    // v1.49: move an old or interrupted tutorial save forward when its next step is already done.
    if (this.repairGuideProgress()) this.saveNow();
  }

  // ---- Events -----------------------------------------------------------------------

  onChange(cb: (reason: string) => void): () => void {
    this.changeListeners.add(cb);
    return () => this.changeListeners.delete(cb);
  }

  onEvent(cb: (event: StoreEvent) => void): () => void {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }

  /** v1.23 cloud save: called after each successful local save so the account copy can follow. */
  onSaved(cb: () => void): () => void {
    this.saveListeners.add(cb);
    return () => this.saveListeners.delete(cb);
  }

  emitChange(reason: string): void {
    for (const cb of this.changeListeners) cb(reason);
    for (const cb of this.eventListeners) cb({ type: 'state', reason });
  }

  emitEvent(event: StoreEvent): void {
    for (const cb of this.eventListeners) cb(event);
  }

  toast(text: string, tone: ToastTone = 'info', icon?: string): void {
    this.emitEvent({ type: 'toast', text, tone, icon });
  }

  fx(name: string, payload?: Record<string, unknown>): void {
    this.emitEvent({ type: 'fx', name, payload });
  }

  // ---- v1.9 fun & care loops: Coo of the Day, combo chain, Flock Album ------------------

  /** Stable 32-bit hash of a string (used for the daily star pick). */
  private static hash32(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** Today's Coo of the Day star: one resident bird picked at random each local day. */
  ensureCooOfDay(nowMs: number = this.now()): Pigeon | null {
    const today = dayKey(nowMs);
    const birds = this.state.birds.filter((b) => (b.roomId === 'room_1' || b.roomId === 'room_2' || b.roomId === 'aviary_1') && b.lifeStage !== 'egg' && !b.pendingTriage);
    if (birds.length === 0) {
      this.state.cooDay = today;
      this.state.cooBirdId = null;
      return null;
    }
    const current = this.state.cooBirdId ? birds.find((b) => b.id === this.state.cooBirdId) : null;
    if (this.state.cooDay === today && current) return current;
    // Pick from all resident birds sorted by id so the choice is stable across reloads.
    let best = birds[0];
    let bestScore = -1;
    for (const b of [...birds].sort((a, z) => a.id.localeCompare(z.id))) {
      const score = Store.hash32(`${today}:${b.id}`);
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    this.state.cooDay = today;
    this.state.cooBirdId = best.id;
    this.toast(`⭐ Coo of the Day: ${best.name}! Pet your star today for double Happiness and +${BALANCE.COO.bonusRp} RP.`, 'info', '⭐');
    return best;
  }

  /** Coo of the Day bird id for today (read-only; null when no star is set for today). */
  getCooBirdId(): string | null {
    return this.state.cooDay === dayKey(this.now()) ? this.state.cooBirdId : null;
  }

  // ---- v1.10: hidden golden feather + tidy streak ---------------------------------------

  /** Pick today's hidden golden feather spot (one unlocked room, one floor tile) so it stays put for the whole local day. */
  ensureGoldenFeather(nowMs: number = this.now()): void {
    const today = dayKey(nowMs);
    const valid = this.state.goldenFeatherDay === today
      && this.state.goldenFeatherRoomId != null
      && this.state.goldenFeatherTile != null
      && Boolean(this.state.rooms[this.state.goldenFeatherRoomId]);
    if (valid) return;
    const unlocked: RoomZoneId[] = ['room_1'];
    if (this.state.room2Unlocked) unlocked.push('room_2');
    if (this.state.aviaryUnlocked) unlocked.push('aviary_1');
    const withBirds = unlocked.filter((rid) => this.state.birds.some((b) => b.roomId === rid && b.lifeStage !== 'egg'));
    const pool = withBirds.length > 0 ? withBirds : unlocked;
    const F = BALANCE.FEATHER_HUNT;
    const h = Store.hash32(`${today}:golden-feather`);
    const roomId = pool[h % pool.length];
    const span = F.maxTile - F.minTile + 1;
    const tx = F.minTile + ((h >>> 4) % span);
    const ty = F.minTile + ((h >>> 10) % span);
    this.state.goldenFeatherDay = today;
    this.state.goldenFeatherRoomId = roomId;
    this.state.goldenFeatherTile = [tx, ty];
  }

  /** Today's uncaught golden feather spot in world coordinates, or null when it is caught already. */
  goldenFeatherSpot(nowMs: number = this.now()): { roomId: RoomZoneId; tileX: number; tileY: number; x: number; z: number } | null {
    const today = dayKey(nowMs);
    if (this.state.goldenFeatherDay !== today || this.state.goldenFeatherTakenDay === today) return null;
    if (!this.state.goldenFeatherRoomId || !this.state.goldenFeatherTile) return null;
    const [tx, ty] = this.state.goldenFeatherTile;
    return { roomId: this.state.goldenFeatherRoomId, tileX: tx, tileY: ty, x: cellCenter(tx), z: cellCenter(ty) };
  }

  /** Catch the hidden golden feather in the active room: small RP + XP reward, once per local day. */
  claimGoldenFeather(): ActionResult & { rp?: number } {
    const nowMs = this.now();
    const today = dayKey(nowMs);
    if (this.state.city) return { ok: false, error: 'Head home to look for the golden feather.' };
    const spot = this.goldenFeatherSpot(nowMs);
    if (!spot) {
      return { ok: false, error: this.state.goldenFeatherTakenDay === today ? 'Today’s golden feather is already safe in your collection.' : 'No golden feather is hiding right now.' };
    }
    if (spot.roomId !== this.state.activeRoomId) return { ok: false, error: 'The golden feather is hiding in another room today.' };
    const rp = BALANCE.FEATHER_HUNT.rp;
    this.state.rescuePoints += rp;
    this.state.goldenFeatherTakenDay = today;
    this.grantXp(BALANCE.FEATHER_HUNT.xp);
    bumpAchievementProgress(this.state, 'golden_feather', 1);
    this.fx('sparkle', { x: spot.x + 4.0, y: spot.z + 4.0 });
    this.toast(`✨ Golden feather caught! +${rp} RP. Come back tomorrow for a new hiding spot.`, 'good', '🪶');
    this.emitChange('feather');
    return { ok: true, rp, message: `Golden feather caught! +${rp} RP.` };
  }

  /** Combo chain state right now; it resets after a short pause. */
  comboInfo(nowMs: number = this.now()): { count: number; label: string; icon: string; tier: number } | null {
    const C = BALANCE.COMBO;
    if (!this.state.comboCount || nowMs - this.state.comboLastAtMs > C.windowMs) return null;
    let tier = 0;
    for (let i = 0; i < C.tiers.length; i++) if (this.state.comboCount >= C.tiers[i].count) tier = i + 1;
    if (tier === 0) return null;
    const t = C.tiers[tier - 1];
    return { count: this.state.comboCount, label: t.label, icon: t.icon, tier };
  }

  /** Add one step to the pet/treat combo chain; grants a small RP bonus the moment a tier is reached. */
  private bumpCombo(nowMs: number): { count: number; label: string; icon: string; rp: number } | null {
    const C = BALANCE.COMBO;
    const fresh = nowMs - this.state.comboLastAtMs > C.windowMs;
    this.state.comboCount = fresh ? 1 : this.state.comboCount + 1;
    this.state.comboLastAtMs = nowMs;
    const tier = C.tiers.find((t) => t.count === this.state.comboCount);
    if (!tier) return null;
    this.state.rescuePoints += tier.rp;
    return { count: this.state.comboCount, label: tier.label, icon: tier.icon, rp: tier.rp };
  }

  /** Find or create a Flock Album pin for a bird and add a milestone sticker to it. */
  private albumMilestone(bird: Pigeon, milestone: AlbumMilestone, nowMs: number = this.now()): AlbumPin {
    let pin = this.state.flockAlbum.find((p) => p.id === bird.id);
    if (!pin) {
      pin = { id: bird.id, name: bird.name, morph: bird.morph, attitude: bird.attitude, firstCaredAtMs: nowMs, milestones: [] };
      this.state.flockAlbum.push(pin);
    }
    pin.name = bird.name;
    pin.morph = bird.morph;
    pin.attitude = bird.attitude;
    if (!pin.milestones.includes(milestone)) pin.milestones.push(milestone);
    this.grantAlbumRewards();
    return pin;
  }

  /** Grant any Flock Album pin-count rewards that are now due. */
  private grantAlbumRewards(): void {
    const rewards = BALANCE.ALBUM.rewards;
    while (this.state.albumRewardsClaimed < rewards.length && this.state.flockAlbum.length >= rewards[this.state.albumRewardsClaimed].pins) {
      const r = rewards[this.state.albumRewardsClaimed];
      this.state.rescuePoints += r.rp;
      if ('epicSpins' in r) this.state.epicSpins = (this.state.epicSpins ?? 0) + r.epicSpins;
      if ('goldenTokens' in r) this.state.goldenTokens += r.goldenTokens;
      this.state.albumRewardsClaimed += 1;
      this.toast(`Flock Album reward: ${r.label}! ${this.state.flockAlbum.length} enamel pins collected.`, 'good', '📔');
    }
  }

  /** Milestone stickers shown in the Flock Album. */
  static readonly ALBUM_STICKERS: Record<AlbumMilestone, { icon: string; label: string }> = {
    petted: { icon: '🤚', label: 'First pet' },
    scritch: { icon: '💞', label: 'Head-scritch' },
    treat: { icon: '🌾', label: 'Hand-treat' },
    coo: { icon: '⭐', label: 'Coo of the Day' },
    healed: { icon: '✨', label: 'Recovered' },
    adopted: { icon: '🏡', label: 'Adopted' },
    released: { icon: '🕊️', label: 'Released' },
  };

  // ---- Persistence / lifecycle ------------------------------------------------------

  private saveWarned = false;

  private warnSaveBlocked(message: string): void {
    if (this.saveWarned) return;
    this.saveWarned = true;
    this.toast(message, 'warn', '💾');
  }

  saveNow(): boolean {
    // v1.28: never overwrite a save from a newer game version; ask the player to update first.
    if (this.newerSaveObserved) {
      this.warnSaveBlocked('This browser holds a save from a newer version of the game. This tab stopped saving to protect it. Refresh or update the game first.');
      return false;
    }
    // v1.28: two-tab guard. Compare the disk save against the timestamp THIS tab last wrote, before bumping it.
    if (hasNewerLocalSave(this.storage, this.state.savedAtMs)) {
      this.warnSaveBlocked('Another tab saved newer progress. This tab stopped saving to protect the newest save. Reload to continue from it.');
      return false;
    }
    this.state.savedAtMs = this.now();
    const ok = saveToLocal(this.state, this.storage);
    if (!ok && this.storage) {
      this.warnSaveBlocked('Your save could not be written (storage is full or blocked). Open Settings and copy your save code to keep it safe.');
    }
    if (ok) {
      this.saveWarned = false;
      for (const cb of this.saveListeners) cb();
    }
    return ok;
  }

  /** v1.28: pure export — reading the save code must not change the save timestamp. */
  exportCode(): string {
    return exportSaveCode(this.state);
  }

  importFromCode(code: string): ActionResult {
    const res = importSaveCode(code, this.now());
    if (!res.ok || !res.state) return { ok: false, error: res.error ?? 'Import failed.' };
    try {
      if (this.storage) {
        const prev = this.storage.getItem(BALANCE.SAVE_KEY);
        if (prev) this.storage.setItem(BALANCE.SAVE_BACKUP_KEY, prev);
      }
    } catch {
      // best-effort backup
    }
    this.state = res.state;
    this.loadWarning = null;
    this.restoredFromBackup = false;
    this.applySessionFromImport();
    applyWallClock(this.state, this.now());
    this.saveNow();
    this.emitChange('import');
    return { ok: true, message: 'Save code imported! Welcome back.' };
  }

  private applySessionFromImport(): void {
    this.state.savedAtMs = this.now();
  }

  /**
   * v1.23 cloud save: replace the live game with the account copy. Keeps the cloud savedAtMs so the
   * next sync does not bounce the same save back and forth. The replaced local save is kept as backup.
   */
  adoptCloudSave(state: SaveState, savedAtMs: number): boolean {
    // v1.28: never let a cloud restore overwrite a protected save from a newer game version.
    if (this.newerSaveObserved) return false;
    try {
      if (this.storage) {
        const prev = this.storage.getItem(BALANCE.SAVE_KEY);
        if (prev) this.storage.setItem(BALANCE.SAVE_BACKUP_KEY, prev);
      }
    } catch {
      // best-effort backup
    }
    this.state = state;
    this.state.savedAtMs = savedAtMs;
    this.loadWarning = null;
    this.restoredFromBackup = false;
    this.messTimers = {};
    this.proximityAccum = 0;
    this.saveWarned = false;
    applyWallClock(this.state, this.now());
    // Write directly: the two-tab guard must not block a cloud restore over a fresh local save.
    try {
      this.storage?.setItem(BALANCE.SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage may be full: the game still runs with the restored save in memory.
    }
    this.emitChange('cloud');
    return true;
  }

  /** v1.28: true when Settings can offer to restore the rolling backup save. */
  hasBackupSave(): boolean {
    try {
      return Boolean(this.storage?.getItem(BALANCE.SAVE_BACKUP_KEY));
    } catch {
      return false;
    }
  }

  /** v1.28: replace the live game with the rolling backup save (explicit recovery from Settings). */
  restoreBackupSave(): ActionResult {
    if (this.newerSaveObserved) {
      return { ok: false, error: 'This browser holds a save from a newer version of the game. Update the game before restoring a backup.' };
    }
    const res = loadBackupSave(this.now(), this.storage);
    if (res.fresh || res.error || !res.state) return { ok: false, error: res.error ?? 'No backup save is available yet.' };
    this.state = res.state;
    this.loadWarning = null;
    this.restoredFromBackup = false;
    this.messTimers = {};
    this.proximityAccum = 0;
    this.saveWarned = false;
    applyWallClock(this.state, this.now());
    this.state.savedAtMs = this.now();
    try {
      this.storage?.setItem(BALANCE.SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage may be full: the restored save still runs from memory.
    }
    for (const cb of this.saveListeners) cb();
    this.emitChange('restore');
    return { ok: true, message: 'Backup save restored!' };
  }

  resetAll(): void {
    try {
      if (this.storage) {
        const prev = this.storage.getItem(BALANCE.SAVE_KEY);
        if (prev) this.storage.setItem(BALANCE.SAVE_BACKUP_KEY, prev);
      }
    } catch {
      // ignore
    }
    const oldSettings = { ...this.state.settings };
    const fresh = createInitialState(this.now());
    // Keep the player's audio/accessibility settings across a reset; game data is fresh.
    fresh.settings = oldSettings;
    this.state = fresh;
    this.loadWarning = null;
    this.restoredFromBackup = false;
    this.messTimers = {};
    this.proximityAccum = 0;
    applyWallClock(this.state, this.now());
    this.saveNow();
    this.emitChange('reset');
  }

  setActive(active: boolean): void {
    if (this.isActive === active) return;
    this.isActive = active;
    if (active) {
      const report = applyWallClock(this.state, this.now());
      if (report.healReadyBirdIds.length > 0 || report.feggShortcutsReady.length > 0) {
        this.emitChange('wallclock');
      }
      if (this.state.pendingVetReturns.length > 0) this.processVetReturns();
    } else {
      this.saveNow();
    }
  }

  setSettings(partial: Partial<Settings>): void {
    const wasGod = this.state.settings.godMode === true;
    const s = { ...this.state.settings, ...partial };
    s.musicVol = clamp(Number(s.musicVol) || 0, 0, 1);
    s.sfxVol = clamp(Number(s.sfxVol) || 0, 0, 1);
    s.ambienceVol = clamp(Number.isFinite(Number(s.ambienceVol)) ? Number(s.ambienceVol) : 0.7, 0, 1);
    s.muted = Boolean(s.muted);
    s.reducedMotion = Boolean(s.reducedMotion);
    s.lockDaylight = Boolean(s.lockDaylight);
    s.showFloorDroppings = s.showFloorDroppings !== false;
    s.weatherEnabled = Boolean(s.weatherEnabled);
    s.godMode = Boolean(s.godMode);
    if (!isWeatherPreset(s.weatherPreset)) s.weatherPreset = 'morning';
    this.state.settings = s;
    if (s.godMode && !wasGod) this.applyGodKit();
    else if (!s.godMode && wasGod) this.toast('God mode OFF — normal prices, caps and care rules are back.', 'info', '🧪');
    this.saveNow();
    this.emitChange('settings');
  }

  /** Testing switch: true while God mode is on in Settings. */
  get godMode(): boolean {
    return this.state.settings.godMode === true;
  }

  /** One-time test kit applied when God mode is switched ON: money, spins and every unlock. */
  private applyGodKit(): void {
    const st = this.state;
    const G = BALANCE.GOD_MODE;
    st.rescuePoints = Math.max(st.rescuePoints, G.rp);
    st.goldenTokens = Math.max(st.goldenTokens, G.tokens);
    st.epicSpins = Math.max(st.epicSpins ?? 0, G.spins);
    st.legendarySpins = Math.max(st.legendarySpins ?? 0, G.spins);
    st.freeWindowCutVouchers = Math.max(st.freeWindowCutVouchers ?? 0, G.cutVouchers);
    st.speedUps = Math.max(st.speedUps ?? 0, G.speedUps);
    st.carrierTier = 3;
    st.room2Unlocked = true;
    if (!st.rooms.room_2) st.rooms.room_2 = createInitialState(0).rooms.room_2;
    st.aviaryUnlocked = true;
    if (!st.rooms.aviary_1) st.rooms.aviary_1 = createAviaryState();
    st.unlockedCityZones = Array.from(new Set([...st.unlockedCityZones, ...CITY_ZONE_IDS]));
    if (!st.roomExpansion) st.roomExpansion = { room_1: 0, room_2: 0, aviary_1: 0 };
    for (const rid of ['room_1', 'room_2', 'aviary_1'] as const) st.roomExpansion[rid] = BALANCE.ROOM_EXPANSION.maxTier;
    for (const food of PLAYABLE_FOOD_IDS) st.pantry[food] = Math.max(st.pantry[food] ?? 0, G.foods);
    this.toast(`God mode ON — all rooms, zones and carriers open. +${G.rp.toLocaleString('en-US')} RP, ${G.tokens.toLocaleString('en-US')} Golden Tokens and ${G.spins} spins. Prices and limits are off.`, 'good', '🧪');
  }

  // ---- XP / achievements helpers ----------------------------------------------------

  private grantXp(amount: number): XpAwardResult {
    const res = awardXp(this.state, amount);
    if (res.levelsGained > 0) {
      this.state.levelGiftsDue = (this.state.levelGiftsDue ?? 0) + res.levelsGained;
      this.toast(`Level ${res.newLevel}! +${res.rpAwarded} RP`, 'good', '⭐');
      for (const msg of res.unlocks) {
        if (!msg.startsWith('Level ')) this.toast(msg, 'good', '🎨');
      }
      this.emitEvent({ type: 'levelUp', level: res.newLevel, unlocks: res.unlocks });
    }
    return res;
  }

  /**
   * v1.5: small XP + RP reward for a routine care task (clean, refill, pet, and so on).
   * Daily caps in BALANCE.TASKS stop dump/refill loops from farming the Store economy.
   */
  private grantTaskReward(xp: number, rp: number): { xp: number; rp: number } {
    if (xp <= 0 && rp <= 0) return { xp: 0, rp: 0 };
    const today = dayKey(this.now());
    if (this.state.taskRewardDay !== today) {
      this.state.taskRewardDay = today;
      this.state.taskXpToday = 0;
      this.state.taskRpToday = 0;
    }
    const giveXp = Math.min(xp, Math.max(0, BALANCE.TASKS.dailyXpCap - (this.state.taskXpToday ?? 0)));
    const giveRp = Math.min(rp, Math.max(0, BALANCE.TASKS.dailyRpCap - (this.state.taskRpToday ?? 0)));
    if (giveXp > 0) {
      this.grantXp(giveXp);
      this.state.taskXpToday = (this.state.taskXpToday ?? 0) + giveXp;
    }
    if (giveRp > 0) {
      this.state.rescuePoints += giveRp;
      this.state.taskRpToday = (this.state.taskRpToday ?? 0) + giveRp;
    }
    return { xp: giveXp, rp: giveRp };
  }

  private recalculateAchievements(): void {
    const res = updateAchievements(this.state, this.now());
    for (const def of res.completed) {
      // v1.11: player achievements give XP on unlock. Trophies can be hung on a room wall in Decorate.
      this.grantXp(def.xp);
      const label = def.kind === 'trophy' ? 'Trophy unlocked' : 'Badge earned';
      this.toast(`${def.emoji} ${label}: ${def.name} · +${def.xp} XP · Hang it in Decorate`, 'good', def.emoji);
    }
    for (let i = 0; i < res.legendaryRewards; i++) {
      rollLegendary(this.state, 'Achievement reward', this.rng, this.now());
    }
    if (res.legendaryRewards > 0) {
      this.toast(`Legendary spin earned from an achievement!`, 'good', '🌟');
      this.emitEvent({ type: 'drawQueued', count: res.legendaryRewards });
    }
  }

  // ---- Getters ----------------------------------------------------------------------

  get activeRoom(): RoomState {
    return this.state.rooms[this.state.activeRoomId];
  }

  hasTool(id: string): boolean {
    return this.state.ownedTools.includes(id);
  }

  getCarrierCapacity(): number {
    if (this.godMode) return BALANCE.GOD_MODE.carrierCap; // testing god mode: no carrier cap
    return BALANCE.CARRIER_CAPACITY[this.state.carrierTier];
  }

  getRoomMood(roomId: RoomZoneId = this.state.activeRoomId): RoomMood {
    const room = this.state.rooms[roomId];
    const count = roomBirdCount(this.state, roomId);
    const cap = roomCapacity(this.state, roomId);
    const crowded = count > cap;
    const messCount = room ? room.messes.length : 0;
    const messPenalty = messCount * BALANCE.NEEDS.messHappinessPenalty;
    const raisingYoung = room ? room.nests.some((n) => n.eggState === 'squab' || n.eggState === 'fledgling') : false;
    return {
      count,
      cap,
      crowded,
      crowdOffset: crowded ? BALANCE.NEEDS.crowdedHappinessOffset : 0,
      messPenalty,
      messCount,
      raisingYoung,
    };
  }

  /** Room whose mood applies to this bird's Happiness (a quarantined bird uses its home room). */
  private birdMoodRoom(bird: Pigeon): RoomZoneId {
    return bird.roomId === 'city' ? this.state.activeRoomId : isQuarantined(bird) ? bird.qRoomId ?? bird.homeRoomId ?? this.state.activeRoomId : (bird.roomId as RoomZoneId);
  }

  /** v1.48: the room mood that lowers this bird's Happiness. The bird card shows the same breakdown. */
  getBirdMood(bird: Pigeon): RoomMood {
    return this.getRoomMood(this.birdMoodRoom(bird));
  }

  getEffectiveHappiness(bird: Pigeon): number {
    const mood = this.getBirdMood(bird);
    return clamp(bird.happiness + mood.crowdOffset - mood.messPenalty, 0, 100);
  }

  getRoomEvents(roomId: RoomZoneId = this.state.activeRoomId, nowMs: number = this.now()): RoomEventChip[] {
    const room = this.state.rooms[roomId];
    if (!room) return [];
    const chips: RoomEventChip[] = [];
    const checklist = getContagionChecklist(this.state, roomId, nowMs);
    if (checklist.active) {
      const step = !checklist.step1Done ? '1/3 Isolate' : !checklist.step2Done ? '2/3 Sanitize bowls' : !checklist.step3Done ? '3/3 Water course' : 'Finishing…';
      // Name the real illness on the chip (for example "Respiratory outbreak"), or a safe generic label when mixed.
      const cause = outbreakCauseFor(this.state, roomId);
      chips.push({ id: 'outbreak', kind: 'outbreak', label: `${cause.shortName} outbreak`, sublabel: `${step} · shared-bowl risk`, actionLabel: 'Checklist' });
    }
    for (const crate of this.state.pendingCrates.filter((c) => c.roomId === roomId)) {
      const def = getCatalogItem(crate.itemId);
      chips.push({ id: `crate_${crate.id}`, kind: 'crate', crateId: crate.id, label: 'Mystery Crate at the door', sublabel: def?.name ?? 'Fancy rescue', actionLabel: 'Open crate' });
    }
    for (const nest of room.nests) {
      if (nest.eggState === 'incubating') {
        chips.push({
          id: `egg_${nest.id}`,
          kind: 'egg',
          nestId: nest.id,
          label: 'Egg laid! Swap for Fegg',
          sublabel: `Hatch in ${formatClock(nest.eggTimerSec * 1000)} active`,
          actionLabel: 'Swap Fegg',
        });
      }
    }
    const visibleBirds = this.state.birds.filter((b) => b.roomId === roomId || (isQuarantined(b) && (b.qRoomId ?? b.homeRoomId) === roomId));
    for (const bird of visibleBirds) {
      if (needsFinalCheck(bird, nowMs)) {
        const wrap = bird.wrapStyleId ? ' · unwrap day' : bird.ailment === 'event_painted' ? ' · paint-wash check' : bird.ailment === 'banded_lost' || bird.ailment === 'event_release_domestic' ? ' · settle check' : bird.ailment === 'pmv_wobble' ? ' · wobble check-up' : bird.ailment === 'blow_dart' ? ' · dart-site check' : bird.ailment === 'partial_blind' || bird.ailment === 'blind' ? ' · comfort check' : bird.ailment === 'crop_blockage' || bird.ailment === 'sour_crop' ? ' · crop check' : bird.ailment === 'hawk_attack' ? ' · scratch check' : bird.ailment === 'bullied_scalp' ? ' · feather check' : bird.ailment === 'feather_mites' ? ' · mite check' : bird.ailment === 'open_wound' ? ' · scrape check' : ' · final check';
        chips.push({ id: `checkin_${bird.id}`, kind: 'checkin', birdId: bird.id, label: `Check-in ready: ${bird.name}`, sublabel: `${AILMENTS[bird.ailment].name}${wrap}`, actionLabel: 'Care Bench' });
      } else if (isWaterCourseAilment(bird.ailment) && bird.treatmentStage > 0 && bird.healCompleteAtMs != null && bird.healCompleteAtMs <= nowMs) {
        // v1.38 follow-up: every timed treated-water dose shows a check-in reminder, not only in the outbreak panel.
        const stages = waterCourseStages(bird.ailment);
        const nextDose = Math.min(stages, Math.max(bird.treatmentStage, bird.treatStagesDone ?? 0) + 1);
        chips.push({ id: `checkin_${bird.id}`, kind: 'checkin', birdId: bird.id, label: `Check-in ready: ${bird.name}`, sublabel: `${AILMENTS[bird.ailment].name} · treated-water dose ${nextDose} of ${stages}`, actionLabel: 'Care Bench' });
      }
    }
    return chips.slice(0, 8);
  }

  // ---- Room switching / Store purchases ---------------------------------------------

  setActiveRoom(roomId: RoomZoneId): ActionResult {
    if (roomId === 'room_2' && !this.state.room2Unlocked) return { ok: false, error: 'Rescue Room 2 is locked.' };
    if (roomId === 'aviary_1' && !this.state.aviaryUnlocked) return { ok: false, error: 'The Outdoor Aviary is locked.' };
    if (!this.state.rooms[roomId]) return { ok: false, error: 'Room not found.' };
    if (this.state.activeRoomId === roomId) return { ok: true };
    this.state.activeRoomId = roomId;
    this.emitChange('activeRoom');
    this.fx('roomEntered', { roomId });
    return { ok: true };
  }

  unlockRoom2(): ActionResult {
    if (this.state.room2Unlocked) return { ok: false, error: 'Rescue Room 2 is already unlocked.' };
    const cost = BALANCE.SHOP.room2;
    if (!this.godMode && this.state.rescuePoints < cost) return { ok: false, error: `You need ${cost} RP to unlock Rescue Room 2.` };
    if (!this.godMode) this.state.rescuePoints -= cost;
    this.state.room2Unlocked = true;
    if (!this.state.rooms.room_2) this.state.rooms.room_2 = createInitialState(0).rooms.room_2;
    // Room 2 is a blank canvas: include free starter bowls in the shared Toy Bin so birds can move in safely.
    addToToyBin(this.state, 'seed_bowl', 1, false);
    addToToyBin(this.state, 'water_bowl', 1, false);
    this.toast('Rescue Room 2 unlocked! Free Seed Bowl + Water Bowl added to the Toy Bin. Place bowls in Room 2 before moving birds in.', 'good', '🏠');
    this.fx('confetti');
    this.emitChange('unlockRoom2');
    return { ok: true, message: 'Rescue Room 2 unlocked!' };
  }

  /** Wave 3: unlock the screened outdoor flight aviary. Empty like Room 2: free starter bowls go to the shared Toy Bin. */
  unlockAviary(): ActionResult {
    if (this.state.aviaryUnlocked) return { ok: false, error: 'The Outdoor Aviary is already unlocked.' };
    const cost = BALANCE.SHOP.aviary;
    if (!this.godMode && this.state.rescuePoints < cost) return { ok: false, error: `You need ${cost} RP to unlock the Outdoor Aviary.` };
    if (!this.godMode) this.state.rescuePoints -= cost;
    this.state.aviaryUnlocked = true;
    if (!this.state.rooms.aviary_1) this.state.rooms.aviary_1 = createAviaryState();
    addToToyBin(this.state, 'seed_bowl', 1, false);
    addToToyBin(this.state, 'water_bowl', 1, false);
    this.toast('Outdoor Aviary unlocked! Free Seed Bowl + Water Bowl added to the Toy Bin. Place bowls in the aviary, then move in healthy adult residents.', 'good', '🌤️');
    this.fx('confetti');
    this.emitChange('unlockAviary');
    return { ok: true, message: 'Outdoor Aviary unlocked!' };
  }

  /** Room Expansion upgrade: two tiers per room, each tier adds +4 bird slots (12 -> 16 -> 20). */
  buyRoomExpansion(roomId: RoomZoneId): ActionResult {
    if (roomId === 'room_2' && !this.state.room2Unlocked) return { ok: false, error: 'Unlock Rescue Room 2 first.' };
    if (roomId === 'aviary_1' && !this.state.aviaryUnlocked) return { ok: false, error: 'Unlock the Outdoor Aviary first.' };
    const room = this.state.rooms[roomId];
    if (!room) return { ok: false, error: 'Unknown room.' };
    const cfg = BALANCE.ROOM_EXPANSION;
    const tier = roomExpansionTier(this.state, roomId);
    if (tier >= cfg.maxTier) {
      return { ok: false, error: `${room.name} is already fully expanded (${roomCapacity(this.state, roomId)} bird slots).` };
    }
    const cost = cfg.costs[tier];
    if (!this.godMode && this.state.rescuePoints < cost) return { ok: false, error: `You need ${cost} RP to expand ${room.name}.` };
    if (!this.godMode) this.state.rescuePoints -= cost;
    if (!this.state.roomExpansion) this.state.roomExpansion = { room_1: 0, room_2: 0, aviary_1: 0 };
    this.state.roomExpansion[roomId] = tier + 1;
    const cap = roomCapacity(this.state, roomId);
    const msg = `${room.name} expanded! Bird slots: ${cap}.`;
    this.toast(msg, 'good', '🏠');
    this.fx('sparkle');
    this.emitChange('shop');
    return { ok: true, message: msg };
  }

  setLoadoutFood(food: FoodId): ActionResult {
    if (!PLAYABLE_FOOD_IDS.includes(food)) return { ok: false, error: 'Unknown food.' };
    if ((this.state.pantry[food] ?? 0) <= 0) return { ok: false, error: `No ${FOODS[food].name} in the pantry. Buy some in the Store first.` };
    this.state.loadoutFood = food;
    this.emitChange('loadout');
    return { ok: true };
  }

  private spend(amount: number): boolean {
    if (this.godMode) return true; // testing god mode: free purchases
    if (this.state.rescuePoints < amount) return false;
    this.state.rescuePoints -= amount;
    return true;
  }

  buyFood(food: FoodId): ActionResult {
    if (!PLAYABLE_FOOD_IDS.includes(food)) return { ok: false, error: 'Unknown food.' };
    const def = FOODS[food];
    if (!this.spend(def.cost)) return { ok: false, error: `Not enough RP. ${def.name} costs ${def.cost} RP.` };
    addFood(this.state, food, foodStack(food));
    this.toast(`+${foodStack(food)} ${def.shortName} added to the pantry.`, 'good', def.emoji);
    this.emitChange('shop');
    return { ok: true, message: `+${foodStack(food)} ${def.shortName}` };
  }

  // ---- Med Cabinet (v1.2 Ailments, Injuries & Med Cabinet system) -----------------------
  medCharges(medId: MedId): number {
    return this.state.medCharges?.[medId] ?? 0;
  }

  /** v1.6: true when today's free Clinic Sample Dose for this bottle is already used. */
  clinicSampleUsedToday(medId: MedId): boolean {
    if (this.state.clinicSampleDay !== localDayKey(this.now())) return false;
    return (this.state.clinicSampleUses?.[medId] ?? 0) >= BALANCE.OUTCOMES.clinicSampleDose;
  }

  /**
   * Zero-RP safety net (v1.6): ONE free Clinic Sample Dose per bottle each real day.
   * Only when the bottle is empty, RP is below its price, AND today's dose for that bottle is not used yet.
   */
  clinicSampleAvailable(medId: MedId): boolean {
    if (!isMedId(medId) || this.medCharges(medId) !== 0 || this.state.rescuePoints >= MEDS[medId].price) return false;
    // v1.49: the guided first rescue never stalls at the Mite Mist step. When RP is too low to buy
    // the bottle, the First Play Guide still offers the free sample even if today's dose was used.
    if (medId === 'mite_mist' && clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) === 6) return true;
    return !this.clinicSampleUsedToday(medId);
  }

  buyMed(medId: MedId): ActionResult {
    if (!isMedId(medId)) return { ok: false, error: 'Unknown medicine.' };
    // v1.4 fix: every Med Cabinet bottle is buyable as soon as RP allows. Feather mites can appear before Winter Plaza.
    const def = MEDS[medId];
    if (!this.spend(def.price)) return { ok: false, error: `Not enough RP. ${def.name} costs ${def.price} RP.` };
    this.state.medCharges[medId] = (this.state.medCharges[medId] ?? 0) + def.charges;
    this.toast(`${def.emoji} ${def.name} added to the Med Cabinet (+${def.charges} charges).`, 'good', def.emoji);
    this.emitChange('shop');
    return { ok: true, message: `+${def.charges} ${def.name} charges` };
  }

  /**
   * Med Cabinet pick.
   * - Correct bottle: spends 1 charge (or today's free Clinic Sample Dose when empty and RP < price).
   * - Already picked for this bird: no charge, no sample, no penalty (stops repeat-tap waste).
   * - Wrong bottle: 0 charge loss, 0 Health loss, -5 Happiness, and a cozy teaching clue.
   * - Glucose + Vitamins is always safe, never triggers a wrong-med error, and shaves 15% once per recovery cycle.
   * - v1.51: an empty bottle (and no free sample) never boosts or marks the bird. The boost only
   *   applies during a running recovery, and Mite Mist that already treated the bird is a safe repeat.
   */
  pickMedForBird(
    birdId: string,
    medId: MedId,
  ): ActionResult & { wrong?: boolean; clue?: string; sample?: boolean; chargeLeft?: number; boostApplied?: boolean; alreadyApplied?: boolean } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (!isMedId(medId)) return { ok: false, error: 'Unknown medicine.' };
    const needed = requiredMedFor(bird.ailment);
    const isBooster = medId === 'glucose_vitamins';
    const isNeeded = medId === needed;
    // v1.4: wild rescues carry feather mites alongside the main ailment. Mite Mist is a correct second bottle.
    const isMiteCoMed = medId === 'mite_mist' && bird.needsMiteTreatment === true && !bird.miteMedGiven;
    // v1.51: Mite Mist that already treated this bird is not a wrong bottle. No charge, no penalty.
    const miteAlreadyDone = medId === 'mite_mist' && bird.needsMiteTreatment === true && bird.miteMedGiven === true;
    if (!isBooster && !isNeeded && !isMiteCoMed) {
      if (miteAlreadyDone) {
        return { ok: true, alreadyApplied: true, boostApplied: false, clue: '', message: `${MEDS[medId].name} is already applied for ${bird.name}.` };
      }
      // v1.54: an empty bottle (and no free sample) cannot give a dose, so it never costs Happiness
      // as a wrong bottle either. The empty-bottle message comes before any wrong-bottle penalty.
      if (this.medCharges(medId) <= 0 && !this.clinicSampleAvailable(medId)) {
        return { ok: false, error: `The ${MEDS[medId].name} bottle is empty. Buy a refill for ${MEDS[medId].price} RP.` };
      }
      bird.happiness = clamp(bird.happiness + BALANCE.OUTCOMES.wrongMedHappiness, 0, 100);
      const clue = wrongMedClue(bird.ailment, medId);
      this.fx('wiggle', { birdId });
      this.toast(clue, 'warn', MEDS[medId].emoji);
      this.emitChange('medWrong');
      return { ok: false, wrong: true, clue, error: clue };
    }
    const nowMs = this.now();
    // v1.6: the main bottle already picked for this bird cannot be picked (or charged) again.
    if (isNeeded && bird.activeMedId === medId) {
      return { ok: true, alreadyApplied: true, clue: '', message: `${MEDS[medId].name} is already picked for ${bird.name}.` };
    }
    // v1.51: the Glucose + Vitamins boost only works during a running recovery, once per cycle, and
    // nothing is spent or marked before the bottle (or today's free sample) is actually there.
    if (isBooster && !isNeeded) {
      if (bird.treatmentStage <= 0 || bird.healCompleteAtMs == null) {
        return { ok: false, error: 'Start recovery first. The Glucose + vitamin sip on the Care Bench gives the same 15% boost at no charge.' };
      }
      if (bird.vitaminBoostApplied) {
        return { ok: true, alreadyApplied: true, boostApplied: false, clue: '', message: `${MEDS[medId].name} is already boosting ${bird.name}’s recovery.` };
      }
    }
    let sample = false;
    if (this.medCharges(medId) > 0) {
      this.state.medCharges[medId] -= 1;
    } else if (this.clinicSampleAvailable(medId)) {
      sample = true; // free single Clinic Sample Dose (one per bottle per day)
      const today = localDayKey(nowMs);
      if (this.state.clinicSampleDay !== today) {
        this.state.clinicSampleDay = today;
        this.state.clinicSampleUses = {};
      }
      this.state.clinicSampleUses[medId] = (this.state.clinicSampleUses[medId] ?? 0) + 1;
    } else {
      return { ok: false, error: `The ${MEDS[medId].name} bottle is empty. Buy a refill for ${MEDS[medId].price} RP.` };
    }
    let boostApplied = false;
    if (isBooster && bird.treatmentStage > 0 && bird.healCompleteAtMs != null && !bird.vitaminBoostApplied) {
      const base = healDurationMs(bird.ailment);
      const shave = Math.round(base * BALANCE.BENCH.glucoseShavePct);
      const remaining = Math.max(0, bird.healCompleteAtMs - nowMs);
      bird.healCompleteAtMs = nowMs + Math.max(0, remaining - shave);
      bird.vitaminBoostApplied = true;
      boostApplied = true;
    }
    if (medId === 'mite_mist' && isMiteCoMed) {
      bird.miteMedGiven = true;
    }
    if (isNeeded) {
      bird.activeMedId = medId;
      bird.medId = medId;
      if (medId === 'mite_mist' && bird.needsMiteTreatment) bird.miteMedGiven = true;
    }
    const msg = sample
      ? `Clinic Sample Dose used: ${MEDS[medId].name}. No RP needed today.`
      : boostApplied
        ? 'Glucose + Vitamins: recovery timer shaved by 15%!'
        : isMiteCoMed
          ? `${MEDS[medId].emoji} Mite Mist applied — feather mites treated.`
          : `${MEDS[medId].emoji} ${MEDS[medId].name} matched.`;
    this.toast(msg, 'good', MEDS[medId].emoji);
    this.emitChange('medPick');
    return { ok: true, sample, boostApplied, chargeLeft: this.medCharges(medId), clue: '' };
  }

  /** Anti-exploit guard: a contaminated (flagged) bowl cannot be stashed until it is sanitized. */
  stashBowlToBin(bowlId: string): ActionResult {
    const room = this.activeRoom;
    const bowl = room.bowls.find((b) => b.id === bowlId);
    if (!bowl) return { ok: false, error: 'Bowl not found.' };
    if (bowl.flagged || bowl.sanitizeStep > 0) {
      return { ok: false, error: 'This bowl is contaminated. Dump, white-vinegar spray, rinse and refill it before storing.' };
    }
    room.bowls = room.bowls.filter((b) => b.id !== bowlId);
    addToToyBin(this.state, bowl.kind === 'seed' ? 'seed_bowl' : 'water_bowl', 1, false);
    this.emitChange('decor');
    return { ok: true };
  }

  buyWrapStyle(styleId: string): ActionResult {
    if (!BALANCE.WRAP_STYLES[styleId]) return { ok: false, error: 'Unknown wrap style.' };
    if (this.state.ownedWrapStyles.includes(styleId)) return { ok: false, error: 'You already own that wrap style.' };
    const cost = BALANCE.SHOP.wraps[styleId] ?? 45;
    if (!this.spend(cost)) return { ok: false, error: `Not enough RP. That wrap style costs ${cost} RP.` };
    this.state.ownedWrapStyles.push(styleId);
    this.toast(`${BALANCE.WRAP_STYLES[styleId].name} vet wrap unlocked!`, 'good', '🎀');
    this.emitChange('shop');
    return { ok: true };
  }

  buyTool(id: string): ActionResult {
    const def = BENCH_TOOLS.find((t) => t.id === id);
    if (!def) return { ok: false, error: 'Unknown tool.' };
    if (this.state.ownedTools.includes(id)) return { ok: false, error: 'You already own that tool.' };
    if (!this.spend(def.price)) return { ok: false, error: `Not enough RP. ${def.name} costs ${def.price} RP.` };
    this.state.ownedTools.push(id);
    this.toast(`${def.name} unlocked! ${def.effect}.`, 'good', def.emoji);
    this.emitChange('shop');
    return { ok: true };
  }

  buyUpgrade(id: string): ActionResult {
    const def = BUSYWORK_UPGRADES.find((u) => u.id === id);
    if (!def) return { ok: false, error: 'Unknown upgrade.' };
    if (this.state.ownedTools.includes(id)) return { ok: false, error: 'You already own that upgrade.' };
    if (!this.spend(def.price)) return { ok: false, error: `Not enough RP. ${def.name} costs ${def.price} RP.` };
    this.state.ownedTools.push(id);
    this.toast(`${def.name} installed! ${def.effect}.`, 'good', def.emoji);
    this.emitChange('shop');
    return { ok: true };
  }

  buyFineMistSprayer(): ActionResult {
    if (this.state.ownedTools.includes('fine_mist_sprayer')) return { ok: false, error: 'You already own the fine-mist sprayer.' };
    if (!this.spend(BALANCE.SHOP.fineMistSprayer)) return { ok: false, error: `Not enough RP. Costs ${BALANCE.SHOP.fineMistSprayer} RP.` };
    this.state.ownedTools.push('fine_mist_sprayer');
    this.toast('Fine-Mist Vinegar Sprayer unlocked! Unscented and bird-safe.', 'good', '🧴');
    this.emitChange('shop');
    return { ok: true };
  }

  buyCarrierTier(tier: 2 | 3): ActionResult {
    if (this.state.carrierTier >= tier) return { ok: false, error: 'You already own that carrier.' };
    if (tier === 3 && this.state.carrierTier < 2) return { ok: false, error: 'Buy the 2-Slot Soft Carrier first.' };
    const price = tier === 2 ? BALANCE.SHOP.carrierTier2 : BALANCE.SHOP.carrierTier3;
    if (!this.spend(price)) return { ok: false, error: `Not enough RP. That carrier costs ${price} RP.` };
    this.state.carrierTier = tier;
    this.toast(
      tier === 2 ? '2-Slot Soft Carrier unlocked! You can carry two birds at once.' : '3-Slot Rigid Vet Crate unlocked! Includes a sealed divider against in-carrier contagion.',
      'good',
      '🧺',
    );
    this.emitChange('shop');
    return { ok: true };
  }

  // ---- Room decorating ---------------------------------------------------------------

  placeFurnitureFromBin(itemId: string, x: number, y: number, rotation: 0 | 90 | 180 | 270): ActionResult & { uid?: string } {
    const def = getCatalogItem(itemId);
    if (!def || def.kind !== 'furniture') return { ok: false, error: 'That item cannot be placed on the floor.' };
    const entry = this.state.toyBin.find((t) => t.itemId === itemId && t.qty > 0);
    if (!entry) return { ok: false, error: 'None left in the Toy Bin. Win more from Enrichment Draws!' };
    const check = canPlaceFurniture(this.state, this.state.activeRoomId, itemId, x, y, rotation);
    if (!check.ok) return { ok: false, error: check.reason };
    const novelty = entry.noveltyBoost;
    // v1.51: birds that already got Trust from this item keep it (storing and re-placing pays Trust only once).
    const trustedBefore = [...(entry.trustedBirdIds ?? [])];
    removeFromToyBin(this.state, itemId, 1);
    if (def.bowlKind) {
      // Room basics: placing a Seed/Water Bowl creates a real working bowl on the floor grid.
      // Starter seed bowls land empty so the first tap-to-fill arrow teaches refills once. Water bowls land full.
      const bowl = { id: nextUid(this.state, `bowl_${itemId}`), kind: def.bowlKind, x, y, fill: def.bowlKind === 'seed' ? 0 : 1, flagged: false, sanitizeStep: 0 as const, isBath: false };
      this.activeRoom.bowls.push(bowl);
      const reward = this.grantTaskReward(BALANCE.XP.placeDecor, BALANCE.RP.placeDecor);
      this.toast(`${def.bowlKind === 'seed' ? `${def.name} placed! Tap the empty bowl to fill it from the pantry.` : `${def.name} placed! Tap it any time to refill or clean.`}${taskRewardNote(reward)}`, 'good', def.emoji);
      this.fx('sparkle', { x, y });
      this.advanceOnboarding('starter');
      this.emitChange('decor');
      return { ok: true, uid: bowl.id };
    }
    const placed = makePlacedItem(this.state, itemId, x, y, rotation, novelty ? BALANCE.FRESH_TOY_SEC : 0);
    placed.trustedBirdIds = trustedBefore;
    this.activeRoom.furniture.push(placed);
    let trustedNames: string[] = [];
    if (def.activity) {
      for (const bird of this.state.birds.filter((b) => b.roomId === this.state.activeRoomId && b.lifeStage !== 'egg')) {
        if (bird.favActivity === def.activity && !placed.trustedBirdIds.includes(bird.id)) {
          bird.trust = clamp(bird.trust + BALANCE.TRUST.favActivityItem, 0, 100);
          placed.trustedBirdIds.push(bird.id);
          trustedNames.push(bird.name);
        }
      }
    }
    const trustNote = trustedNames.length ? ` +${BALANCE.TRUST.favActivityItem} Trust for ${trustedNames.join(', ')}.` : '';
    const reward = this.grantTaskReward(BALANCE.XP.placeDecor, BALANCE.RP.placeDecor);
    this.toast(`${def.name} placed!${trustNote}${taskRewardNote(reward)}`, 'good', def.emoji);
    this.fx('sparkle', { x, y });
    this.recalculateAchievements();
    this.advanceOnboarding('starter');
    this.emitChange('decor');
    return { ok: true, uid: placed.uid };
  }

  /**
   * v1.6: Bath Time! Tap the 4-tile Bath Time Pool to call every free rescue in the room for a group splash.
   * Each bather gets +Happiness once; the pool then rests for BALANCE.BATH_TIME.cooldownMs.
   * Eligible birds are the same list the AI sends to the pool (see systems/bathTime.ts).
   */
  startBathTime(roomId: RoomZoneId = this.state.activeRoomId): ActionResult & { bathers?: string[]; happiness?: number; untilMs?: number } {
    const room = this.state.rooms[roomId];
    if (!room) return { ok: false, error: 'That room is not ready yet.' };
    if (!room.furniture.some((f) => f.itemId === BATH_TIME_POOL_ID)) {
      return { ok: false, error: 'Place a Bath Time Pool in this room first.' };
    }
    const B = BALANCE.BATH_TIME;
    const nowMs = this.now();
    if (!this.godMode && (room.bathTimeUntil ?? 0) > nowMs) return { ok: false, error: 'Bath Time is already splashing!' };
    const readyAt = room.bathTimeReadyAt ?? 0;
    if (!this.godMode && readyAt > nowMs) {
      const left = Math.max(1, Math.ceil((readyAt - nowMs) / 1000));
      return { ok: false, error: `The pool needs a little rest. Ready again in ${left}s.` };
    }
    const bathers = bathTimeBirds(this.state, room);
    if (bathers.length === 0) return { ok: false, error: 'No rescues are free to splash right now.' };
    room.bathTimeUntil = nowMs + B.durationMs;
    room.bathTimeReadyAt = nowMs + B.cooldownMs;
    for (const bird of bathers) {
      bird.happiness = clamp(bird.happiness + B.happiness, 0, 100);
    }
    this.grantXp(B.xp);
    const names = bathers.map((b) => b.name);
    const who = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3} more`;
    this.emitChange('bathTime');
    return { ok: true, message: `Bath Time! ${who} jump into the pool. +${B.happiness} Happiness each.`, bathers: names, happiness: B.happiness, untilMs: room.bathTimeUntil };
  }

  /**
   * First Play Guide (see src/data/firstPlayGuide.ts). Steps 0..9 mirror the first rescue loop;
   * 10 = complete. Events only move the guide forward from the matching step (no skipping back).
   */
  /**
   * v1.49: forward-only repair for an old or interrupted tutorial save whose next step is already done.
   * It never moves a step backward and never guesses: each check is a fact the player cannot undo.
   */
  repairGuideProgress(): boolean {
    const start = clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE);
    let step = start;
    const room = this.state.rooms.room_1;
    const bowlFilled = !!room && room.bowls.some((b) => b.kind === 'seed' && b.fill > 0.5);
    const windowCut = (room?.windows.length ?? 0) > 0;
    if (step === 0 && room
      && room.bowls.some((b) => b.kind === 'seed')
      && room.bowls.some((b) => b.kind === 'water')
      && room.furniture.some((f) => f.itemId === 'cardboard_cubby')) step = 1;
    if (step === 1 && bowlFilled) step = 2;
    if (step === 2 && windowCut) step = 3;
    const guided = this.state.birds.filter((b) => b.careRewarded);
    const recovering = guided.some((b) => b.ailment !== 'none' && b.treatmentStage > 0);
    if (step === 6 && recovering && !this.state.birds.some((b) => b.pendingTriage)) step = 7;
    if (step === 7 && !recovering && guided.some((b) => b.ailment === 'none' && b.origin === 'wild' && !b.isAlumni && (b.roomId === 'room_1' || b.roomId === 'room_2'))) step = 8;
    if (step <= start) return false;
    this.state.onboardingStep = step;
    this.state.tutorialStep = Math.max(this.state.tutorialStep ?? 0, step);
    return true;
  }

  advanceOnboarding(event: 'starter' | 'fill' | 'window' | 'city' | 'capture' | 'tare' | 'benchDone' | 'finalCheck' | 'release' | 'draw'): void {
    let step = clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE);
    const before = step;
    const room = this.activeRoom;
    const catchUp = (): void => {
      // If the player already filled the bowl or cut the window early, glide past those steps.
      if (step === 1 && room.bowls.some((b) => b.kind === 'seed' && b.fill > 0.5)) step = 2;
      if (step === 2 && room.windows.length > 0) step = 3;
    };
    switch (event) {
      case 'starter': {
        if (step !== 0) break;
        const hasSeed = room.bowls.some((b) => b.kind === 'seed');
        const hasWater = room.bowls.some((b) => b.kind === 'water');
        const hasCubby = room.furniture.some((f) => f.itemId === 'cardboard_cubby');
        if (hasSeed && hasWater && hasCubby) {
          step = 1;
          catchUp();
        }
        break;
      }
      case 'fill':
        if (step === 1) {
          step = 2;
          catchUp();
        }
        break;
      case 'window':
        if (step === 2) step = 3;
        break;
      case 'city':
        if (step === 3) step = 4;
        break;
      case 'capture':
        if (step === 4) step = 5;
        break;
      case 'tare':
        if (step === 5) step = 6;
        break;
      case 'benchDone':
        if (step === 6) step = 7;
        break;
      case 'finalCheck':
        if (step === 7) step = 8;
        break;
      case 'release':
        if (step === 8) step = 9;
        break;
      case 'draw':
        if (step === 9) step = 10;
        break;
    }
    if (step !== before) {
      this.state.onboardingStep = step;
      this.state.tutorialStep = Math.max(this.state.tutorialStep ?? 0, step);
      if (step >= FIRST_PLAY_GUIDE_DONE) this.toast('First Play Guide complete! Your sanctuary is all yours.', 'good', '🧭');
      this.emitChange('onboarding');
    }
  }

  /**
   * v1.46: first-launch welcome choice — play the First Play Guide (step 0). Saves at once so a
   * reload or relaunch goes straight back into the guide and never asks the question again.
   */
  chooseTutorialPlay(): ActionResult {
    this.state.tutorialChoice = 'play';
    this.saveNow();
    this.emitChange('tutorialChoice');
    return { ok: true, message: 'Tutorial on — follow the glowing steps.' };
  }

  /**
   * v1.46: first-launch welcome choice — skip the First Play Guide. The guide is marked done
   * (step 10) so the whole sanctuary opens at once; the free Starter Kit stays in the Toy Bin.
   * Saves at once so a reload keeps the choice and every bit of progress.
   */
  skipFirstPlayGuide(): ActionResult {
    this.state.tutorialChoice = 'skip';
    this.state.onboardingStep = FIRST_PLAY_GUIDE_DONE;
    this.state.tutorialStep = Math.max(this.state.tutorialStep ?? 0, FIRST_PLAY_GUIDE_DONE);
    this.saveNow();
    this.emitChange('onboarding');
    return { ok: true, message: 'Tutorial skipped. Your free Starter Kit waits in Decorate → 🧸 Toy Bin.' };
  }

  /**
   * v1.50: guided entry point. The step the First Play Guide coach starts at when the player enters
   * it now. A running guide keeps its step. A save whose whole Starter Kit still waits in the Toy
   * Bin starts the full tour at step 0. Any other save starts at the scouting/rescue loop (step 3),
   * which works with any room and any progress. Returns null when the active room is full.
   */
  firstPlayGuideEntryStep(): number | null {
    const cur = clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE);
    if (cur < FIRST_PLAY_GUIDE_DONE) return cur;
    if (roomBirdCount(this.state, this.state.activeRoomId) >= roomCapacity(this.state, this.state.activeRoomId)) return null;
    const starterWaiting = STARTER_KIT_ORDER.every((id) => toyBinQty(this.state, id) > 0);
    return starterWaiting ? 0 : 3;
  }

  /**
   * v1.50: guided entry point — start, continue or replay the First Play Guide coach from the guide
   * page (after Skip, after the guide is complete, or from an old save). Saves at once so a reload
   * keeps the guide running, and never asks the welcome question again.
   */
  startFirstPlayGuide(): ActionResult {
    const cur = clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE);
    if (cur < FIRST_PLAY_GUIDE_DONE) {
      return { ok: true, message: `First Play Guide is on — Step ${cur + 1} of ${FIRST_PLAY_GUIDE_DONE}. Follow the glowing steps.` };
    }
    const entry = this.firstPlayGuideEntryStep();
    if (entry == null) {
      return { ok: false, error: `${this.activeRoom.name} is full. Make one free spot for a rescue bird, then start the guided tutorial.` };
    }
    this.state.tutorialChoice = 'play';
    this.state.onboardingStep = entry;
    this.state.tutorialStep = Math.max(this.state.tutorialStep ?? 0, entry);
    this.saveNow();
    this.emitChange('onboarding');
    const starterNote = entry === 0 ? ' Your free Starter Kit is in the Toy Bin.' : '';
    return { ok: true, message: `First Play Guide on — Step ${entry + 1} of ${FIRST_PLAY_GUIDE_DONE}. Follow the glowing steps.${starterNote}` };
  }

  moveFurniture(uid: string, x: number, y: number, rotation: 0 | 90 | 180 | 270): ActionResult {
    const check = canMoveFurniture(this.state, this.state.activeRoomId, uid, x, y, rotation);
    if (!check.ok) return { ok: false, error: check.reason };
    const item = this.activeRoom.furniture.find((f) => f.uid === uid);
    if (!item) return { ok: false, error: 'Furniture piece not found.' };
    const movedRamp = !!getCatalogItem(item.itemId)?.ramp && (item.x !== x || item.y !== y || item.rotation !== rotation);
    item.x = x;
    item.y = y;
    item.rotation = rotation;
    if (movedRamp) this.lowerDisabledBirdsForRampChange();
    this.fx('sparkle', { x, y });
    this.emitChange('decor');
    return { ok: true };
  }

  /** v1.3: when a ramp is moved or removed, gently lower disabled birds resting above the 0.45 ramp top. */
  private lowerDisabledBirdsForRampChange(): void {
    let lowered = 0;
    for (const b of this.state.birds) {
      if (b.roomId !== this.state.activeRoomId || !b.hasPermanentDisability) continue;
      if (b.pos[1] > 0.45) {
        b.pos[1] = 0;
        lowered++;
      }
    }
    if (lowered > 0) {
      this.toast(lowered === 1 ? 'A ramp moved, so a disabled bird was gently lowered to the floor.' : `A ramp moved, so ${lowered} disabled birds were gently lowered to the floor.`, 'info', '🪜');
    }
  }

  storeFurniture(uid: string): ActionResult {
    const check = canRemoveFurniture(this.state, this.state.activeRoomId, uid);
    if (!check.ok) return { ok: false, error: check.reason };
    const idx = this.activeRoom.furniture.findIndex((f) => f.uid === uid);
    if (idx < 0) return { ok: false, error: 'Furniture piece not found.' };
    const item = this.activeRoom.furniture[idx];
    const def = getCatalogItem(item.itemId);
    this.activeRoom.furniture.splice(idx, 1);
    // v1.51: storing keeps the item's Trust history and does not restart the fresh-toy timer.
    addToToyBin(this.state, item.itemId, 1, false, item.trustedBirdIds);
    if (def?.ramp) this.lowerDisabledBirdsForRampChange();
    this.toast(`${def?.name ?? 'Furniture'} returned to the Toy Bin.`, 'info', '🧺');
    this.emitChange('decor');
    return { ok: true };
  }

  toggleWindow(wall: WallSide, col: number, row: number): ActionResult & { added?: boolean } {
    const check = canToggleWindow(this.state, this.state.activeRoomId, wall, col, row);
    if (!check.ok) return { ok: false, error: check.reason };
    const room = this.activeRoom;
    const idx = room.windows.findIndex((w) => w.wall === wall && w.col === col && w.row === row);
    if (idx >= 0) {
      // Never close the last window: released birds fly home through a screened window.
      if (room.windows.length <= 1) {
        return { ok: false, error: 'Keep at least one screened window in every room so released birds can fly home.' };
      }
      room.windows.splice(idx, 1);
      this.emitChange('decor');
      this.fx('windowClosed');
      return { ok: true, added: false, message: 'Window tile closed.' };
    }
    // First window uses the free Window Cut Voucher; extra windows cost RP.
    let paidNote = '';
    if ((this.state.freeWindowCutVouchers ?? 0) > 0) {
      this.state.freeWindowCutVouchers -= 1;
      paidNote = ' Free Window Cut Voucher used.';
    } else {
      const cost = BALANCE.WINDOW_CUT_COST;
      if (this.godMode) {
        paidNote = ' God mode: free window.';
      } else {
        if (this.state.rescuePoints < cost) {
          // v1.49: the First Play Guide's first window is always free when the voucher is gone and RP is short.
          if (clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) === 2) {
            paidNote = ' Free First Play Guide window.';
          } else {
            return { ok: false, error: `A new screened window costs ${cost} RP (you have ${this.state.rescuePoints} RP).` };
          }
        } else {
          this.state.rescuePoints -= cost;
          paidNote = ` −${cost} RP.`;
        }
      }
    }
    room.windows.push({ wall, col, row });
    this.toast(`Screened window installed! Charcoal safety mesh attached automatically.${paidNote}`, 'good', '🪟');
    this.fx('sparkle', { wall, col, row });
    this.advanceOnboarding('window');
    this.emitChange('decor');
    return { ok: true, added: true, message: 'Screened window installed.' };
  }

  // ---- v1.11: wall trophies (hang earned awards on a Rescue Room wall in Decorate) ---------

  /** Where an achievement trophy is currently hung, if anywhere. One copy per save. */
  hungTrophy(achievementId: string): { roomId: RoomZoneId; trophy: WallTrophy } | null {
    for (const rid of ['room_1', 'room_2', 'aviary_1'] as const) {
      const t = this.state.rooms[rid]?.wallTrophies?.find((w) => w.achievementId === achievementId);
      if (t) return { roomId: rid, trophy: t };
    }
    return null;
  }

  /** Hang an earned trophy on a free wall tile of the active Rescue Room. */
  hangTrophy(achievementId: string, wall: WallSide, col: number, row: number): ActionResult {
    const room = this.activeRoom;
    const def = ACHIEVEMENT_DEFS.find((d) => d.id === achievementId);
    if (!def) return { ok: false, error: 'Unknown award.' };
    if (!this.state.achievements[achievementId]?.claimed) return { ok: false, error: `Earn “${def.name}” first, then hang it here.` };
    if (room.id === 'aviary_1') return { ok: false, error: 'Trophies hang on indoor Rescue Room walls. Switch to Rescue Room 1 or 2 in Decorate.' };
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col > 9 || row < 0 || row > 2) {
      return { ok: false, error: 'Pick a wall tile on the grid.' };
    }
    const already = this.hungTrophy(achievementId);
    if (already) {
      if (already.roomId === room.id) return { ok: false, error: `“${def.name}” is already hanging in this room. Tap it in Decorate to take it down.` };
      return { ok: false, error: `“${def.name}” is hanging in ${this.state.rooms[already.roomId]?.name ?? 'another room'}. Take it down there first.` };
    }
    if (room.windows.some((w) => w.wall === wall && w.col === col && w.row === row)) {
      return { ok: false, error: 'A window is on that wall tile. Pick an empty wall tile.' };
    }
    if (room.wallTrophies.some((t) => t.wall === wall && t.col === col && t.row === row)) {
      return { ok: false, error: 'Another award is already hanging there.' };
    }
    if (isWindowTileBlocked(wall, col, row)) {
      return { ok: false, error: 'A wall fixture is in the way. Pick an empty wall tile.' };
    }
    const trophy: WallTrophy = { uid: nextUid(this.state, 'tr'), achievementId, wall, col, row };
    room.wallTrophies.push(trophy);
    this.toast(`${def.emoji} ${def.name} hung on the wall!`, 'good', def.emoji);
    this.fx('sparkle', { wall, col, row });
    this.emitChange('decor');
    return { ok: true, message: `${def.name} hung on the wall.` };
  }

  /** Take an achievement trophy down from the active room wall. It stays earned and can be hung again. */
  takeDownTrophy(uid: string): ActionResult & { achievementId?: string; name?: string } {
    const room = this.activeRoom;
    const idx = room.wallTrophies.findIndex((t) => t.uid === uid);
    if (idx < 0) return { ok: false, error: 'That award is not hanging here.' };
    const [t] = room.wallTrophies.splice(idx, 1);
    const def = ACHIEVEMENT_DEFS.find((d) => d.id === t.achievementId);
    this.toast(`${def?.emoji ?? '🏅'} ${def?.name ?? 'Award'} taken down. Tap it on the award shelf, then tap a wall tile to hang it again.`, 'info', def?.emoji ?? '🏅');
    this.emitChange('decor');
    return { ok: true, achievementId: t.achievementId, name: def?.name, message: 'Taken down.' };
  }

  setPalette(paletteId: string): ActionResult {
    const pal = PALETTES[paletteId];
    if (!pal) return { ok: false, error: 'Unknown paint palette.' };
    if (!this.godMode && pal.unlockLevel > this.state.level) return { ok: false, error: `Reach Level ${pal.unlockLevel} to unlock ${pal.name}.` };
    this.activeRoom.floorTheme = paletteId;
    this.activeRoom.wallTheme = paletteId;
    this.toast(`Room painted ${pal.name}!`, 'good', '🎨');
    this.emitChange('theme');
    return { ok: true };
  }

  private chooseOpenTile(room: RoomState): [number, number] {
    const blocked = new Set<string>();
    for (let x = 0; x <= 2; x++) for (let y = 0; y <= 1; y++) blocked.add(keyOf(x, y));
    for (let x = 8; x <= 9; x++) for (let y = 0; y <= 1; y++) blocked.add(keyOf(x, y));
    for (const b of room.bowls) {
      const span = b.isBath ? 2 : 1;
      for (let dx = 0; dx < span; dx++) for (let dy = 0; dy < span; dy++) blocked.add(keyOf(b.x + dx, b.y + dy));
    }
    for (const f of room.furniture) {
      const def = getCatalogItem(f.itemId);
      if (def?.hideout) continue;
      const w = f.rotation === 90 || f.rotation === 270 ? (def?.d ?? 1) : (def?.w ?? 1);
      const d = f.rotation === 90 || f.rotation === 270 ? (def?.w ?? 1) : (def?.d ?? 1);
      for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < d; dy++) blocked.add(keyOf(f.x + dx, f.y + dy));
    }
    for (let attempt = 0; attempt < 40; attempt++) {
      const tx = 1 + Math.floor(this.rng() * 8);
      const ty = 2 + Math.floor(this.rng() * 7);
      if (!blocked.has(keyOf(tx, ty))) return [tx, ty];
    }
    const [nx, ny] = nearestOpenTile(room, 5, 5) ?? [5, 5];
    return [nx, ny];
  }

  /** Toss a scatter bundle from the Toy Bin, spawning 4-6 twigs / 3 tufts / etc. Hard cap 25 loose props. */
  tossScatterItemFromBin(itemId: string): ActionResult & { count?: number; swept?: number } {
    const def = getCatalogItem(itemId);
    const entry = this.state.toyBin.find((t) => t.itemId === itemId && t.qty > 0);
    if (!def || def.kind !== 'scatter' || !def.scatter || !entry) return { ok: false, error: 'No scatter bundle of that kind in the Toy Bin.' };
    const novelty = entry.noveltyBoost;
    removeFromToyBin(this.state, itemId, 1);
    const [minC, maxC] = def.scatter.count;
    const count = minC + Math.floor(this.rng() * (maxC - minC + 1));
    const room = this.activeRoom;
    const looseKind: LoosePropKind = def.scatter.kind;
    const [cx, cy] = this.chooseOpenTile(room);
    for (let i = 0; i < count; i++) {
      let tx = cx + Math.round((this.rng() - 0.5) * 3);
      let ty = cy + Math.round((this.rng() - 0.5) * 3);
      if (tx < 0 || tx > 9 || ty < 1 || ty > 9) {
        const [ax, ay] = this.chooseOpenTile(room);
        tx = ax;
        ty = ay;
      }
      const prop: LooseProp = {
        id: nextUid(this.state, 'prop'),
        itemId,
        kind: looseKind,
        x: tx,
        y: ty,
        yaw: this.rng() * Math.PI * 2,
        ageSec: 0,
        usedSec: 0,
        carriedBy: null,
        noveltySec: novelty ? BALANCE.FRESH_TOY_SEC : 0,
      };
      room.props.push(prop);
    }
    let swept = 0;
    while (room.props.length > BALANCE.PROP_CAP) {
      // Oldest unused prop goes back to the Toy Bin (twigs and other bundles).
      let oldestIdx = 0;
      for (let i = 1; i < room.props.length; i++) {
        if (room.props[i].ageSec > room.props[oldestIdx].ageSec) oldestIdx = i;
      }
      const [removed] = room.props.splice(oldestIdx, 1);
      addToToyBin(this.state, removed.itemId, 1, false);
      swept++;
    }
    this.toast(`Scattered ${count} ${looseKind === 'twig' ? 'twigs' : looseKind.replace('_', ' ')}!${swept ? ` ${swept} older bundle${swept > 1 ? 's' : ''} swept back to the Toy Bin.` : ''}`, 'good', def.emoji);
    this.fx('scatter', { x: cx - 4.5, z: cy - 4.5 });
    this.emitChange('props');
    return { ok: true, count, swept };
  }

  /** Play-mode tap on a loose prop: give it a playful toss within a small radius. */
  tossLooseProp(propId: string): ActionResult & { xpGained?: number } {
    const room = this.activeRoom;
    const prop = room.props.find((p) => p.id === propId);
    if (!prop) return { ok: false, error: 'That prop rolled away.' };
    const angle = this.rng() * Math.PI * 2;
    const dist = 0.7 + this.rng() * 1.1;
    const [tx, ty] = worldToTile(cellCenter(prop.x) + Math.cos(angle) * dist, cellCenter(prop.y) + Math.sin(angle) * dist);
    const nx = clamp(tx, 0, 9);
    const ny = clamp(ty, 1, 9);
    prop.x = nx;
    prop.y = ny;
    prop.yaw += angle;
    prop.usedSec = 0;
    this.fx('toss', { x: cellCenter(nx), z: cellCenter(ny) });
    const reward = this.grantTaskReward(BALANCE.XP.tossToy, 0);
    this.emitChange('props');
    return { ok: true, xpGained: reward.xp };
  }

  cleanMess(messId: string): ActionResult & { clearedCount?: number; xpGained?: number; rpGained?: number; tidyStreakRp?: number; tidyStreakCount?: number; droppingRp?: number; clueSaved?: boolean } {
    const room = this.activeRoom;
    const mess = room.messes.find((m) => m.id === messId);
    if (!mess) return { ok: false, error: 'That spot is already clean.' };
    let cleared = 0;
    const swept: Mess[] = [];
    if (this.hasTool('easy_clean_liners')) {
      const mx = mess.x;
      const my = mess.y;
      const before = room.messes.length;
      room.messes = room.messes.filter((m) => {
        const near = Math.hypot(m.x - mx, m.y - my) <= 2.6;
        if (near) { cleared++; swept.push(m); }
        return !near;
      });
      if (cleared === 0) cleared = before;
    } else {
      room.messes = room.messes.filter((m) => m.id !== messId);
      cleared = 1;
      swept.push(mess);
    }
    const reward = this.grantTaskReward(BALANCE.XP.cleanMess, BALANCE.RP.cleanMess);
    // v1.12 zero-loss sweep: every swept stylized dropping pays +3 RP. The bird keeps its saved
    // lastDroppingSample (it lives on the bird), so cleaning never erases a diagnostic clue.
    const clueMesses = swept.filter((m) => m.droppingType != null && isDroppingTypeId(m.droppingType));
    const droppingRp = clueMesses.length * BALANCE.DROPPINGS.sweepRp;
    if (droppingRp > 0) this.state.rescuePoints += droppingRp;
    const clueSaved = clueMesses.some((m) => {
      const b = m.birdId ? this.state.birds.find((x) => x.id === m.birdId) : undefined;
      return !!b && isAbnormalDropping(b.lastDroppingSample?.typeId);
    });
    // v1.10 tidy streak: three quick clean-ups in a row pay a small bonus.
    const nowMs = this.now();
    if (nowMs - this.tidyLastAtMs <= BALANCE.TIDY_STREAK.windowMs) this.tidyCount += 1;
    else this.tidyCount = 1;
    this.tidyLastAtMs = nowMs;
    let tidyStreakRp = 0;
    if (this.tidyCount % BALANCE.TIDY_STREAK.every === 0) {
      tidyStreakRp = BALANCE.TIDY_STREAK.rp;
      this.state.rescuePoints += tidyStreakRp;
      this.fx('sparkle', { x: cellCenter(mess.x) + 4.0, y: cellCenter(mess.y) + 4.0 });
    }
    // v1.11: achievement progress for cleaning and Tidy Streak bonuses.
    bumpAchievementProgress(this.state, 'mess_10', Math.max(1, cleared));
    if (tidyStreakRp > 0) bumpAchievementProgress(this.state, 'tidy_trio', 1);
    this.fx('spray', { x: cellCenter(mess.x), z: cellCenter(mess.y) });
    this.bumpDailyGoal('clean');
    this.emitChange('mess');
    return { ok: true, clearedCount: cleared, xpGained: reward.xp, rpGained: reward.rp, tidyStreakRp, tidyStreakCount: this.tidyCount, droppingRp: droppingRp || undefined, clueSaved };
  }

  bowlAction(bowlId: string): ActionResult & { bowl?: RoomState['bowls'][number]; xpGained?: number; rpGained?: number } {
    const room = this.activeRoom;
    const bowl = room.bowls.find((b) => b.id === bowlId);
    if (!bowl) return { ok: false, error: 'Bowl not found.' };
    const wasFlagged = bowl.flagged;
    const wasFill = bowl.fill;
    const seedBefore = this.state.pantry.basic_seed ?? 0;
    let message = nextBowlSanitizeStep(bowl);
    // Seed bowl refills use 1 pantry throw of Basic Seed Mix; an empty pantry falls back to the free Emergency Basic Pinch.
    if (!wasFlagged && bowl.kind === 'seed' && bowl.fill > 0) {
      if ((this.state.pantry.basic_seed ?? 0) > 0) {
        this.state.pantry.basic_seed -= 1;
        message += ' (−1 Basic Seed Mix from pantry)'; 
      } else {
        message += ' (Emergency Basic Pinch — free)'; 
      }
    }
    if (!wasFlagged && bowl.kind === 'seed' && bowl.fill > 0.5) this.advanceOnboarding('fill');
    // v1.5: task rewards for sanitizing and refilling bowls (daily caps apply).
    let reward = { xp: 0, rp: 0 };
    if (wasFlagged) {
      if (!bowl.flagged) reward = this.grantTaskReward(BALANCE.XP.refillBowl, BALANCE.RP.refillBowl);
      else reward = this.grantTaskReward(BALANCE.XP.sanitizeBowl, BALANCE.RP.sanitizeBowl);
    } else if (bowl.fill > wasFill + 0.4) {
      // Seed refills paid from the pantry (or a sanitized bowl) pay RP. A free Emergency Basic Pinch pays XP only.
      const pinch = bowl.kind === 'seed' && (this.state.pantry.basic_seed ?? 0) === seedBefore;
      reward = this.grantTaskReward(BALANCE.XP.refillBowl, pinch ? 0 : BALANCE.RP.refillBowl);
    }
    message += taskRewardNote(reward);
    this.fx('spray', { x: cellCenter(bowl.x), z: cellCenter(bowl.y) });
    if (wasFlagged && !bowl.flagged) {
      // Let the outbreak manager notice the completed sanitize step right away.
      const events = tickContagion(this.state, this.state.activeRoomId, 0.001, true, this.rng);
      if (events.length) this.handleContagionEvents(events);
    }
    this.emitChange('bowl');
    return { ok: true, message, bowl, xpGained: reward.xp, rpGained: reward.rp };
  }

  // ---- Bird care actions -------------------------------------------------------------

  petBird(birdId: string): ActionResult & { happinessGain?: number; trustGain?: number; message?: string; comfort?: number; xpGained?: number; rpGained?: number; coo?: boolean; cooRp?: number; cooHappiness?: number; combo?: { count: number; label: string; icon: string; rp: number } | null } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (bird.roomId === 'city') return { ok: false, error: 'Petting happens in the Rescue Room.' };
    if (bird.pendingTriage) return { ok: false, error: 'Finish Care Bench intake first.' };
    const nowMs = this.now();
    const out = applyPet(bird, nowMs, dayKey(nowMs));
    if (!out.ok) {
      // All wiggled out: a small wiggle tells the player the bird needs a moment.
      this.fx('wiggle', { birdId });
      this.emitChange('pet');
      return { ok: false, error: out.error, comfort: out.comfort };
    }
    const reward = this.grantTaskReward(BALANCE.XP.pet, 0);
    // v1.9: the daily Coo of the Day star gives double Happiness and a bonus RP gift.
    const cooBird = this.ensureCooOfDay(nowMs);
    const isCoo = !!cooBird && cooBird.id === bird.id;
    let cooHappiness = 0;
    let cooRp = 0;
    if (isCoo) {
      cooHappiness = Math.min(Math.max(0, 100 - bird.happiness), Math.round(out.happinessGain ?? 0));
      bird.happiness = clamp(bird.happiness + cooHappiness, 0, 100);
      cooRp = BALANCE.COO.bonusRp;
      this.state.rescuePoints += cooRp;
    }
    const combo = this.bumpCombo(nowMs);
    this.albumMilestone(bird, 'petted', nowMs);
    if (isCoo) this.albumMilestone(bird, 'coo', nowMs);
    // v1.11: achievement progress for petting and the Coo of the Day star.
    bumpAchievementProgress(this.state, 'first_pet', 1);
    if (isCoo) bumpAchievementProgress(this.state, 'coo_pet', 1);
    this.fx('happyDance', { birdId, attitude: bird.attitude, small: !out.firstToday });
    if (isCoo) this.toast(`⭐ ${bird.name} is today's Coo of the Day! +${cooRp} RP${cooHappiness > 0 ? `, +${cooHappiness} bonus Happiness` : ''}.`, 'good', '⭐');
    if (combo) this.toast(`Combo ×${combo.count} — ${combo.label} +${combo.rp} RP!`, 'good', combo.icon);
    this.bumpDailyGoal('pet');
    this.emitChange('pet');
    return { ok: true, happinessGain: (out.happinessGain ?? 0) + cooHappiness, trustGain: out.trustGain, message: out.line, comfort: out.comfort, xpGained: reward.xp, rpGained: reward.rp + cooRp, coo: isCoo, cooRp, cooHappiness, combo };
  }

  handTreatBird(birdId: string, foodId?: FoodId): ActionResult & { happinessGain?: number; trustGain?: number; message?: string; xpGained?: number; combo?: { count: number; label: string; icon: string; rp: number } | null } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (bird.lifeStage === 'squab') return { ok: false, error: 'Squabs are fed by their parents.' };
    if (bird.roomId === 'city') return { ok: false, error: 'Save hand-treats for the Rescue Room.' };
    if (bird.pendingTriage) return { ok: false, error: 'Finish Care Bench intake first.' };
    if (bird.isContagious) return { ok: false, error: `${bird.name} is contagious. Finish the water course before shared hand-treats.` };
    const food = foodId ?? bird.favFood;
    if (!(food in FOODS) || (this.state.pantry[food] ?? 0) <= 0) return { ok: false, error: `No ${FOODS[food]?.name ?? 'food'} left in the pantry.` };
    this.state.pantry[food] -= 1;
    const treatNowMs = this.now();
    const tm = treatMath(bird, food, treatNowMs);
    const favorite = tm.favorite;
    const newlyDiscovered = favorite && !bird.favFoodDiscovered;
    if (favorite) bird.favFoodDiscovered = true;
    const happinessGain = tm.happinessGain;
    const trustGain = tm.trustGain;
    const beforeHappy = bird.happiness;
    bird.happiness = clamp(bird.happiness + happinessGain, 0, 100);
    // v1.48: what the treat really added. Stored Happiness caps at 100, while the card used to show
    // only the room-adjusted value, so a full bird in a messy room looked stuck (for example 92%).
    const happyApplied = Math.round(bird.happiness - beforeHappy);
    bird.trust = clamp(bird.trust + trustGain, 0, 100);
    bird.lastTreatDay = dayKey(treatNowMs);
    bird.lastTreatAtMs = treatNowMs;
    // Wave 2 room perks for the new pantry foods.
    const nowMs = this.now();
    let perkMsg = '';
    if (food === 'sunflower_hearts' && bird.treatmentStage > 0 && bird.healCompleteAtMs != null && !bird.sunflowerBoosted && !bird.isContagious) {
      const remaining = Math.max(0, bird.healCompleteAtMs - nowMs);
      const shave = Math.min(remaining, BALANCE.FOOD_PERKS.sunflowerRestShaveMs);
      if (shave > 0) {
        bird.healCompleteAtMs = nowMs + (remaining - shave);
        bird.sunflowerBoosted = true;
        perkMsg = ` Recovery timer shorter by ${formatDuration(shave)}!`;
      }
    }
    if (food === 'pigeon_grit') {
      const rawRoom = isQuarantined(bird) ? (bird.qRoomId ?? bird.homeRoomId) : (bird.roomId as RoomZoneId | 'city');
      const room = rawRoom && rawRoom !== 'city' ? this.state.rooms[rawRoom] : undefined;
      const nest = room?.nests.find((n) => n.eggState === 'incubating' && !n.gritBoosted && (n.parentAId === bird.id || n.parentBId === bird.id));
      if (nest) {
        const bonus = BALANCE.GENETICS.eggSec * BALANCE.FOOD_PERKS.gritEggBoostPct;
        nest.eggTimerSec = Math.max(0, nest.eggTimerSec - bonus);
        nest.gritBoosted = true;
        perkMsg = ' Grit boost: the egg incubates 30% faster!';
      }
    }
    const reward = this.grantTaskReward(BALANCE.XP.treat, 0);
    const combo = this.bumpCombo(treatNowMs);
    this.albumMilestone(bird, 'treat', treatNowMs);
    // v1.48: a full bird in a messy or crowded room gets a plain note that names the room mood and the fix.
    const happyMsg = happyApplied > 0 ? `+${happyApplied} Happiness` : 'Happiness is already full (100%)';
    let moodNote = '';
    const mood = this.getBirdMood(bird);
    const effAfter = this.getEffectiveHappiness(bird);
    if (bird.happiness >= 99.5 && effAfter + 0.5 < bird.happiness && (mood.messPenalty > 0 || mood.crowded)) {
      const causes: string[] = [];
      if (mood.messCount > 0) causes.push(`${mood.messCount} mess${mood.messCount > 1 ? 'es' : ''}`);
      if (mood.crowded) causes.push('a crowded room');
      moodNote = ` Room mood is ${Math.round(effAfter)}% (${causes.join(' + ')}) — clean up or make space to raise it.`;
    }
    this.toast(`${bird.name} loved the ${FOODS[food].shortName}! ${happyMsg}, +${trustGain} Trust.${moodNote}${perkMsg}${newlyDiscovered ? ` Discovery: ${bird.name} loves ${FOODS[food].name}!` : ''}${tm.repeat ? ' Snack size: they just ate.' : ''}${taskRewardNote(reward)}`, 'good', favorite ? '💖' : '🌾');
    if (combo) this.toast(`Combo ×${combo.count} — ${combo.label} +${combo.rp} RP!`, 'good', combo.icon);
    this.fx('happyDance', { birdId, attitude: bird.attitude });
    this.emitChange('treat');
    return { ok: true, happinessGain, trustGain, message: perkMsg.trim() || undefined, xpGained: reward.xp, combo };
  }

  scritchBird(birdId: string): ActionResult & { trustGain?: number; happinessGain?: number; xpGained?: number; rpGained?: number; combo?: { count: number; label: string; icon: string; rp: number } | null } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const nowMs = this.now();
    const out = applyScritch(bird, nowMs, dayKey(nowMs));
    if (!out.ok) return { ok: false, error: out.error };
    const reward = this.grantTaskReward(BALANCE.XP.scritch, BALANCE.RP.scritch);
    const combo = this.bumpCombo(nowMs);
    this.albumMilestone(bird, 'scritch', nowMs);
    this.toast(`${bird.name} leans into the head-scritch! +${out.trustGain} Trust, +${out.happinessGain} Happiness.${taskRewardNote(reward)}`, 'good', '💞');
    if (combo) this.toast(`Combo ×${combo.count} — ${combo.label} +${combo.rp} RP!`, 'good', combo.icon);
    this.fx('happyDance', { birdId, attitude: bird.attitude });
    this.bumpDailyGoal('pet');
    this.emitChange('scritch');
    return { ok: true, trustGain: out.trustGain, happinessGain: out.happinessGain, xpGained: reward.xp, rpGained: reward.rp, combo };
  }

  /**
   * v1.58 Play: called when a tug-of-war mini-game is won. Enforces the per-bird 3-per-24-hour limit,
   * adds Happiness and Trust (first game of the day gives the daily bonus), plus XP and RP.
   */
  tugBird(birdId: string): ActionResult & { happinessGain?: number; trustGain?: number; xpGained?: number; rpGained?: number; firstToday?: boolean; combo?: { count: number; label: string; icon: string; rp: number } | null } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const nowMs = this.now();
    const out = applyTug(bird, nowMs, dayKey(nowMs));
    if (!out.ok) return { ok: false, error: out.error };
    const reward = this.grantTaskReward(BALANCE.XP.tug, BALANCE.RP.tug);
    const combo = this.bumpCombo(nowMs);
    this.bumpDailyGoal('pet');
    this.fx('happyDance', { birdId, attitude: bird.attitude });
    this.emitChange('tug');
    return { ok: true, happinessGain: out.happinessGain, trustGain: out.trustGain, xpGained: reward.xp, rpGained: reward.rp + (combo?.rp ?? 0), firstToday: out.firstToday, combo };
  }

  renameBird(birdId: string, rawName: string): ActionResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const name = rawName.trim().slice(0, 16);
    if (!name) return { ok: false, error: 'Enter a name first.' };
    const changed = bird.name !== name;
    bird.name = name;
    // v1.9 name-call reaction: the bird hops, turns to the camera, chirps and floats hearts.
    if (changed && (bird.roomId === 'room_1' || bird.roomId === 'room_2' || bird.roomId === 'aviary_1')) {
      this.fx('rename', { birdId, attitude: bird.attitude });
    }
    this.emitChange('rename');
    return { ok: true, message: `Name set to ${name}.` };
  }

  setIdBandColor(birdId: string, hex: string | null): ActionResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (hex !== null && !ID_BAND_COLORS.some((c) => c.hex === hex)) return { ok: false, error: 'Pick one of the free clip-on band colors.' };
    bird.idBandColor = hex;
    this.emitChange('band');
    return { ok: true };
  }

  /** v1.16: send a feather sample for a DNA test. The result arrives after a short wait (real time). */
  dnaTestBird(birdId: string): ActionResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (bird.lifeStage === 'egg') return { ok: false, error: 'Wait until the egg hatches.' };
    if (bird.sexKnown) return { ok: false, error: `${bird.name}'s sex is already known.` };
    const now = this.now();
    if (bird.dnaTestAtMs != null && bird.dnaTestAtMs > now) return { ok: false, error: 'A DNA test is already running for this bird.' };
    const cost = BALANCE.SEX.dnaCostRp;
    if (this.state.rescuePoints < cost) return { ok: false, error: `A DNA test costs ${cost} RP.` };
    if (bird.sex !== 'male' && bird.sex !== 'female') bird.sex = deterministicSex(String(bird.id));
    this.state.rescuePoints -= cost;
    bird.dnaTestAtMs = now + BALANCE.SEX.dnaWaitSec * 1000;
    this.emitChange('dnaTest');
    return { ok: true, message: `Feather sample sent for DNA testing. ${bird.name}'s result is ready in ${Math.round(BALANCE.SEX.dnaWaitSec / 60)} min.` };
  }

  // ---- v1.12 Droppings identification (zero-loss clues + optional bench tray match) ----------

  /** Room whose bowls decide hunger/stress dropping clues for this bird. */
  private droppingRoomFor(bird: Pigeon): RoomState | undefined {
    if (bird.roomId === 'city') return undefined;
    if (String(bird.roomId).startsWith('quarantine_')) {
      return this.state.rooms[(bird.qRoomId ?? bird.homeRoomId ?? this.state.activeRoomId) as RoomZoneId];
    }
    return this.state.rooms[bird.roomId as RoomZoneId];
  }

  /** Resolve (and snapshot when abnormal) a fresh dropping clue for a bird. Sweeping never touches it. */
  private applyDroppingClue(bird: Pigeon, typeId: DroppingTypeId): DroppingSample | null {
    if (isAbnormalDropping(typeId)) {
      const ownCue = bird.ailment !== 'none' && AILMENTS[bird.ailment]?.droppingCue === typeId;
      const hint: AilmentId | null = ownCue
        ? (bird.ailment === 'respiratory_fluffed' ? 'respiratory_infection' : bird.ailment)
        : linkedAilmentForDropping(typeId);
      bird.lastDroppingSample = {
        id: nextUid(this.state, 'drop'),
        birdId: bird.id,
        typeId,
        recordedAtActiveSec: this.state.activeSessionSec,
        inspected: false,
        linkedAilmentHint: hint,
      };
      return bird.lastDroppingSample;
    }
    // A healthier dropping supersedes an old abnormal clue once no ailment cue is active.
    if (bird.lastDroppingSample && isAbnormalDropping(bird.lastDroppingSample.typeId) && bird.ailment === 'none') {
      bird.lastDroppingSample = {
        id: nextUid(this.state, 'drop'),
        birdId: bird.id,
        typeId,
        recordedAtActiveSec: this.state.activeSessionSec,
        inspected: true,
        linkedAilmentHint: null,
      };
    }
    return bird.lastDroppingSample;
  }

  /** Public helper: record the bird's current stylized dropping clue (abnormal clues are saved on the bird). */
  recordDroppingSample(birdId: string): DroppingSample | null {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return null;
    const typeId = droppingTypeForBird(bird, roomDroppingContext(this.droppingRoomFor(bird)), AILMENT_DROPPING_CUES);
    return this.applyDroppingClue(bird, typeId);
  }

  /** The exact stylized DroppingTypeId the Care Bench Tray Magnifier shows for this bird. */
  traySampleTypeForBird(birdId: string): DroppingTypeId {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return 'healthy_firm';
    if (bird.lastDroppingSample && (bird.ailment !== 'none' || isAbnormalDropping(bird.lastDroppingSample.typeId))) {
      return bird.lastDroppingSample.typeId;
    }
    return droppingTypeForBird(bird, roomDroppingContext(this.droppingRoomFor(bird)), AILMENT_DROPPING_CUES);
  }

  /** True when a healthy room bird carries an abnormal dropping clue (shows the roster magnifier dot badge). */
  hasAbnormalDroppingClue(bird: Pigeon): boolean {
    return isAbnormalDropping(bird.lastDroppingSample?.typeId) && (bird.ailment === 'none' || bird.inRoomInfection === true);
  }

  private trayCompareCache = new Map<string, DroppingTypeId[]>();

  /** 3-card Compare Strip for the Tray Magnifier: the true type + 2 seeded distractors (stable per bird intake). */
  getTrayCompareOptions(birdId: string): DroppingTypeId[] {
    const cached = this.trayCompareCache.get(birdId);
    if (cached) return cached;
    const trueType = this.traySampleTypeForBird(birdId);
    const options = trayCompareOptions(trueType, this.rng);
    this.trayCompareCache.set(birdId, options);
    return options;
  }

  /**
   * Care Bench Tray Magnifier match. Wrong pick costs 0 Health, 0 Happiness, 0 RP and returns a gentle hint.
   * Correct match unlocks the dropping card, sets droppingMatchedOnBench and pays +5 XP exactly once.
   */
  matchDroppingOnBench(
    birdId: string,
    pickedTypeId: DroppingTypeId,
  ): ActionResult & { correct?: boolean; xpAwarded?: number; hint?: string; suspected?: AilmentId[]; typeId?: DroppingTypeId } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (!isDroppingTypeId(pickedTypeId)) return { ok: false, error: 'Unknown dropping card.' };
    const trueType = this.traySampleTypeForBird(bird.id);
    if (pickedTypeId !== trueType) {
      const hint = dropMatchHint(trueType);
      return { ok: false, correct: false, hint, error: hint, message: hint };
    }
    if (!this.state.unlockedDroppingGuideIds.includes(trueType)) this.state.unlockedDroppingGuideIds.push(trueType);
    if (bird.lastDroppingSample && bird.lastDroppingSample.typeId === trueType) bird.lastDroppingSample.inspected = true;
    let xpAwarded = 0;
    if (!bird.droppingMatchedOnBench) {
      bird.droppingMatchedOnBench = true;
      xpAwarded = BALANCE.DROPPINGS.matchXp;
      this.grantXp(xpAwarded);
      this.toast(`Tray sample matched: ${DROPPINGS[trueType].label}! +${xpAwarded} XP Diagnostic Bonus`, 'good', '🔍');
    }
    this.emitChange('droppingMatch');
    return { ok: true, correct: true, xpAwarded, suspected: suspectedAilmentsForDropping(trueType), typeId: trueType, message: `${DROPPINGS[trueType].label} matched.` };
  }

  /** Create a floor mess anchored to a bird's current stylized dropping (used by ticks, QA and tests). */
  spawnDroppingMess(birdId: string): ActionResult & { mess?: Mess; sample?: DroppingSample | null; typeId?: DroppingTypeId } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const room = this.activeRoom;
    const typeId = droppingTypeForBird(bird, roomDroppingContext(room), AILMENT_DROPPING_CUES);
    const sample = this.applyDroppingClue(bird, typeId);
    const show = this.state.settings.showFloorDroppings !== false;
    const [tx, ty] = worldToTile(bird.pos[0] + (this.rng() - 0.5) * 0.6, bird.pos[2] + (this.rng() - 0.5) * 0.6);
    // v1.25: a dropping only lands on a clear floor tile the player can see and tap.
    const safe = nearestMessTile(room, clamp(tx, 0, 9), clamp(ty, 1, 9));
    if (!safe) return { ok: false, error: 'No clear floor spot for a dropping right now.', sample, typeId };
    const kind: Mess['kind'] = show ? 'pellet' : (this.rng() < 0.5 ? 'splash' : 'cloudy');
    const mess: Mess = {
      id: nextUid(this.state, 'mess'),
      kind,
      x: safe[0],
      y: safe[1],
      contaminated: false,
      createdAtSec: this.state.activeSessionSec,
      droppingType: kind === 'pellet' ? typeId : undefined,
      birdId: kind === 'pellet' ? bird.id : undefined,
    };
    room.messes.push(mess);
    this.fx('newMess', { kind });
    this.emitChange('mess');
    return { ok: true, mess, sample, typeId };
  }

  /** internal_worms: mandatory diluted white vinegar tray scrub (safe away from birds) + clean rinse. */
  scrubWormTray(birdId: string): ActionResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    bird.trayScrubbed = true;
    const msg = `Tray scrubbed with diluted white vinegar (used away from birds) and rinsed. Worm clue cleared for ${bird.name}!`;
    this.toast(msg, 'good', '🧽');
    this.emitChange('trayScrub');
    return { ok: true, message: msg };
  }

  /** Event-released domestic hydration sip: uses a bottle charge, or the free Clinic Sample sip when broke/out. */
  private useHydrationSip(nowMs: number): { sample: boolean; charge: boolean } {
    if (this.medCharges('glucose_vitamins') > 0) {
      this.state.medCharges.glucose_vitamins -= 1;
      return { sample: false, charge: true };
    }
    if (this.clinicSampleAvailable('glucose_vitamins')) {
      const today = localDayKey(nowMs);
      if (this.state.clinicSampleDay !== today) {
        this.state.clinicSampleDay = today;
        this.state.clinicSampleUses = {};
      }
      this.state.clinicSampleUses.glucose_vitamins = (this.state.clinicSampleUses.glucose_vitamins ?? 0) + 1;
      return { sample: true, charge: false };
    }
    // Broke or out with today's sample used: a free Clinic Sample sip still shaves 15%.
    return { sample: false, charge: false };
  }

  // ---- Care Bench actions ------------------------------------------------------------

  wrongDiagnosis(birdId: string): ActionResult & { healthDelta?: number; happinessDelta?: number } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const hd = BALANCE.BENCH.wrongDiagnosisHealth;
    const happyD = BALANCE.BENCH.wrongDiagnosisHappiness;
    bird.health = clamp(bird.health + hd, 5, 100);
    bird.happiness = clamp(bird.happiness + happyD, 0, 100);
    bird.wrongDiagnosisGuesses = (bird.wrongDiagnosisGuesses ?? 0) + 1;
    this.fx('wiggle', { birdId });
    this.toast(`Not quite! ${bird.name} gives a startled wiggle. Look closely at the tells. (${hd} Health, ${happyD} Happiness)`, 'warn', '🔍');
    this.emitChange('diagnosisWrong');
    return { ok: true, healthDelta: hd, happinessDelta: happyD };
  }

  awardDiagnosisXp(birdId: string): ActionResult & { xpAwarded?: number } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if ((bird.wrongDiagnosisGuesses ?? 0) > 0 || bird.diagnosisXpAwarded) {
      bird.diagnosisXpAwarded = true;
      return { ok: true, xpAwarded: 0 };
    }
    bird.diagnosisXpAwarded = true;
    this.grantXp(BALANCE.XP.diagnosisFirstTry);
    this.toast(`Accurate first-try diagnosis! +${BALANCE.XP.diagnosisFirstTry} XP`, 'good', '🩺');
    this.emitChange('diagnosisRight');
    return { ok: true, xpAwarded: BALANCE.XP.diagnosisFirstTry };
  }

  applyMiniGamePenalty(birdId: string, kind: keyof typeof BALANCE.MINIGAME_PENALTIES): ActionResult & { healthDelta?: number; happinessDelta?: number } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const p = BALANCE.MINIGAME_PENALTIES[kind];
    const hd = 'health' in p ? p.health : 0;
    const hdHappy = 'happiness' in p ? p.happiness : 0;
    bird.health = clamp(bird.health + hd, 5, 100);
    bird.happiness = clamp(bird.happiness + hdHappy, 0, 100);
    this.fx('wiggle', { birdId });
    this.emitChange('penalty');
    return { ok: true, healthDelta: hd, happinessDelta: hdHappy };
  }

  /**
   * Called when the Stage 1-3 bench mini-game is complete AND the player chooses Stage 4 placement.
   * Sets the real-time recovery clock, pays first-completion XP/RP, handles streak draws and quarantine.
   */
  startRecoveryAfterBench(birdId: string, opts: BenchPlacementOptions): StartRecoveryResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (bird.ailment === 'none') return { ok: false, error: 'This bird is already healthy.' };
    if (bird.treatmentStage > 0 || bird.careRewarded) return { ok: false, error: 'Treatment for this case is already underway.' };
    const nowMs = this.now();
    const ailment = bird.ailment;
    // v1.12: captive-bred event releases settle on the room floor only; the optional hydration sip uses
    // a Glucose + Vitamins charge or today's free Clinic Sample sip. Internal worms RP is paid when cured.
    // v1.30: painted event-release birds follow the same floor-only event-release flow after their gentle wash.
    const isEventRelease = ailment === 'event_release_domestic' || ailment === 'event_painted';
    // v1.12: Internal Worms spread through tray droppings and shared bowls. Quarantine is required so a
    // contagious bird can never be placed on the shelter floor with the healthy flock.
    if (ailment === 'internal_worms' && !opts.quarantine) {
      return { ok: false, error: `${bird.name} has Internal Worms, which are contagious. Quarantine is required until the 2-stage Anti-Worm Drops course and tray scrub are done.` };
    }
    if (isEventRelease && opts.sipShave) this.useHydrationSip(nowMs);
    // v1.2: illness cases need the correct medicine before recovery starts. A wrong bottle spends no charge and does no Health harm.
    const neededMed = requiredMedFor(ailment);
    if (ailment === 'open_wound' && !opts.ointmentApplied && !bird.ointmentApplied) {
      return { ok: false, error: 'Swipe Care Ointment over the scrape before wrapping it.' };
    }
    // v1.4: all wild rescues carry feather mites. Treat them with Mite Mist before recovery starts.
    if (bird.needsMiteTreatment && !bird.miteMedGiven) {
      return { ok: false, error: `${bird.name} is a wild rescue and has feather mites. Apply Mite Mist from the Med Cabinet before starting recovery.` };
    }
    if (neededMed) {
      const picked = opts.medId ?? bird.activeMedId ?? null;
      if (!picked) return { ok: false, error: 'Pick the prescribed medicine from the cabinet before starting recovery.' };
      if (picked !== neededMed) return { ok: false, error: 'That medicine does not match this bird’s signs. No harm done — check the cabinet notes and try again.' };
      bird.medId = neededMed;
      bird.activeMedId = neededMed;
    } else {
      bird.medId = null;
      bird.activeMedId = null;
    }
    if (ailment === 'wing_injury' || ailment === 'leg_injury' || ailment === 'open_wound') {
      const pick = opts.wrapStyleId && this.state.ownedWrapStyles.includes(opts.wrapStyleId) ? opts.wrapStyleId : this.state.ownedWrapStyles[0] ?? 'teal_stars';
      bird.wrapStyleId = pick;
    } else {
      bird.wrapStyleId = null;
    }
    bird.sipShave = Boolean(opts.sipShave);
    bird.vitaminBoostApplied = Boolean(opts.sipShave); // the optional Glucose + Vitamins sip is the one-time -15% boost
    bird.pendingTriage = false;
    const base = healDurationMs(ailment, 1);
    // v1.39: the First Play Guide's first patient rests 45 s, so the guided first loop stays short.
    // v1.40: one shared formula (sip shave first, then the guide cap) for store, preview and wait bar.
    const guideRecovery = clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) === 6;
    const duration = recoveryDurationMs(base, { sipShave: bird.sipShave, guideRecovery });
    bird.treatmentStage = 1;
    bird.treatStagesDone = isWaterCourseAilment(ailment) ? 1 : 0;
    bird.lastTreatedAtMs = nowMs;
    bird.readyToUnwrap = false;
    bird.ointmentApplied = false;
    bird.healCompleteAtMs = nowMs + duration;
    bird.admittedAtMs = bird.admittedAtMs ?? nowMs;

    // First-completion rewards (once per case). v1.12: Internal Worms pay 75 RP when cured instead.
    const rp = ailment === 'internal_worms' ? 0 : ailmentRp(ailment);
    this.state.rescuePoints += rp;
    this.state.totalRescues += 1;
    this.state.rescueStreak += 1;
    bird.careRewarded = true;
    const xpResult = this.grantXp(BALANCE.XP.minigameComplete);

    // Placement
    const room = this.activeRoom;
    const placeInQuarantine = Boolean(opts.quarantine) && !isEventRelease;
    let quarantineSlot: string | undefined;
    if (placeInQuarantine) {
      quarantineSlot = String(nextQuarantineRoomId(this.state, this.state.activeRoomId));
      bird.roomId = quarantineSlot as BirdRoomId;
      bird.qRoomId = this.state.activeRoomId;
      bird.homeRoomId = this.state.activeRoomId;
      bird.pos = [0, 0, 0];
      // Slots 0/1 are the 2 physical clear totes; slot 2+ rests on the virtual Quarantine Shelf by the Care Bench.
      bird.quarantineSlot = Math.max(0, Number(quarantineSlot.split('_')[1] ?? 1) - 1);
      bird.qBowl = { isTreated: false, stagesDone: bird.treatmentStage, medId: neededMed, treatStagesDone: bird.treatStagesDone ?? 1, lastTreatedAtMs: nowMs };
    } else {
      bird.roomId = this.state.activeRoomId;
      bird.homeRoomId = this.state.activeRoomId;
      bird.qRoomId = undefined;
      bird.quarantineSlot = null;
      bird.qBowl = null;
      bird.pos = isEventRelease ? [-3.4, 0, -3.0] : [1.2, 0, -1.35];
    }
    bird.inRoomInfection = false;
    bird.trayScrubbed = false;
    bird.outbreakSanitationXpAwarded = false;
    bird.fromOutbreak = false;
    if (isEventRelease) {
      // Quiet-corner settling window in active-play seconds (never ticks while the game is closed).
      bird.settlingUntilActiveSec = this.state.activeSessionSec + BALANCE.EVENT_RELEASE.settleActiveSec;
      if (!this.state.unlockedFieldGuideIds.includes('event_release')) {
        this.state.unlockedFieldGuideIds.push('event_release');
        this.toast('📖 Field Guide unlocked: Why Event Releases Need Rescue', 'good', '📖');
      }
    }
    // v1.27: the Blow-Dart Injury Field Guide card unlocks on the first dart-injury rescue.
    if (ailment === 'blow_dart' && !this.state.unlockedFieldGuideIds.includes('blow_dart')) {
      this.state.unlockedFieldGuideIds.push('blow_dart');
      this.toast('📖 Field Guide unlocked: Blow-Dart Injuries: Human Harm', 'good', '📖');
    }
    // v1.30: the Painted Event-Release Pigeons Field Guide card unlocks on the first painted rescue.
    if (ailment === 'event_painted' && !this.state.unlockedFieldGuideIds.includes('event_painted')) {
      this.state.unlockedFieldGuideIds.push('event_painted');
      this.toast('📖 Field Guide unlocked: Painted Event-Release Pigeons: Human Harm', 'good', '📖');
    }
    // v1.38: new city rescue cases unlock their own Field Guide card on the first rescue.
    const v138Guide = V138_GUIDE_UNLOCKS[ailment];
    if (v138Guide && !this.state.unlockedFieldGuideIds.includes(v138Guide.id)) {
      this.state.unlockedFieldGuideIds.push(v138Guide.id);
      this.toast(`📖 Field Guide unlocked: ${v138Guide.title}`, 'good', '📖');
    }
    // v1.12: snapshot an abnormal tray clue for the Care Bench Tray Magnifier (never erased by sweeping).
    this.applyDroppingClue(bird, droppingTypeForBird(bird, roomDroppingContext(room), AILMENT_DROPPING_CUES));
    if (isContagiousActive(bird)) {
      room.outbreakActive = true;
      room.outbreakHadContagious = true;
    }
    this.advanceOnboarding('benchDone');

    const streakDraw = rollStreakDrawIfDue(this.state, this.rng, nowMs);
    this.recalculateAchievements();
    this.emitChange('treatmentStarted');
    if (streakDraw) {
      this.toast('Rescue streak complete! Enrichment Draw earned.', 'good', '🎁');
      this.emitEvent({ type: 'drawQueued', count: 1 });
    }
    this.toast(
      `${bird.name} started recovery: ${AILMENTS[ailment].name}. ${placeInQuarantine ? 'Cozy in Quarantine' : isEventRelease ? 'Cozy in a quiet floor corner' : 'Resting in the room'}. Next check-in in ${formatDuration(duration)}.`,
      'good',
      '🩹',
    );
    return { ok: true, nextCheckAtMs: bird.healCompleteAtMs ?? undefined, xp: BALANCE.XP.minigameComplete, rp, drawAwarded: Boolean(streakDraw), quarantineSlot };
  }

  /** Final check-in, unwrap and outcome after the recovery timer completes. Called after the unwrap/check mini-game. */
  finalizeBirdCheckIn(birdId: string): ActionResult & { outcome?: ReturnType<typeof rollOutcomeFor>; cleared?: boolean; permanent?: boolean } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const nowMs = this.now();
    if (isWaterCourseAilment(bird.ailment)) return { ok: false, error: 'This bird clears through the timed medicated-water doses, not a final check.' };
    if (!needsFinalCheck(bird, nowMs)) {
      return { ok: false, error: isHealingReadyAt(bird, nowMs) ? finalCheckDurationHint(bird) : 'The recovery timer is not finished yet.' };
    }
    const ailment = bird.ailment;
    const outcome = rollOutcomeFor(bird, this.rng);
    bird.ailment = 'none';
    bird.treatmentStage = 0;
    bird.treatStagesDone = 0;
    bird.healCompleteAtMs = null;
    bird.wrapStyleId = null;
    bird.sipShave = false;
    bird.medId = null;
    bird.activeMedId = null;
    bird.lastTreatedAtMs = null;
    bird.readyToUnwrap = false;
    bird.vitaminBoostApplied = false;
    bird.ointmentApplied = false;
    bird.pendingTriage = false;
    bird.inRoomInfection = false;
    // v1.38 follow-up: a healed contagious case (for example feather mites) is no longer contagious, so Release and adoption open up again.
    bird.isContagious = false;
    bird.qBowl = null;
    bird.quarantineSlot = null;
    bird.lastDroppingSample = null;
    bird.trayScrubbed = false;
    bird.fromOutbreak = false;
    bird.sunflowerBoosted = false;
    bird.health = 100;
    bird.happiness = clamp(bird.happiness + 8, 0, 100);
    this.albumMilestone(bird, 'healed', nowMs);
    if (outcome.permanent && outcome.disabilityType) {
      bird.hasPermanentDisability = true;
      bird.disabilityType = outcome.disabilityType;
    }
    // Leave quarantine for the room floor after a clean final check.
    if (isQuarantined(bird) || bird.roomId === 'city') {
      const home = bird.qRoomId ?? bird.homeRoomId ?? this.state.activeRoomId;
      bird.roomId = home;
      bird.homeRoomId = home;
      bird.qRoomId = undefined;
      bird.pos = [1.3, 0, -1.25];
    }
    this.advanceOnboarding('finalCheck');
    this.recalculateAchievements();
    this.emitChange('finalCheck');
    this.fx(outcome.permanent ? 'hearts' : 'confetti', { birdId });
    this.toast(`${bird.name}: ${outcome.label}. ${outcome.message}`, outcome.permanent ? 'info' : 'good', outcome.permanent ? '🏡' : '✨');
    if (bird.roomId === 'room_1' || bird.roomId === 'room_2') bird.settlingUntilMs = this.now() + BALANCE.SETTLING_MS;
    return { ok: true, outcome, cleared: true, permanent: outcome.permanent, message: outcome.message };
  }

  /** Canker treated-water check-in (stage 2 and 3). Requires the wall-clock check-in timer to have elapsed. */
  performCankerCheckIn(birdId: string): ActionResult & { cleared?: boolean; stage?: number; rp?: number; outbreakXp?: number } {
    const prior = this.state.birds.find((b) => b.id === birdId);
    const wasWorms = prior?.ailment === 'internal_worms';
    const priorInRoom = prior?.inRoomInfection === true;
    const trayScrubbed = prior?.trayScrubbed === true;
    const fromOutbreak = prior?.fromOutbreak === true;
    const res = runCankerCheckIn(this.state, birdId, this.now());
    if (!res.ok) return { ok: false, error: res.message };
    let rpAwarded = 0;
    let outbreakXpAwarded = 0;
    if (res.cleared) {
      // Resolve the outbreak immediately if this was the last infected bird and bowls are clean.
      const events = tickContagion(this.state, this.state.activeRoomId, 0.001, true, this.rng);
      const outbreakClearedNow = events.some((ev) => ev.type === 'outbreakCleared');
      if (events.length) this.handleContagionEvents(events);
      const bird = this.state.birds.find((b) => b.id === birdId);
      if (bird) {
        // v1.38 follow-up: a cleared water-course bird earns its Recovered album sticker, a confetti pop and the final-check guide step, like a final check-in.
        this.albumMilestone(bird, 'healed', this.now());
        this.fx('confetti', { birdId: bird.id });
        this.advanceOnboarding('finalCheck');
      }
      if (wasWorms && bird) {
        // v1.12: Internal Worms pays 75 RP when cured.
        rpAwarded = BALANCE.WORMS.rp;
        this.state.rescuePoints += rpAwarded;
        // +50 XP outbreak sanitation bonus once cleared (skip if the outbreak-cleared event just paid it).
        if (!outbreakClearedNow && !bird.outbreakSanitationXpAwarded && (priorInRoom || fromOutbreak || trayScrubbed)) {
          bird.outbreakSanitationXpAwarded = true;
          this.grantXp(BALANCE.WORMS.outbreakXp);
          outbreakXpAwarded = BALANCE.WORMS.outbreakXp;
          this.toast(`Outbreak sanitation bonus! +${BALANCE.WORMS.outbreakXp} XP`, 'good', '✨');
        }
      }
    }
    this.recalculateAchievements();
    this.emitChange('cankerCheckIn');
    const msg = res.cleared && wasWorms
      ? `${res.message} +${rpAwarded} RP${outbreakXpAwarded ? `, +${outbreakXpAwarded} XP` : ''}`
      : res.message;
    this.toast(msg, res.cleared ? 'good' : 'info', res.cleared ? '💧' : '🥣');
    return { ok: true, cleared: res.cleared, stage: res.stage, rp: rpAwarded || undefined, outbreakXp: outbreakXpAwarded || undefined, message: msg };
  }

  /** Move a cleared bird out of quarantine onto its home room floor. */
  releaseFromQuarantine(birdId: string): ActionResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (!isQuarantined(bird)) return { ok: false, error: 'This bird is not in quarantine.' };
    if (isContagiousActive(bird)) return { ok: false, error: 'Finish the water course before leaving quarantine.' };
    const home = bird.qRoomId ?? bird.homeRoomId ?? this.state.activeRoomId;
    bird.roomId = home;
    bird.homeRoomId = home;
    bird.qRoomId = undefined;
    bird.quarantineSlot = null;
    bird.qBowl = null;
    bird.inRoomInfection = false;
    bird.pos = [1.2 + this.rng() * 1.5, 0, -1.1 - this.rng() * 0.8];
    this.toast(`${bird.name} is back on the Rescue Room floor, healthy and cozy!`, 'good', '🏡');
    this.emitChange('unquarantine');
    return { ok: true };
  }

  /**
   * Fast in-room outbreak re-triage: healthy birds infected inside the Rescue Room skip the full
   * Weigh/Diagnosis bench. One tap moves them to a quarantine tote (or the virtual Quarantine Shelf)
   * and starts their treated-water course right away.
   */
  isolateInfectedBird(birdId: string): ActionResult {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (!bird.inRoomInfection) return { ok: false, error: 'This bird does not need fast isolation.' };
    if (!isWaterCourseAilment(bird.ailment) || !bird.isContagious) return { ok: false, error: 'Only an active in-room contagious illness can be fast-isolated.' };
    const roomId = bird.homeRoomId ?? this.state.activeRoomId;
    const room = this.state.rooms[roomId] ?? this.activeRoom;
    const qId = String(nextQuarantineRoomId(this.state, room.id));
    bird.roomId = qId as BirdRoomId;
    bird.qRoomId = room.id;
    bird.homeRoomId = room.id;
    bird.quarantineSlot = Math.max(0, Number(qId.split('_')[1] ?? 1) - 1);
    bird.pos = [0, 0, 0];
    bird.pendingTriage = false;
    bird.inRoomInfection = false;
    bird.treatmentStage = 1;
    bird.treatStagesDone = 1;
    bird.careRewarded = true;
    // Fast re-triage auto-targets the source illness's correct medicine.
    bird.medId = medForAilment(bird.ailment);
    bird.activeMedId = bird.medId;
    bird.lastTreatedAtMs = this.now();
    const base = healDurationMs(bird.ailment);
    bird.healCompleteAtMs = this.now() + Math.round(base * (bird.sipShave ? 1 - BALANCE.BENCH.glucoseShavePct : 1));
    const stages = waterCourseStages(bird.ailment);
    bird.qBowl = { isTreated: true, stagesDone: 1, medId: bird.medId, treatStagesDone: 1, lastTreatedAtMs: this.now() };
    bird.trayScrubbed = false;
    bird.outbreakSanitationXpAwarded = false;
    bird.fromOutbreak = true;
    room.outbreakActive = true;
    room.outbreakHadContagious = true;
    this.toast(`${bird.name} isolated in a cozy tote. Medicated-water course started (stage 1/${stages}).`, 'good', '🧺');
    this.fx('hearts', { birdId: bird.id });
    this.emitChange('treatmentStarted');
    return { ok: true, message: `${bird.name} is isolated. Next treated-water check-in is timed.` };
  }

  swapEggForFegg(nestId: string): ActionResult {
    const res = geneticsSwapEgg(this.state, nestId, this.now());
    if (!res.ok) return { ok: false, error: res.message };
    this.toast(res.message, 'good', '🥚');
    this.fx('sparkle', {});
    this.emitChange('fegg');
    return { ok: true, message: res.message };
  }

  /** Open a Mystery Rescue Crate that landed by the door. Adds a permanent fancy Sanctuary Resident if the room has room. */
  openMysteryCrate(crateId: string): ActionResult & { birdId?: string } {
    const idx = this.state.pendingCrates.findIndex((c) => c.id === crateId);
    if (idx < 0) return { ok: false, error: 'Crate not found. It may already be open.' };
    const crate = this.state.pendingCrates[idx];
    const morph = crateMorph(crate.itemId);
    if (!morph) return { ok: false, error: 'Unknown crate contents.' };
    const roomId = crate.roomId ?? this.state.activeRoomId;
    if (roomBirdCount(this.state, roomId) >= roomCapacity(this.state, roomId)) {
      return { ok: false, error: `${roomFullMessage(this.state, roomId)} Make room before opening this crate.` };
    }
    this.state.pendingCrates.splice(idx, 1);
    const bird = createBird(
      this.state,
      {
        roomId,
        homeRoomId: roomId,
        origin: 'mystery_crate',
        morph,
        ailment: 'none',
        health: 100,
        happiness: 86,
        trust: 22,
        pos: [2.9, 0, -2.8],
        idBandColor: null,
        hasRescueLegBand: true,
        careRewarded: true,
      },
      this.rng,
    );
    this.state.birds.push(bird);
    this.toast(`Mystery Rescue Crate opened! Welcome, ${bird.name} the ${CATALOG_MORPH_NAME(morph)}. A Sanctuary Resident forever.`, 'good', '🎁');
    this.fx('confetti', { birdId: bird.id });
    this.emitChange('crateOpened');
    return { ok: true, birdId: bird.id, message: `${bird.name} joined the sanctuary!` };
  }

  // ---- City scouting ---------------------------------------------------------------

  /** Unlock a Wave 2 city zone with Rescue Points. */
  unlockCityZone(zoneId: CityZoneId): ActionResult {
    if (!isCityZoneId(zoneId) || zoneId === 'park_plaza') return { ok: false, error: 'Unknown city zone.' };
    if (this.state.unlockedCityZones.includes(zoneId)) return { ok: false, error: 'That city zone is already unlocked.' };
    const def = cityZoneDef(zoneId);
    if (!this.godMode && this.state.rescuePoints < def.unlockRp) return { ok: false, error: `You need ${def.unlockRp} RP to unlock ${def.name}.` };
    if (!this.godMode) this.state.rescuePoints -= def.unlockRp;
    this.state.unlockedCityZones.push(zoneId);
    this.toast(`${def.emoji} ${def.name} unlocked! Pick it at the Front Door.`, 'good', def.emoji);
    this.emitChange('unlockZone');
    return { ok: true, message: `${def.name} unlocked!` };
  }

  /**
   * v1.49: First Play Guide step 3 needs bait. If the pantry is empty (an old or odd save),
   * give one Basic Seed Mix so the scouting trip can always start.
   */
  ensureGuideScoutBait(): boolean {
    if (clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) !== 3) return false;
    if (PLAYABLE_FOOD_IDS.some((id) => (this.state.pantry[id] ?? 0) > 0)) return false;
    addFood(this.state, 'basic_seed', 1);
    this.toast('Guide gift: +1 Basic Seed Mix so you can visit Park Plaza.', 'good', '🌾');
    this.emitChange('pantry');
    return true;
  }

  startCityTrip(food: FoodId, zoneId: CityZoneId = 'park_plaza'): ActionResult {
    if (this.state.city) return { ok: false, error: 'You are already out scouting.' };
    if (!PLAYABLE_FOOD_IDS.includes(food)) return { ok: false, error: 'Unknown food.' };
    if (!isCityZoneId(zoneId)) return { ok: false, error: 'Unknown city zone.' };
    if (!this.godMode && !this.state.unlockedCityZones.includes(zoneId)) return { ok: false, error: `${cityZoneDef(zoneId).name} is locked. Unlock it first.` };
    if ((this.state.pantry[food] ?? 0) <= 0) return { ok: false, error: `No ${FOODS[food].name} in the pantry. Buy some in the Store first.` };
    // Clean stale city birds if a prior session ended strangely.
    this.state.birds = this.state.birds.filter((b) => b.roomId !== 'city');
    this.state.loadoutFood = food;
    const city: CitySession = {
      zoneId,
      selectedFood: food,
      carrier: [],
      thrownCount: 0,
      piles: [],
      scannedHealthyIds: [],
      alumniWaveAwarded: false,
      alumniBirdId: null,
      breadPile: null,
      breadTipShown: false,
      observationBonusAwarded: false,
      retryLedgeByBird: {},
      tripStamp: this.now(),
    };
    this.state.city = city;
    this.generateCityBirds(food);
    this.advanceOnboarding('city');
    this.fx('whoosh');
    this.bumpDailyGoal('scout');
    this.emitChange('cityEntered');
    return { ok: true };
  }

  private spawnAmbientPos(used: Set<string>): [number, number, number] {
    for (let attempt = 0; attempt < 20; attempt++) {
      const spot = CITY_AMBIENT_SPOTS[Math.floor(this.rng() * CITY_AMBIENT_SPOTS.length)];
      const key = `${spot[0].toFixed(1)},${spot[2].toFixed(1)}`;
      if (used.has(key)) continue;
      used.add(key);
      return [spot[0] + (this.rng() - 0.5) * 0.8, 0, spot[2] + (this.rng() - 0.5) * 0.7];
    }
    return [(this.rng() - 0.5) * 9, 0, (this.rng() - 0.5) * 5 + 1];
  }

  /** City bird ailment table. Wave 2 adds fluffed, PMV wobble and cat-bite puncture cases; zones bias the odds. */
  private rollCityAilment(profile: BaitProfile, zoneId: CityZoneId = 'park_plaza'): AilmentId {
    if (profile === 'fancy') return 'banded_lost';
    const zone = cityZoneDef(zoneId);
    let table: Array<[AilmentId, number]>;
    if (profile === 'weak') {
      // Sunflower Hearts call weak, hungry, fluffed-up birds. v1.38 adds the new rescue cases.
      table = [['none', 0.05], ['respiratory_infection', 0.3], ['stringfoot', 0.14], ['wing_injury', 0.1], ['leg_injury', 0.08], ['open_wound', 0.06], ['canker', 0.04], ['coccidiosis', 0.05], ['sour_crop', 0.05], ['feather_mites', 0.03], ['pmv_wobble', 0.05], ['puncture_vet', 0.1], ['blow_dart', 0.03], ['crop_blockage', 0.05], ['hawk_attack', 0.03], ['partial_blind', 0.025], ['blind', 0.015], ['hit_by_car', 0.02], ['bullied_scalp', 0.03]];
    } else if (profile === 'shy') {
      table = [['none', 0.42], ['stringfoot', 0.3], ['leg_injury', 0.14], ['wing_injury', 0.14], ['blow_dart', 0.02], ['bullied_scalp', 0.06], ['partial_blind', 0.03], ['blind', 0.015], ['hawk_attack', 0.02], ['crop_blockage', 0.02]];
    } else if (profile === 'bold_rare') {
      table = [['none', 0.4], ['wing_injury', 0.2], ['stringfoot', 0.15], ['leg_injury', 0.12], ['canker', 0.08], ['puncture_vet', 0.05], ['blow_dart', 0.04], ['hawk_attack', 0.04], ['hit_by_car', 0.035], ['partial_blind', 0.02], ['crop_blockage', 0.02], ['bullied_scalp', 0.015]];
    } else {
      // standard: Wave 1 cases dominate; small chances of a fluffed, punctured, dart-injured or v1.38 rescue bird.
      table = [['none', 0.36], ['stringfoot', 0.24], ['wing_injury', 0.16], ['leg_injury', 0.1], ['open_wound', 0.05], ['canker', 0.05], ['respiratory_infection', 0.03], ['sour_crop', 0.01], ['blow_dart', 0.05], ['crop_blockage', 0.03], ['hit_by_car', 0.02], ['hawk_attack', 0.02], ['bullied_scalp', 0.025], ['partial_blind', 0.015], ['blind', 0.01]];
    }
    const mult = (a: AilmentId): number => {
      if (a === 'stringfoot') return zone.spawn.stringfootMult;
      if (a === 'respiratory_infection' || a === 'respiratory_fluffed') return zone.spawn.fluffedMult;
      if (a === 'coccidiosis') return 1.1;
      if (a === 'puncture_vet') return zone.spawn.punctureMult;
      // v1.38: zones with more tourist bread (Train Station) bring more crop-blockage cases.
      if (a === 'crop_blockage') return zone.spawn.breadChanceMult;
      return 1;
    };
    const total = table.reduce((sum, [a, p]) => sum + p * mult(a), 0);
    let roll = this.rng() * total;
    for (const [a, p] of table) {
      roll -= p * mult(a);
      if (roll < 0) return a;
    }
    return 'none';
  }

  private addWildCityBird(profile: BaitProfile, ailment: AilmentId, pos: [number, number, number]): Pigeon {
    let morph: MorphId;
    let attitude: Pigeon['attitude'] | undefined;
    const accentRoll = this.rng() < 0.08 ? pickRandom(WILD_ACCENT_MORPHS, this.rng) : null; // Wave 2 wild morph accents
    // v1.4 sightings: 1% Golden-Winged, 0.5% Mosaic Chimera, 0.5% Harlequin, then a 4% rare-morph window.
    // The Ice Pigeon is a Winter Plaza native, so it stays out of warm-zone flocks.
    const sightRoll = this.rng();
    if (sightRoll < 0.01) morph = 'golden_winged';
    else if (sightRoll < 0.015) morph = 'mosaic';
    else if (sightRoll < 0.02) morph = 'harlequin';
    else if (sightRoll < 0.06) morph = pickRandom(RARE_WILD_MORPHS, this.rng);
    else if (profile === 'bold_rare') {
      morph = accentRoll ?? (this.rng() < 0.55 ? pickRandom(['red_bar', 'grizzle', 'pied', 'ash_red', 'solid_white'] as MorphId[], this.rng) : pickRandom(COMMON_MORPHS, this.rng));
      attitude = this.rng() < 0.55 ? 'bold' : pickRandom(['sassy', 'goofy', 'bold', 'chill'] as const, this.rng);
    } else if (profile === 'shy') {
      morph = accentRoll ?? pickRandom(['blue_bar', 'checker', 't_pattern', 'ash_red', 'blue_bar'] as MorphId[], this.rng);
      attitude = this.rng() < 0.6 ? 'shy' : 'chill';
    } else if (profile === 'weak') {
      morph = accentRoll ?? pickRandom(['blue_bar', 'checker', 't_pattern', 'grizzle', 'solid_white'] as MorphId[], this.rng);
      attitude = this.rng() < 0.5 ? 'shy' : 'chill';
    } else {
      morph = accentRoll ?? pickRandom(['blue_bar', 'checker', 't_pattern', 'blue_bar', 'grizzle', 'pied'] as MorphId[], this.rng);
    }
    const bird = createBird(
      this.state,
      {
        roomId: 'city',
        origin: 'wild',
        morph,
        attitude,
        ailment,
        baitProfile: profile,
        pos,
        lifeStage: 'adult',
        // Pinned intake stats: High-Care (Happiness 75+ AND Trust 40+) always takes real care time.
        health: ailment === 'none' ? BALANCE.INTAKE.healthMin + Math.floor(this.rng() * (BALANCE.INTAKE.healthMax - BALANCE.INTAKE.healthMin + 1)) : undefined,
        happiness: BALANCE.INTAKE.happinessMin + Math.floor(this.rng() * (BALANCE.INTAKE.happinessMax - BALANCE.INTAKE.happinessMin + 1)),
        trust: BALANCE.INTAKE.trustMin + Math.floor(this.rng() * (BALANCE.INTAKE.trustMax - BALANCE.INTAKE.trustMin + 1)),
        idBandColor: this.rng() < 0.55 ? pickRandom(ID_BAND_COLORS, this.rng).hex : null,
      },
      this.rng,
    );
    bird.baitProfile = profile;
    bird.needsMiteTreatment = true; // v1.4: every wild city bird carries feather mites
    // v1.51: hawk attacks always arrive severe; wing, leg and stringfoot cases about 1 in 6.
    bird.intakeSeverity = intakeSeverityFor(bird.ailment, bird.id);
    this.state.birds.push(bird);
    return bird;
  }

  private addFancyCityBird(pos: [number, number, number]): Pigeon {
    const morph = pickRandom(FANCY_MORPHS, this.rng);
    const bird = createBird(
      this.state,
      {
        roomId: 'city',
        origin: 'banded_domestic',
        morph,
        ailment: 'banded_lost',
        baitProfile: 'fancy',
        pos,
        lifeStage: 'adult',
        idBandColor: null,
        hasRescueLegBand: true,
        health: 90,
        happiness: 70 + Math.floor(this.rng() * 10),
        trust: 22,
      },
      this.rng,
    );
    bird.baitProfile = 'fancy';
    this.state.birds.push(bird);
    return bird;
  }

  /**
   * v1.4: lost banded domestics (Homing Pigeon, Release Dove, Giant Runt, Birmingham Roller).
   * They carry a stamped ankle band and are always permanent sanctuary residents.
   */
  private addBandedDomesticCityBird(pos: [number, number, number]): Pigeon {
    const morph = pickRandom(BANDED_DOMESTIC_MORPHS, this.rng);
    const bird = createBird(
      this.state,
      {
        roomId: 'city',
        origin: 'banded_domestic',
        morph,
        ailment: 'banded_lost',
        baitProfile: 'fancy',
        pos,
        lifeStage: 'adult',
        idBandColor: null,
        hasRescueLegBand: true,
        health: 88,
        happiness: 68 + Math.floor(this.rng() * 10),
        trust: 26,
      },
      this.rng,
    );
    bird.baitProfile = 'fancy';
    this.state.birds.push(bird);
    return bird;
  }

  /**
   * v1.12: captive-bred event-released domestic. Tame and puzzled, may wear a plain band or none,
   * never scatters (noScatter) and always becomes a permanent Sanctuary Resident.
   */
  private addEventReleaseCityBird(pos: [number, number, number], opts: { forcePainted?: boolean } = {}): Pigeon {
    // v1.30: half of event-release encounters arrive painted bright pink or blue for a reveal or display.
    // A high roll (0.55+) marks a painted bird, so the existing constant-0 helper still returns a classic bird.
    // v1.33: the first painted-bird introduction forces paint so the case can always be found in normal play.
    const painted = opts.forcePainted === true || this.rng() >= 1 - BALANCE.EVENT_RELEASE.paintChance;
    const paintColor: EventPaintColor | null = painted ? (this.rng() < 0.5 ? 'pink' : 'blue') : null;
    const banded = rollEventReleaseBand(this.rng);
    const hungry = this.rng() < 0.75;
    const morph = rollEventReleaseMorph(this.rng);
    const bird = createBird(
      this.state,
      {
        roomId: 'city',
        origin: 'event_release',
        morph,
        attitude: 'chill',
        ailment: painted ? 'event_painted' : 'event_release_domestic',
        baitProfile: 'standard',
        pos,
        lifeStage: 'adult',
        weightGrams: rollEventReleaseWeight(this.rng, hungry),
        idBandColor: null,
        hasRescueLegBand: banded,
        isBandPresent: banded,
        noScatter: EVENT_RELEASE_NO_SCATTER,
        paintColor,
        health: painted ? 74 + Math.floor(this.rng() * 6) : hungry ? 70 + Math.floor(this.rng() * 8) : 80 + Math.floor(this.rng() * 6),
        happiness: 50 + Math.floor(this.rng() * 12),
        trust: 38 + Math.floor(this.rng() * 14),
        favFood: 'basic_seed',
      },
      this.rng,
    );
    bird.baitProfile = 'standard';
    bird.noScatter = EVENT_RELEASE_NO_SCATTER;
    bird.isBandPresent = banded;
    bird.hasRescueLegBand = banded;
    if (!banded) bird.bandCode = undefined;
    this.state.birds.push(bird);
    return bird;
  }

  private generateCityBirds(food: FoodId): void {
    const city = this.state.city;
    if (!city) return;
    const usedSpots = new Set<string>();
    const firstTrip = !this.state.firstTripDone;

    if (firstTrip) {
      // One unmistakable Stringfoot bird directly beside the fountain curb.
      const chosenProfile = baitProfileForFood(food);
      const special = createBird(
        this.state,
        {
          roomId: 'city',
          origin: 'wild',
          morph: 'blue_bar',
          attitude: 'chill',
          favFood: food,
          favActivity: 'hideout',
          ailment: 'stringfoot',
          baitProfile: chosenProfile,
          pos: [...FIRST_TRIP_STRINGFOOT_POS] as [number, number, number],
          lifeStage: 'adult',
          idBandColor: '#ffd23f',
          // Same pinned intake band as every wild city bird: High-Care always takes real care time.
          happiness: BALANCE.INTAKE.happinessMin + Math.floor(this.rng() * (BALANCE.INTAKE.happinessMax - BALANCE.INTAKE.happinessMin + 1)),
          trust: BALANCE.INTAKE.trustMin + Math.floor(this.rng() * (BALANCE.INTAKE.trustMax - BALANCE.INTAKE.trustMin + 1)),
        },
        this.rng,
      );
      special.baitProfile = chosenProfile;
      special.name = 'Crumb';
      special.needsMiteTreatment = true; // v1.4: wild rescues carry feather mites
      this.state.birds.push(special);
      // Four healthy flockmates so scanning at least 3 healthy birds is possible on trip one.
      const profiles: BaitProfile[] = ['standard', 'standard', 'shy', 'bold_rare'];
      for (const profile of profiles) {
        this.addWildCityBird(profile, 'none', this.spawnAmbientPos(usedSpots));
      }
      return;
    }

    // v1.50: guided entry. When the guide (re)enters at the scouting step on a save that already
    // finished Trip 1, add one clear Stringfoot patient for the guided rescue loop.
    if (clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) === 3) {
      const guideBird = this.addWildCityBird(baitProfileForFood(food), 'stringfoot', this.spawnAmbientPos(usedSpots));
      guideBird.intakeSeverity = 'mild'; // the guided rescue patient always heals straight so Step 8 release never stalls
    }

    // Subsequent trips are fully random; calm all-healthy flocks are possible.
    const zone = cityZoneDef(city.zoneId);
    const weights: Record<string, number> = {
      standard: 3.2,
      shy: 1.2,
      bold_rare: 1.2,
      fancy: 0.35 * zone.spawn.domesticMult,
      weak: 0,
    };
    if (food === 'safflower') { weights.shy = 4.2; weights.fancy = 0.15 * zone.spawn.domesticMult; }
    else if (food === 'peanuts') { weights.bold_rare = 3.8; weights.fancy = 0.55 * zone.spawn.domesticMult; }
    else if (food === 'maple_peas') { weights.fancy = 3.6 * zone.spawn.domesticMult; weights.bold_rare = 0.8; weights.standard = 1.6; }
    else if (food === 'sunflower_hearts') { weights.weak = 4.4; weights.standard = 1.4; weights.shy = 0.8; weights.fancy = 0.2 * zone.spawn.domesticMult; }
    else if (food === 'pigeon_grit') { weights.standard = 4.0; weights.weak = 0.3; weights.shy = 1.0; }
    else { weights.standard = 4.6; weights.shy = 1.4; }
    // Zone favourites: a zone's favourite bait adds extra weak/fluffed birds.
    if (zone.spawn.favours.includes(food)) weights.weak = (weights.weak ?? 0) + 1.3;

    const count = 5 + Math.floor(this.rng() * 3); // 5..7
    const profiles: BaitProfile[] = [];
    let fancyCount = 0;
    let pickedShy = 0;
    let pickedBold = 0;
    let pickedWeak = 0;
    for (let i = 0; i < count; i++) {
      const total = Object.values(weights).reduce((s, n) => s + n, 0);
      let roll = this.rng() * total;
      let chosen: BaitProfile = 'standard';
      for (const [key, w] of Object.entries(weights)) {
        roll -= w;
        if (roll < 0) { chosen = key as BaitProfile; break; }
      }
      profiles.push(chosen);
      if (chosen === 'fancy') fancyCount++;
      if (chosen === 'shy') pickedShy++;
      if (chosen === 'bold_rare') pickedBold++;
      if (chosen === 'weak') pickedWeak++;
    }
    // Food attraction guarantees: maple peas always calls at least one banded fancy; safflower at least one shy; peanuts at least one bold.
    if (food === 'maple_peas' && fancyCount === 0) profiles[profiles.length - 1] = 'fancy';
    if (food === 'safflower' && pickedShy === 0) profiles[0] = 'shy';
    if (food === 'peanuts' && pickedBold === 0) profiles[0] = 'bold_rare';
    // Sunflower Hearts (or a zone's favourite bait) always calls at least one weak / fluffed-up bird.
    if ((food === 'sunflower_hearts' || zone.spawn.favours.includes(food)) && pickedWeak === 0) profiles[0] = 'weak';

    // v1.4: one lost banded domestic can join a trip (about 22% per trip, scaled by zone domestic rate).
    // Maple Peas also calls one, matching its "banded fancy" lure promise.
    const bandedChance = 0.22 * zone.spawn.domesticMult;
    let bandedPending = this.rng() < bandedChance;
    if (food === 'maple_peas') bandedPending = true;

    const highSpots = [...CITY_HIGH_LEDGE_SPOTS];
    let highIdx = 0;
    for (const profile of profiles) {
      if (profile === 'fancy') {
        const spot = highSpots[highIdx % highSpots.length] ?? CITY_HIGH_LEDGE_SPOTS[0];
        highIdx++;
        this.addFancyCityBird([spot[0] + (this.rng() - 0.5) * 0.15, spot[1], spot[2] + (this.rng() - 0.5) * 0.15]);
      } else if (profile === 'standard' && bandedPending) {
        bandedPending = false;
        this.addBandedDomesticCityBird(this.spawnAmbientPos(usedSpots));
      } else {
        const ailment = this.rollCityAilment(profile, city.zoneId);
        const pos = this.spawnAmbientPos(usedSpots);
        const bird = this.addWildCityBird(profile, ailment, pos);
        if (profile === 'bold_rare') bird.weightGrams = Math.max(bird.weightGrams, 385);
      }
    }

    // v1.12: calm occasional Park Plaza encounter with a captive-bred event-released domestic.
    // Never Trip 1; only when the player has room or carrier space; ~8-12% eligible intake roll.
    const carrierSpace = (this.state.city?.carrier.length ?? 0) < this.getCarrierCapacity();
    const roomSpace = roomBirdCount(this.state, this.state.activeRoomId) < roomCapacity(this.state, this.state.activeRoomId);
    const hasSpace = roomSpace || carrierSpace;
    const rolledEvent = rollEventReleaseSpawn({ zoneId: city.zoneId, firstTrip: false, hasSpace, rng: this.rng });
    // v1.33: painted event-release introduction. Until the player has rescued a painted bird (its Field
    // Guide card is still locked) and none is already waiting in the sanctuary, the first eligible Park
    // Plaza trip after Trip 1 brings a painted event bird when the normal roll misses. After that first
    // painted rescue, the usual 8-12% encounter roll with 50% painted applies again.
    const introPainted = !rolledEvent
      && city.zoneId === 'park_plaza'
      && hasSpace
      && !this.state.unlockedFieldGuideIds.includes('event_painted')
      && !this.state.birds.some((b) => b.ailment === 'event_painted');
    if (rolledEvent || introPainted) {
      this.addEventReleaseCityBird(this.spawnAmbientPos(usedSpots), { forcePainted: introPainted });
    }

    // Alumni revisit: occasionally spawn a released wild bird as a healthy ambient visitor.
    if (this.state.releasedAlumni.length > 0 && this.rng() < BALANCE.ALUMNI_SPAWN_CHANCE) {
      const entry = pickRandom(this.state.releasedAlumni, this.rng);
      const spot = [-2.6, 0, 1.9] as [number, number, number];
      const alumni = createBird(
        this.state,
        {
          roomId: 'city',
          origin: 'wild',
          morph: entry.morph,
          name: entry.name,
          ailment: 'none',
          health: 100,
          happiness: 100,
          trust: 90,
          isAlumni: true,
          baitProfile: 'standard',
          pos: [spot[0] + (this.rng() - 0.5) * 0.6, 0, spot[2] + (this.rng() - 0.5) * 0.5],
          lifeStage: 'adult',
        },
        this.rng,
      );
      alumni.isAlumni = true;
      alumni.inCarrier = false;
      this.state.birds.push(alumni);
      city.alumniBirdId = alumni.id;
    }
  }

  /** Drag-to-aim scatter. Seeds deduct ONLY here, when thrown. Unthrown bait stays in the pantry. */
  throwFood(x: number, z: number, spreadRadius: number): ActionResult & { pile?: CityPile; breadDropped?: boolean } {
    const city = this.state.city;
    if (!city) return { ok: false, error: 'Enter the Park Plaza first.' };
    const food = city.selectedFood;
    if ((this.state.pantry[food] ?? 0) <= 0) {
      return { ok: false, error: `Out of ${FOODS[food].name}. Head home or top up in the Store.` };
    }
    this.state.pantry[food] -= 1;
    city.thrownCount += 1;
    const cx = clamp(x, CITY_BOUNDS.minX, CITY_BOUNDS.maxX);
    const cz = clamp(z, CITY_BOUNDS.minZ, CITY_BOUNDS.maxZ);
    const radius = clamp(spreadRadius, 0.38, 3.0);
    const pile: CityPile = {
      id: nextUid(this.state, 'pile'),
      x: cx,
      z: cz,
      radius,
      food,
      expiresSec: null,
      createdAtSec: this.state.activeSessionSec,
    };
    city.piles.push(pile);
    if (city.piles.length > 4) city.piles.shift();

    let breadDropped = false;
    const breadChance = Math.min(0.85, BALANCE.BREAD_HAZARD_CHANCE * cityZoneDef(city.zoneId).spawn.breadChanceMult);
    if (!city.breadTipShown && this.state.firstTripDone && city.thrownCount >= 1 && this.rng() < breadChance) {
      breadDropped = true;
      // Drop bread away from the player's pile, inside the plaza.
      let bx = cx + (cx < 0 ? 3.2 : -3.2);
      let bz = cz + (cz < 0 ? 1.8 : -1.8);
      bx = clamp(bx, CITY_BOUNDS.minX + 0.8, CITY_BOUNDS.maxX - 0.8);
      bz = clamp(bz, CITY_BOUNDS.minZ + 0.8, CITY_BOUNDS.maxZ - 0.8);
      city.breadPile = { x: bx, z: bz, radius: 0.95, expiresSec: BALANCE.BREAD_LIFETIME_SEC };
      city.breadTipShown = true;
      this.emitEvent({ type: 'breadTip' });
      this.toast('A tourist dropped bread crumbs! A dense crowd is forming and hiding injury tells.', 'warn', '🍞');
    }
    this.fx('scatter', { x: cx, z: cz, radius });
    this.emitChange('throw');
    if ((this.state.pantry[food] ?? 0) === 0) {
      this.toast(`That was the last of your ${FOODS[food].shortName}. Head home or buy more in the Store.`, 'info', '🌾');
    }
    return { ok: true, pile, breadDropped };
  }

  /** Healthy scan from the close-up capture card, without catching the bird. */
  scanHealthyBird(birdId: string): ActionResult & { count?: number } {
    const city = this.state.city;
    if (!city) return { ok: false, error: 'You are not in the city.' };
    const bird = this.state.birds.find((b) => b.id === birdId && b.roomId === 'city');
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if (bird.ailment !== 'none' || bird.isContagious) {
      return { ok: false, error: `${bird.name} has a visible tell and needs gentle rescue, not just an observation.` };
    }
    if (!city.scannedHealthyIds.includes(bird.id)) {
      city.scannedHealthyIds.push(bird.id);
      const n = city.scannedHealthyIds.length;
      this.toast(`Healthy scan noted: ${bird.name} (${Math.min(n, BALANCE.OBSERVATION_HEALTHY_SCANS)}/${BALANCE.OBSERVATION_HEALTHY_SCANS}). Observation Walk pays +${BALANCE.OBSERVATION_XP} XP when you head home.`, 'good', '🔎');
    }
    this.fx('scan', { birdId });
    this.emitChange('scan');
    return { ok: true, count: city.scannedHealthyIds.length };
  }

  /**
   * Apply the shrinking-ring towel capture result in the city.
   *  - Healthy bird on a successful drop: auto-release "All Clear! Back to the flock", zero reward.
   *  - Missed sick/injured bird: hops to one of the 3 raised retry ledges.
   *  - Full carrier: returns carrier_full; call again with replaceBirdId to swap.
   */
  finishCityCapture(birdId: string, success: boolean, replaceBirdId?: string): FinishCaptureResult {
    const city = this.state.city;
    if (!city) return { ok: false, result: 'room_full', error: 'You are not in the city.' };
    const bird = this.state.birds.find((b) => b.id === birdId && b.roomId === 'city');
    if (!bird) return { ok: false, error: 'That bird is no longer on the plaza.' };

    if (!success) {
      if (bird.ailment === 'none' && !bird.isContagious) {
        const spot = this.spawnAmbientPos(new Set());
        bird.pos = [spot[0], 0, spot[2]];
        bird.inCarrier = false;
        this.fx('allClear', { birdId });
        this.emitChange('capture');
        return { ok: true, result: 'miss_healthy', message: `${bird.name} fluttered back to the flock. Looks healthy — no rescue needed!`, carrierCount: city.carrier.length, carrierCap: this.getCarrierCapacity() };
      }
      // v1.12: event-released domestics never scatter. They stay near the player, puzzled and waiting.
      if (!eventReleaseShouldScatter(bird.origin, bird.noScatter)) {
        const slot = bird.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 9;
        bird.pos = eventReleaseMissPos([bird.pos[0], bird.pos[1], bird.pos[2]], slot);
        bird.inCarrier = false;
        this.fx('allClear', { birdId });
        this.emitChange('capture');
        return { ok: true, result: 'miss', message: `Almost! ${bird.name} does not fly off — it tilts its head and waits for another gentle try.`, carrierCount: city.carrier.length, carrierCap: this.getCarrierCapacity() };
      }
      const prev = city.retryLedgeByBird[bird.id];
      let idx: number;
      if (prev != null) idx = (prev + 1) % RETRY_LEDGES.length;
      else idx = Object.keys(city.retryLedgeByBird).length % RETRY_LEDGES.length;
      const ledge = RETRY_LEDGES[idx];
      city.retryLedgeByBird[bird.id] = idx;
      bird.pos = [ledge.x, ledge.y, ledge.z];
      bird.inCarrier = false;
      this.fx('miss', { birdId });
      this.emitChange('capture');
      return { ok: true, result: 'miss', ledgeName: ledge.name, message: `Almost! ${bird.name} hopped to the ${ledge.name} for another gentle try.`, carrierCount: city.carrier.length, carrierCap: this.getCarrierCapacity() };
    }

    // Successful gentle towel drop.
    if (bird.ailment === 'none' && !bird.isContagious) {
      // Healthy mis-catch: immediate auto-release, zero rewards gained or deducted.
      delete city.retryLedgeByBird[bird.id];
      bird.inCarrier = false;
      bird.pendingTriage = false;
      const spot = this.spawnAmbientPos(new Set());
      bird.pos = [spot[0], 0, spot[2]];
      this.emitEvent({ type: 'capture', result: 'all_clear', birdId });
      this.emitEvent({ type: 'fx', name: 'allClear', payload: { birdId } });
      this.emitChange('capture');
      return { ok: true, result: 'all_clear', message: 'All Clear! Back to the flock.', carrierCount: city.carrier.length, carrierCap: this.getCarrierCapacity(), xp: 0 };
    }

    const cap = this.getCarrierCapacity();
    const carrierFull = city.carrier.length >= cap;
    if (carrierFull && !replaceBirdId) {
      this.emitChange('capture');
      return { ok: false, result: 'carrier_full', error: 'Carrier Full — Head Home? Tap a bird to swap.', carrierCount: city.carrier.length, carrierCap: cap };
    }
    let replaceIdx = -1;
    if (carrierFull) {
      replaceIdx = city.carrier.indexOf(replaceBirdId ?? '');
      if (replaceIdx < 0) return { ok: false, result: 'carrier_full', error: 'Pick a bird in the carrier to swap out.', carrierCount: city.carrier.length, carrierCap: cap };
    }
    const roomId = this.state.activeRoomId;
    const projected = roomBirdCount(this.state, roomId) + city.carrier.length;
    const newTotal = replaceIdx >= 0 ? projected : projected + 1;
    if (newTotal > roomCapacity(this.state, roomId)) {
      return { ok: false, result: 'room_full', error: roomFullMessage(this.state, roomId), carrierCount: city.carrier.length, carrierCap: cap };
    }

    let swappedOutName: string | null = null;
    if (replaceIdx >= 0) {
      const oldId = city.carrier.splice(replaceIdx, 1)[0];
      const old = this.state.birds.find((b) => b.id === oldId);
      if (old) {
        old.inCarrier = false;
        old.pendingTriage = false;
        swappedOutName = old.name;
        const spot = this.spawnAmbientPos(new Set());
        old.pos = [spot[0], 0, spot[2]];
        delete city.retryLedgeByBird[old.id];
      }
    }
    bird.inCarrier = true;
    bird.pendingTriage = true;
    bird.homeRoomId = roomId;
    bird.qRoomId = undefined;
    bird.inRoomInfection = false;
    delete city.retryLedgeByBird[bird.id];
    city.carrier.push(bird.id);
    this.advanceOnboarding('capture');
    // v1.51: a carrier swap pays no capture XP, so swapping two birds in and out cannot farm XP.
    if (replaceIdx >= 0) {
      const msg = `${bird.name} is in the carrier${swappedOutName ? ` and ${swappedOutName} flaps back to the plaza` : ''}. No capture XP for a swap.`;
      this.toast(msg, 'good', '🧺');
      this.emitEvent({ type: 'capture', result: 'captured', birdId: bird.id });
      this.emitChange('capture');
      return { ok: true, result: 'captured', carrierCount: city.carrier.length, carrierCap: cap, xp: 0, message: msg };
    }
    const xpRes = this.grantXp(BALANCE.XP.capture);
    this.toast(`+${BALANCE.XP.capture} XP · ${bird.name} is safe in your carrier!`, 'good', '🧺');
    this.emitEvent({ type: 'capture', result: 'captured', birdId: bird.id });
    this.emitChange('capture');
    return { ok: true, result: 'captured', carrierCount: city.carrier.length, carrierCap: cap, xp: BALANCE.XP.capture, message: `${bird.name} is in the carrier. Remember to offer water and head home gently.` };
  }

  waveAlumni(): ActionResult {
    const city = this.state.city;
    if (!city || !city.alumniBirdId) return { ok: false, error: 'No Alumni visitor right now.' };
    if (city.alumniWaveAwarded) return { ok: false, error: 'You already waved hello!' };
    const bird = this.state.birds.find((b) => b.id === city.alumniBirdId);
    if (!bird) return { ok: false, error: 'The Alumni visitor flew off.' };
    const waveDay = dayKey(this.now());
    if ((this.state.alumniWavedToday[bird.id] ?? '') === waveDay) return { ok: false, error: `${bird.name} already got a wave today. Come back tomorrow!` };
    city.alumniWaveAwarded = true;
    this.state.alumniWavedToday[bird.id] = waveDay;
    bumpAchievementProgress(this.state, 'alumni_wave', 1);
    const xpRes = this.grantXp(BALANCE.ALUMNI_WAVE_XP);
    void xpRes;
    this.recalculateAchievements();
    this.toast(`You wave hello to Alumni ${bird.name}! +${BALANCE.ALUMNI_WAVE_XP} XP`, 'good', '👋');
    this.fx('hearts', { birdId: bird.id });
    this.emitEvent({ type: 'fx', name: 'alumniWave', payload: { birdId: bird.id } });
    this.emitChange('alumniWave');
    return { ok: true, message: `Alumni ${bird.name} does a happy bow-spin!` };
  }

  /** Leave the city. Unthrown food was never deducted. Captured birds start Care Bench intake. */
  returnToRoomFromCity(): ActionResult & { admittedIds?: string[]; observationXp?: number; firstTrip?: boolean } {
    const city = this.state.city;
    if (!city) return { ok: false, error: 'You are already in the Rescue Room.' };
    const roomId = this.state.activeRoomId;
    const carried = city.carrier.map((id) => this.state.birds.find((b) => b.id === id)).filter((b): b is Pigeon => Boolean(b));
    const projected = roomBirdCount(this.state, roomId) + carried.length;
    if (projected > roomCapacity(this.state, roomId)) {
      return { ok: false, error: `${this.state.rooms[roomId].name} is full (${roomBirdCount(this.state, roomId)}/${roomCapacity(this.state, roomId)}) and does not have room for everyone in the carrier. ${roomFullHint(this.state, roomId)}` };
    }
    const wasFirstTrip = !this.state.firstTripDone;
    // Tier 2 soft carrier has no sealed divider: one 20% transfer check when a contagious bird rides beside a healthy one.
    let tier2SpreadName: string | null = null;
    let tier2SpreadId: Pigeon['ailment'] | null = null;
    if (this.state.carrierTier === 2) {
      const hasContagious = carried.some((b) => isContagiousActive(b));
      const healthyRider = carried.find((b) => b.ailment === 'none' && !b.isContagious);
      if (hasContagious && healthyRider && this.rng() < BALANCE.CARRIER_TIER_2_SPREAD_CHANCE) {
        // Pass on the sick rider's own illness, not always canker.
        const source = carried.find((b) => isContagiousActive(b));
        const spreadId: Pigeon['ailment'] = source ? (source.ailment === 'respiratory_fluffed' ? 'respiratory_infection' : source.ailment) : 'canker';
        healthyRider.ailment = spreadId;
        tier2SpreadId = spreadId;
        healthyRider.isContagious = true;
        healthyRider.treatmentStage = 0;
        healthyRider.healCompleteAtMs = null;
        healthyRider.careRewarded = false;
        healthyRider.health = Math.min(healthyRider.health, 68);
        healthyRider.happiness = clamp(healthyRider.happiness - 8, 0, 100);
        healthyRider.inRoomInfection = true;
        healthyRider.qBowl = { isTreated: false, stagesDone: 0 };
        tier2SpreadName = healthyRider.name;
      }
    }
    // Move carried birds into the Rescue Room as Care Bench triage arrivals.
    carried.forEach((bird, i) => {
      bird.roomId = roomId;
      bird.homeRoomId = roomId;
      bird.qRoomId = undefined;
      bird.pendingTriage = true;
      bird.inCarrier = false;
      bird.admittedAtMs = this.now();
      bird.pos = [clamp(-3.5 + i * 0.95, -3.9, -0.8), 0, -1.55 - (i % 2) * 0.55];
    });
    const carriedIds = new Set(carried.map((b) => b.id));
    // Every remaining city bird (ambient, alumni, swapped-out) goes home; only releasedAlumni persists.
    this.state.birds = this.state.birds.filter((b) => b.roomId !== 'city' || carriedIds.has(b.id));
    const admittedIds = carried.map((b) => b.id);
    // Trip 1 onboarding: firstTripDone flips only after a sick/injured bird is safely captured and brought home.
    // Cancelling, missing or leaving early keeps the one-time Stringfoot halo for the next trip.
    const capturedSick = carried.some((b) => b.ailment !== 'none' || b.isContagious);
    if (capturedSick) this.state.firstTripDone = true;
    if (capturedSick && clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) < 5) {
      // Player scouted before finishing room setup: the guide catches up to the Care Bench step.
      this.state.onboardingStep = 5;
      this.state.tutorialStep = Math.max(this.state.tutorialStep ?? 0, 5);
    }
    if (this.state.tutorialStep < 2) this.state.tutorialStep = (carried.length > 0 && capturedSick) ? 3 : 1;
    let observationXp = 0;
    const enoughScans = city.scannedHealthyIds.length >= BALANCE.OBSERVATION_HEALTHY_SCANS;
    if (enoughScans && !city.observationBonusAwarded) {
      observationXp = BALANCE.OBSERVATION_XP;
      city.observationBonusAwarded = true;
      this.grantXp(observationXp);
      this.toast(`Observation Walk complete! You scanned ${city.scannedHealthyIds.length} healthy birds. +${observationXp} XP`, 'good', '🔎');
    }
    this.state.loadoutFood = city.selectedFood;
    this.state.city = null;
    this.recalculateAchievements();
    this.emitChange('returnedHome');
    this.fx('returnedHome', { admittedCount: carried.length });
    if (tier2SpreadName) {
      const spreadName = tier2SpreadId ? AILMENTS[tier2SpreadId].name.toLowerCase() : 'an illness';
      this.toast(`${tier2SpreadName} caught ${spreadName} in the shared 2-slot soft carrier. A sealed 3-slot crate prevents this.`, 'warn', '🦠');
    }
    if (carried.length > 0 && capturedSick) {
      this.toast(`${carried.map((b) => b.name).join(', ')} ${carried.length > 1 ? 'are' : 'is'} at the Care Bench for triage.`, 'info', '🏥');
    } else if (carried.length > 0) {
      this.toast(`${carried.map((b) => b.name).join(', ')} ${carried.length > 1 ? 'are' : 'is'} home. Tap the Care Bench to finish intake.`, 'info', '🏥');
    }
    return {
      ok: true,
      admittedIds,
      observationXp,
      firstTrip: wasFirstTrip,
      message: carried.length > 0 ? 'Welcome home! Start triage at the Care Bench.' : 'Back home in the Rescue Room.',
    };
  }

  // ---- Draws / tokens ---------------------------------------------------------------

  resolveEnrichmentDuplicate(drawId: string, keepCopy: boolean): ActionResult {
    const ok = resolveDuplicateDraw(this.state, drawId, keepCopy);
    if (!ok) return { ok: false, error: 'This duplicate was already resolved.' };
    const item = this.state.pendingDrawQueue.find((d) => d.id === drawId);
    if (item) {
      this.toast(item.subtitle, keepCopy ? 'info' : 'good', keepCopy ? '📦' : '🪶');
    }
    this.emitChange('duplicateResolved');
    return { ok: true };
  }

  /** Duplicate Mystery Crate: keep the fresh bird, or exchange the waiting crate for 15 Golden Tokens. */
  resolveCrateDuplicate(drawId: string, keepBird: boolean): ActionResult {
    const item = this.state.pendingDrawQueue.find((d) => d.id === drawId);
    const ok = resolveCrateDupDraw(this.state, drawId, keepBird);
    if (!ok) return { ok: false, error: 'That crate can no longer be exchanged. It may already be open.' };
    if (item) this.toast(item.subtitle, keepBird ? 'info' : 'good', keepBird ? '🎁' : '🪶');
    this.emitChange('duplicateResolved');
    return { ok: true };
  }

  dismissDraw(drawId: string): void {
    this.state.pendingDrawQueue = this.state.pendingDrawQueue.filter((d) => d.id !== drawId);
    this.advanceOnboarding('draw');
    this.emitChange('drawConsumed');
  }

  tradeTokens(kind: TokenTradeKind, itemId?: string): TokenTradeResult {
    const res = runTokenTrade(this.state, kind, { itemId, rng: this.rng, nowMs: this.now() });
    if (res.ok) {
      if (res.message) this.toast(res.message, 'good', kind === 'choice_pack' || kind === 'twig_pack' ? '🪶' : '🌟');
      if (res.queueItem) this.emitEvent({ type: 'drawQueued', count: 1 });
      this.recalculateAchievements();
      this.emitChange('tokenTrade');
    }
    return res;
  }

  /**
   * v1.5: Legendary Spin Gacha. Every spin gives a gold Legendary item from the Legendary pool.
   * A free Legendary Spin (new keepers start with 1) is used first. After that, a spin costs Golden Feather Tokens.
   * Uses the same pool, pity (every 10th spin is a new item) and duplicate rules as reward spins.
   */
  spinLegendaryGacha(): ActionResult & { queueItem?: DrawQueueItem; itemId?: string; free?: boolean } {
    const cost = BALANCE.TOKENS.legendarySpinCost;
    const god = this.godMode;
    const free = god || (this.state.legendarySpins ?? 0) > 0;
    if (!free && this.state.goldenTokens < cost) {
      return { ok: false, error: `A Legendary Spin costs ${cost} Golden Feather Tokens. You have ${this.state.goldenTokens}.` };
    }
    if (god) { /* Testing: unlimited free spins, no cost. */ }
    else if (free) this.state.legendarySpins -= 1;
    else this.state.goldenTokens -= cost;
    const item = rollLegendary(this.state, 'Legendary Spin', this.rng, this.now());
    this.toast(`Legendary Spin! ${item.title}`, 'good', '🌟');
    this.emitEvent({ type: 'drawQueued', count: 1 });
    this.recalculateAchievements();
    this.emitChange('tokenTrade');
    return { ok: true, message: item.title, queueItem: item, itemId: item.itemId, free };
  }

  /**
   * v1.5: Epic Spin. New keepers get one free spin; each spin has a real chance at a gold Legendary item.
   * Odds: 20% gold Legendary, 40% blue Rare, 40% green Common (see BALANCE.GACHA).
   */
  spinEpicGacha(): ActionResult & { queueItem?: DrawQueueItem; itemId?: string; tier?: ItemTier } {
    if (!this.godMode) {
      if ((this.state.epicSpins ?? 0) <= 0) {
        return { ok: false, error: 'No Epic Spins left. New keepers start with one free Epic Spin.' };
      }
      this.state.epicSpins -= 1;
    }
    const item = rollEpic(this.state, 'Epic Spin', this.rng, this.now());
    this.toast(`Epic Spin! ${item.title}`, 'good', '✨');
    this.emitEvent({ type: 'drawQueued', count: 1 });
    this.recalculateAchievements();
    this.emitChange('tokenTrade');
    return { ok: true, message: item.title, queueItem: item, itemId: item.itemId, tier: item.tier };
  }

  /** v1.4: Store "Basic" shelf. Spend RP on a starter item; it lands in the Toy Bin ready to place. */
  buyFurniture(itemId: string): ActionResult & { price?: number } {
    const price = BALANCE.SHOP.basicFurniture[itemId];
    const def = getCatalogItem(itemId);
    if (!def || price == null || !(BASIC_FURNITURE_IDS as readonly string[]).includes(itemId)) {
      return { ok: false, error: 'That item is not on the Basics shelf.' };
    }
    if (!this.spend(price)) return { ok: false, error: `Not enough RP. ${def.name} costs ${price} RP.` };
    addToToyBin(this.state, itemId, 1);
    this.toast(`${def.emoji} ${def.name} added to your Toy Bin. Place it in Decorate.`, 'good', def.emoji);
    this.emitChange('shop');
    return { ok: true, message: `${def.name} added to your Toy Bin`, price };
  }

  /**
   * v1.32: Seasonal loft decor. The piece that matches the device's real-world season can be bought
   * for RP and lands in the Toy Bin. The other three show "Back in <season>" until their season comes
   * round again. God mode skips the season check. Bought pieces stay yours and are placeable all year.
   */
  buySeasonalFurniture(itemId: string): ActionResult & { price?: number } {
    const def = getCatalogItem(itemId);
    const price = BALANCE.SHOP.seasonalFurniture[itemId];
    const season = seasonalDecorSeason(itemId);
    if (!def || price == null || !season) {
      return { ok: false, error: 'That item is not seasonal loft decor.' };
    }
    const nowSeason = seasonFor(this.now());
    if (!this.godMode && season !== nowSeason) {
      return { ok: false, error: `${def.name} is back in ${SEASON_LABELS[season]}. ${SEASON_LABELS[nowSeason]} decor is on sale now.` };
    }
    if (!this.spend(price)) return { ok: false, error: `Not enough RP. ${def.name} costs ${price} RP.` };
    addToToyBin(this.state, itemId, 1);
    this.toast(`${def.emoji} ${def.name} added to your Toy Bin. Place it in Decorate.`, 'good', def.emoji);
    this.emitChange('shop');
    return { ok: true, message: `${def.name} added to your Toy Bin`, price };
  }

  // ---- Wave 2: Cat-Bite / Puncture emergency vet transport -----------------------------

  /**
   * Teaching event: after gentle gauze pressure on the Care Bench, the avian vet van takes the bird
   * overnight. The bird leaves the room, travels wall-clock (offline too), and returns healthy with a badge.
   */
  sendBirdToVetTransport(birdId: string): ActionResult & { atMs?: number } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    // v1.38: road-accident birds also go straight to the urgent avian vet van.
    if (bird.ailment !== 'puncture_vet' && bird.ailment !== 'hit_by_car') return { ok: false, error: 'Only a Cat-Bite / Puncture or Hit by Car emergency needs the vet van.' };
    if (bird.atVet) return { ok: false, error: `${bird.name} is already on the way to the vet.` };
    const vetAilment = bird.ailment;
    const home = bird.qRoomId ?? bird.homeRoomId ?? this.state.activeRoomId;
    const nowMs = this.now();
    bird.roomId = home;
    bird.homeRoomId = home;
    bird.qRoomId = undefined;
    bird.quarantineSlot = null;
    bird.qBowl = null;
    bird.pendingTriage = false;
    bird.inRoomInfection = false;
    bird.inCarrier = false;
    bird.treatmentStage = 1;
    bird.atVet = true;
    bird.careRewarded = true;
    bird.healCompleteAtMs = nowMs + BALANCE.HEAL.vetTransportMs;
    bird.pos = [0, 0, 0];
    this.state.pendingVetReturns.push(bird);
    this.state.birds = this.state.birds.filter((b) => b.id !== birdId);
    this.state.totalRescues += 1;
    this.state.rescuePoints += ailmentRp(vetAilment);
    // v1.38 follow-up: a vet-van rescue counts toward the rescue streak and its Enrichment Draw, like every other case.
    this.state.rescueStreak += 1;
    const streakDraw = rollStreakDrawIfDue(this.state, this.rng, nowMs);
    const xpRes = this.grantXp(BALANCE.XP.minigameComplete);
    void xpRes;
    if (vetAilment === 'hit_by_car' && !this.state.unlockedFieldGuideIds.includes('hit_by_car')) {
      this.state.unlockedFieldGuideIds.push('hit_by_car');
      this.toast('📖 Field Guide unlocked: Hit by Car: Road Emergencies', 'good', '📖');
    }
    this.advanceOnboarding('benchDone');
    this.recalculateAchievements();
    this.toast(`🚑 Urgent Avian Vet transport: ${bird.name} ${vetAilment === 'hit_by_car' ? 'was hurt on the road and is' : 'is'} on the way. The van returns in ${formatDuration(BALANCE.HEAL.vetTransportMs)} with a healthy bird.`, 'good', '🚑');
    if (streakDraw) {
      this.toast('Rescue streak complete! Enrichment Draw earned.', 'good', '🎁');
      this.emitEvent({ type: 'drawQueued', count: 1 });
    }
    this.emitEvent({ type: 'fx', name: 'vetVan', payload: { name: bird.name } });
    this.emitChange('vetTransport');
    return { ok: true, atMs: bird.healCompleteAtMs, message: `${bird.name} is with the avian vet.` };
  }

  /** Wall-clock return of vet-transported birds. Ticks offline and on becoming visible. */
  processVetReturns(): boolean {
    if (this.state.pendingVetReturns.length === 0) return false;
    const nowMs = this.now();
    const due = this.state.pendingVetReturns.filter((b) => (b.healCompleteAtMs ?? 0) <= nowMs);
    if (due.length === 0) return false;
    this.state.pendingVetReturns = this.state.pendingVetReturns.filter((b) => (b.healCompleteAtMs ?? 0) > nowMs);
    let newBadge = false;
    due.forEach((bird, i) => {
      bird.atVet = false;
      bird.ailment = 'none';
      bird.treatmentStage = 0;
      bird.healCompleteAtMs = null;
      bird.wrapStyleId = null;
      bird.isContagious = false;
      bird.medId = null;
      bird.activeMedId = null;
      bird.treatStagesDone = 0;
      bird.readyToUnwrap = false;
      bird.vitaminBoostApplied = false;
      bird.hasPermanentDisability = false;
      bird.health = 100;
      bird.happiness = clamp(bird.happiness + 15, 0, 100);
      bird.trust = clamp(bird.trust + 10, 0, 100);
      bird.pendingTriage = false;
      bird.careRewarded = true;
      const home = bird.homeRoomId ?? this.state.activeRoomId;
      bird.roomId = home;
      bird.pos = [clamp(1.1 + i * 0.7, -2.5, 2.8), 0, -1.15];
      this.state.birds.push(bird);
      // v1.38 follow-up: a vet-returned bird earns its Recovered album sticker, a confetti pop and the final-check guide step, like a final check-in.
      this.albumMilestone(bird, 'healed', nowMs);
      this.advanceOnboarding('finalCheck');
      if (home === 'room_1' || home === 'room_2') bird.settlingUntilMs = nowMs + BALANCE.SETTLING_MS;
      if (!this.state.unlockedFieldGuideIds.includes('emergency')) {
        this.state.unlockedFieldGuideIds.push('emergency');
        newBadge = true;
      }
      this.toast(`🚑 ${bird.name} is back from the avian vet — healthy and bright-eyed!${newBadge ? ' Field Guide badge earned: Cat bites & urgent emergencies.' : ''}`, 'good', '🚑');
      this.fx('confetti', { birdId: bird.id });
      this.fx('hearts', { birdId: bird.id });
    });
    this.recalculateAchievements();
    this.emitChange('vetReturn');
    return true;
  }

  // ---- Release ----------------------------------------------------------------------

  /** Release a 100%-healthy wild bird. Caller shows the two-step goodbye confirmation first. */
  releaseWildBird(birdId: string): ActionResult & { releaseDraws?: ReleaseDrawResult; xp?: number; rp?: number; highCare?: boolean } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const check: ReleaseEligibility = releaseEligibility(this.state, birdId);
    if (!check.eligible) {
      return { ok: false, error: releaseBlockedMessage(check.reasons as ReleaseGateReason[], { birdName: bird.name, mateName: check.mateName }) };
    }
    const nowMs = this.now();
    // v1.17: two bonded wild ferals fly free together. A pair is never split.
    const mate = check.pairReady && check.mateId ? this.state.birds.find((b) => b.id === check.mateId) ?? null : null;
    const leaving = mate ? [bird, mate] : [bird];
    const leaveIds = new Set(leaving.map((b) => b.id));
    const names = leaving.map((b) => b.name).join(' and ');
    const highCareBy = leaving.map((b) => releaseEligibility(this.state, b.id).highCare && isHighCareRelease(b));
    const highCare = highCareBy.some(Boolean);
    const highCareCount = highCareBy.filter(Boolean).length;
    const releaseName = names;

    for (const b of leaving) {
      this.albumMilestone(b, 'released', nowMs);
      // Keep last 10 released alumni for city revisits and window-sill visitors.
      this.state.releasedAlumni.push({ name: b.name, morph: b.morph, releasedAtMs: nowMs });
    }
    if (this.state.releasedAlumni.length > BALANCE.MAX_ALUMNI) {
      this.state.releasedAlumni = this.state.releasedAlumni.slice(-BALANCE.MAX_ALUMNI);
    }
    // Remove the leaving bird(s) and any nests tied to them.
    this.state.birds = this.state.birds.filter((b) => !leaveIds.has(b.id));
    for (const other of this.state.birds) {
      // Any mate left behind (god mode only) gets its bond cleared gently.
      if (other.bondTargetId && leaveIds.has(other.bondTargetId)) {
        other.bondTargetId = null;
        other.isBondedMate = false;
        other.bondScore = 0;
      }
    }
    // v1.51: a nest still holding a youngster that stays is kept so the young bird can finish growing.
    detachLeavingParentsFromNests(this.state, leaveIds);
    this.state.releaseCount += leaving.length;
    this.state.totalReleases += leaving.length;
    const rp = BALANCE.RP.wildRelease * leaving.length;
    awardRescuePoints(this.state, rp);
    const xpTotal = BALANCE.XP.wildRelease * leaving.length + BALANCE.XP.highCareRelease * highCareCount;
    this.grantXp(xpTotal);
    const releaseDraws = rollReleaseDraws(this.state, { highCare, source: `${releaseName} · Wild release` }, this.rng, nowMs);
    this.advanceOnboarding('release');
    const goldNote = releaseDraws.goldUpgrade ? ' Gold Upgrade: Legendary Gacha!' : '';
    const pityNote = releaseDraws.extraLegendary ? ' 5th-release Legendary spin!' : '';
    this.recalculateAchievements();
    this.emitEvent({ type: 'fx', name: 'release', payload: { birdId, name: releaseName, morph: bird.morph, highCare, goldUpgrade: releaseDraws.goldUpgrade, extraLegendary: releaseDraws.extraLegendary, pair: !!mate } });
    this.emitChange('release');
    this.emitEvent({ type: 'drawQueued', count: this.state.pendingDrawQueue.length });
    const highCareNote = highCareCount > 0 ? ` (High-Care +${25 * highCareCount})` : '';
    this.toast(`${names} ${mate ? 'fly free together' : 'flies free'}! +${xpTotal} XP${highCareNote}, +${rp} RP.${goldNote}${pityNote}`, 'good', '🕊️');
    return {
      ok: true, releaseDraws, xp: xpTotal, rp, highCare,
      message: mate
        ? `${names} soar over the plaza side by side. The bonded pair stays together.`
        : `${releaseName} soars over the plaza. Thank you for giving a wild bird back the sky.`,
    };
  }

  /**
   * Adopt out a Sanctuary Resident to a matched adopter from today's three applicants.
   * A wrong pick changes nothing and explains why. A bonded pair leaves together.
   */
  adoptSanctuaryBird(birdId: string, applicantId: string): ActionResult & { rp?: number; xp?: number; adoptedIds?: string[] } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    const elig = adoptionEligibility(this.state, birdId);
    if (!elig.eligible) return { ok: false, error: adoptionBlockedMessage(elig.reasons) };
    const mate = elig.bondedMateId ? this.state.birds.find((b) => b.id === elig.bondedMateId) ?? null : null;
    const nowMs = this.now();
    const today = dayKey(nowMs);
    const applicants = adoptionApplicantsFor(bird, mate, today);
    const applicant = applicants.find((a) => a.id === applicantId);
    if (!applicant) return { ok: false, error: 'That applicant is no longer available today.' };
    // v1.51: a bonded pair's needs combine both birds, so check the applicant against the pair.
    const leaving = [bird, ...(mate ? [mate] : [])];
    const names = leaving.map((b) => b.name).join(' and ');
    const needs = adoptionNeeds(bird, mate);
    const fit = adopterMeetsNeeds(applicant, needs);
    if (!fit.ok && !this.godMode) {
      return { ok: false, error: `${applicant.name} is not the right match for ${names}: ${applicant.name} ${fit.reasons.join('; ')}.` };
    }
    for (const b of leaving) {
      this.state.adoptedAlumni.push({ name: b.name, morph: b.morph, adopterName: applicant.name, adoptedAtMs: nowMs });
      this.albumMilestone(b, 'adopted', nowMs);
    }
    if (this.state.adoptedAlumni.length > BALANCE.MAX_ALUMNI) {
      this.state.adoptedAlumni = this.state.adoptedAlumni.slice(-BALANCE.MAX_ALUMNI);
    }
    const leaveIds = new Set(leaving.map((b) => b.id));
    this.state.birds = this.state.birds.filter((b) => !leaveIds.has(b.id));
    // v1.51: a nest still holding a youngster that stays is kept so the young bird can finish growing.
    detachLeavingParentsFromNests(this.state, leaveIds);
    // Gentle cleanup: any other bird still pointing at a leaving bird has its bond cleared.
    for (const other of this.state.birds) {
      if (other.bondTargetId && leaveIds.has(other.bondTargetId)) {
        other.bondTargetId = null;
        other.isBondedMate = false;
        other.bondScore = 0;
      }
    }
    this.state.adoptedCount += leaving.length;
    const cfg = BALANCE.ADOPTION;
    const rp = cfg.rpPerBird * leaving.length;
    let xp = cfg.xpPerBird * leaving.length;
    const specialNeeds = leaving.some((b) => b.hasPermanentDisability);
    if (specialNeeds) xp += cfg.specialCareBonusXp;
    if (leaving.length > 1) xp += cfg.pairBonusXp;
    awardRescuePoints(this.state, rp);
    this.grantXp(xp);
    this.recalculateAchievements();
    this.fx('hearts', { birdId: bird.id });
    this.emitChange('adopt');
    const msg = `${applicant.name} adopted ${names}! +${rp} RP, +${xp} XP. A warm forever home.`;
    this.toast(msg, 'good', '🏡');
    return { ok: true, rp, xp, adoptedIds: [...leaveIds], message: msg };
  }

  // ---- Moves / quarantine ------------------------------------------------------------

  checkMoveBird(birdId: string, targetRoomId: RoomZoneId): MoveCheck {
    return canMoveBirdToRoom(this.state, birdId, targetRoomId);
  }

  moveBird(birdId: string, targetRoomId: RoomZoneId, bringMate = false): ActionResult {
    const res = geneticsMoveBird(this.state, birdId, targetRoomId, bringMate);
    if (!res.ok) return { ok: false, error: res.message };
    this.toast(res.message, 'good', '🏡');
    this.emitChange('moveBird');
    return { ok: true, message: res.message };
  }

  // ---- Neural / helper functions for AI and scene -------------------------------------

  /** AI helper: deposit a carried twig at the pair's nest. */
  depositTwig(birdId: string): ActionResult & { complete?: boolean } {
    const bird = this.state.birds.find((b) => b.id === birdId);
    if (!bird || bird.roomId === 'city' || isQuarantined(bird)) return { ok: false };
    const res = depositTwigAtNest(this.state, bird.roomId as RoomZoneId, bird.id);
    if (!res.ok) return { ok: false, error: res.message };
    if (res.created || res.complete) {
      if (res.complete) this.toast(`${bird.name} finished building a twiggy nest! Egg-lay chance raised.`, 'good', '🪺');
      this.emitChange('nest');
    }
    return { ok: true, complete: res.complete, message: res.message };
  }

  /** AI helper: mark a newly picked-up loose prop as carried / returned. */
  private handleGeneticsEvents(events: GeneticsEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'bonded':
          this.toast(`${ev.nameA} and ${ev.nameB} are now Bonded Mates!`, 'good', '💞');
          this.fx('hearts', { birdAId: ev.birdAId, birdBId: ev.birdBId });
          break;
        case 'nestBuilt':
          this.toast(`${ev.nameA} and ${ev.nameB} are courting by a hideout and made a nest spot!`, 'info', '🪺');
          break;
        case 'eggLaid':
          // v1.16: the egg shows who laid it, so the mother is known to be female.
          this.toast(`An egg was laid by ${ev.nameA} & ${ev.nameB}! ${ev.motherName} is female. Swap for a fegg within 15 active minutes.`, 'warn', '🥚');
          this.fx('eggLaid', { nestId: ev.nestId });
          break;
        case 'feggCooldownDone':
          this.toast('A fegg pair finished their cooldown and can court again!', 'info', '🥚');
          break;
        case 'squabHatched': {
          const room = this.state.rooms[ev.roomId];
          const count = roomBirdCount(this.state, ev.roomId);
          this.toast(
            ev.crowded
              ? `A squab hatched! Welcome, ${ev.name}. ${count}/${roomCapacity(this.state, ev.roomId)} Crowded — gentle ${BALANCE.NEEDS.crowdedHappinessOffset} Happiness offset.`
              : `A squab hatched! Welcome to the nest, ${ev.name}.`,
            'good',
            '🐣',
          );
          void room;
          this.fx('squabHatched', { nestId: ev.nestId, birdId: ev.birdId });
          break;
        }
        case 'stageChanged':
          if (ev.stage === 'fledgling') {
            this.toast(`${ev.name} is now a scruffy, hopping fledgling!`, 'info', '🐥');
          } else {
            this.toast(
              `${ev.name} is all grown up!${ev.wildLineage ? ' Wild-lineage: release is possible at 100% health.' : ' Domestic-lineage: a Sanctuary Resident forever.'}`,
              'good',
              '🎉',
            );
            this.fx('confetti', { birdId: ev.birdId });
          }
          break;
      }
    }
    if (events.some((e) => e.type === 'squabHatched' || e.type === 'bonded')) {
      this.recalculateAchievements();
    }
  }

  private handleContagionEvents(events: ContagionEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'outbreakStarted': {
          const cause = outbreakCauseFor(this.state, ev.roomId);
          this.toast(`${cause.name} risk! Open the 3-step recovery checklist at the top of the room.`, 'warn', '🦠');
          break;
        }
        case 'bowlFlagged':
          this.toast(`Shared Bowl Risk! A ${ev.bowlKind} bowl has a pulsing amber ring. Dump, spray diluted vinegar, rinse, and refill.`, 'warn', '⚠️');
          this.fx('bowlFlagged', { bowlId: ev.bowlId });
          break;
        case 'birdInfected': {
          const caught = ev.ailment ? AILMENTS[ev.ailment].name : 'a contagious illness';
          this.toast(`${ev.birdName} drank from a flagged bowl and caught ${caught}. Isolate and start treatment.`, 'bad', '🦠');
          this.fx('wiggle', { birdId: ev.birdId });
          break;
        }
        case 'outbreakCleared':
          this.state.outbreaksCleared += 1;
          this.grantXp(BALANCE.CONTAGION.outbreakXp);
          this.toast(`Clean Flock Recovery! Outbreak cleared. +${BALANCE.CONTAGION.outbreakXp} XP`, 'good', '✨');
          this.fx('outbreakCleared', { roomId: ev.roomId });
          this.recalculateAchievements();
          break;
      }
    }
  }

  // ---- Main active-play tick ---------------------------------------------------------

  tick(rawDtSec: number): void {
    if (!this.isActive) return;
    const dt = clampDt(rawDtSec);
    if (dt <= 0) return;
    // v1.2: clamp recovery timers against device clock jumps and flag finished wraps as ready to unwrap.
    const nowTick = this.now();
    for (const b of this.state.birds) {
      if (b.treatmentStage > 0 && b.healCompleteAtMs != null) {
        const maxMs = healDurationMs(b.ailment);
        if (maxMs > 0 && b.healCompleteAtMs > nowTick + maxMs) b.healCompleteAtMs = nowTick + maxMs;
        if (b.wrapStyleId && !b.readyToUnwrap && b.healCompleteAtMs <= nowTick) b.readyToUnwrap = true;
      }
    }
    const nowMs = this.now();
    this.state.activeSessionSec += dt;
    let changed = false;
    // v1.16: DNA tests finish on real time, even while the app was closed.
    for (const b of this.state.birds) {
      if (!b.sexKnown && b.dnaTestAtMs != null && nowTick >= b.dnaTestAtMs) {
        if (b.sex !== 'male' && b.sex !== 'female') b.sex = deterministicSex(String(b.id));
        b.sexKnown = true;
        b.dnaTestAtMs = null;
        this.toast(`DNA test result: ${b.name} is ${b.sex === 'male' ? 'male' : 'female'}!`, 'good', '🧬');
        this.fx('dnaResult', { birdId: b.id });
        changed = true;
      }
    }
    if (this.state.pendingVetReturns.length > 0 && this.processVetReturns()) changed = true;

    // Contagion (strictly active play; tickContagion early-returns if active=false).
    const cEvents = tickContagion(this.state, this.state.activeRoomId, dt, true, this.rng);
    if (cEvents.length > 0) {
      this.handleContagionEvents(cEvents);
      changed = true;
    }

    // Eggs, feggs, squabs, fledglings, courtship nests (active-play timers; wall-clock shortcut).
    const gEvents = tickNests(this.state, this.state.activeRoomId, dt, true, this.rng, nowMs);
    if (gEvents.length > 0) {
      this.handleGeneticsEvents(gEvents);
      changed = true;
    }

    // Pair bonding (active room only, staggered AI positions feed into this).
    if (!this.state.city) {
      const bEvents = tickBonding(this.state, this.state.activeRoomId, dt, true);
      if (bEvents.length > 0) {
        this.handleGeneticsEvents(bEvents);
        changed = true;
      }
    }

    // Bread pile expiry while scouting.
    if (this.state.city?.breadPile) {
      const bp = this.state.city.breadPile;
      bp.expiresSec -= dt;
      if (bp.expiresSec <= 0) {
        this.state.city.breadPile = null;
        this.toast('The bread crowd cleared. Sightlines are clean again.', 'info', '🌾');
        changed = true;
      }
    }
    if (this.state.city) {
      // Piles don't expire, but drop old FX caches; crops handled in needs.
    }

    // Needs across unlocked rooms.
    if (this.tickNeeds(dt, nowMs)) changed = true;

    // Calm proximity Trust: +2 every 45 active seconds in the Rescue Room, up to 60.
    if (!this.state.city) {
      this.proximityAccum += dt;
      if (this.proximityAccum >= BALANCE.TRUST.calmProximityIntervalSec) {
        this.proximityAccum -= BALANCE.TRUST.calmProximityIntervalSec;
        for (const bird of this.state.birds.filter((b) => b.roomId === this.state.activeRoomId && b.lifeStage !== 'egg')) {
          if (bird.trust < BALANCE.TRUST.calmProximityTrustCap) {
            bird.trust = clamp(bird.trust + BALANCE.TRUST.calmProximity, 0, 100);
            changed = true;
          }
        }
        this.fx('proximity', {});
      }
    }

    // Daily care check-in bonus.
    if (!this.state.city && this.checkDailyCare(nowMs)) changed = true;

    // v1.9: Coo of the Day — pick one resident star bird each local day.
    const cooDayBefore = this.state.cooDay;
    const cooBirdBefore = this.state.cooBirdId;
    this.ensureCooOfDay(nowMs);
    if (this.state.cooDay !== cooDayBefore || this.state.cooBirdId !== cooBirdBefore) changed = true;

    // v1.10: hidden golden feather — one stable hiding spot per local day.
    this.ensureGoldenFeather(nowMs);

    // v1.11: keep player achievements fresh (XP rewards unlock once, even for progress from older saves).
    this.recalculateAchievements();

    // Daily Sanctuary Care Stipend for permanent residents (keeps Room 2 reachable on a 12/12 room).
    if (!this.state.city && this.checkSanctuaryStipend(nowMs)) changed = true;

    // Autosave.
    this.autosaveAccum += dt;
    if (this.autosaveAccum >= BALANCE.AUTOSAVE_SEC) {
      this.autosaveAccum = 0;
      this.saveNow();
    }

    // Twice-a-second light refresh so countdowns, bowls and timers stay live in the HUD.
    this.lastTickEmit += dt;
    if (this.lastTickEmit >= 0.5) {
      this.lastTickEmit = 0;
      changed = true;
    }

    if (changed) this.emitChange('tick');
  }

  private tickNeeds(dt: number, nowMs: number): boolean {
    let changed = false;
    // v1.48: during the First Play Guide the guided first rescue is a safe sandbox. The tour never
    // teaches bowl refills, so an empty bowl must not pull the guide bird's Health below 100% and
    // stall the release step. With both bowls clean, its Health is full again at once.
    const guideSafe = clampGuideStep(this.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) < FIRST_PLAY_GUIDE_DONE;
    const roomIds: RoomZoneId[] = ['room_1'];
    if (this.state.room2Unlocked) roomIds.push('room_2');
    if (this.state.aviaryUnlocked) roomIds.push('aviary_1');

    for (const roomId of roomIds) {
      const room = this.state.rooms[roomId];
      if (!room) continue;
      const floorBirds = this.state.birds.filter((b) => b.roomId === roomId && !b.pendingTriage && b.lifeStage !== 'egg');
      const feeders = floorBirds.filter((b) => b.lifeStage !== 'squab');
      const raisingYoung = room.nests.some((n) => n.eggState === 'squab' || n.eggState === 'fledgling');
      const drainMult = raisingYoung ? BALANCE.NEEDS.squabDrainMult : 1;

      // Bowl draining + upgrades.
      const seedBowls = room.bowls.filter((b) => b.kind === 'seed' && !b.flagged);
      const waterBowls = room.bowls.filter((b) => b.kind === 'water' && !b.flagged);
      const seedDemand = (BALANCE.NEEDS.seedDrainPerBirdPerMin / 60) * feeders.length * drainMult * dt;
      const waterDemand = (BALANCE.NEEDS.waterDrainPerBirdPerMin / 60) * floorBirds.filter((b) => b.lifeStage !== 'squab').length * drainMult * dt;
      if (seedBowls.length > 0 && seedDemand > 0) {
        const each = seedDemand / seedBowls.length;
        for (const b of seedBowls) b.fill = clamp(b.fill - each, 0, 1);
      }
      if (waterBowls.length > 0 && waterDemand > 0) {
        const weights = waterBowls.map((b) => (b.isBath ? (this.hasTool('oversized_splash_tray') ? 0.4 : 1) : 0.8));
        const totalW = weights.reduce((s, w) => s + w, 0) || 1;
        waterBowls.forEach((b, i) => {
          b.fill = clamp(b.fill - (waterDemand * weights[i]) / totalW, 0, 1);
        });
      }
      // Gravity feeder / auto top-off (never bypass sanitation on flagged bowls).
      if (this.hasTool('gravity_feeder')) {
        for (const b of seedBowls) if (b.fill < 0.92) b.fill = clamp(b.fill + BALANCE.NEEDS.gravityRefillPerSec * dt, 0, 1);
      }
      if (this.hasTool('auto_top_off_waterer')) {
        for (const b of waterBowls) if (b.fill < 0.94) b.fill = clamp(b.fill + BALANCE.NEEDS.autoTopOffPerSec * dt, 0, 1);
      }
      // Non-bath water bucket top-ups? none.

      const cleanWater = waterBowls.some((b) => b.fill > 0.05) || room.bowls.some((b) => b.kind === 'water' && !b.flagged && b.fill > 0.05);
      const cleanSeed = seedBowls.some((b) => b.fill > 0.05) || room.bowls.some((b) => b.kind === 'seed' && !b.flagged && b.fill > 0.05);

      // Fresh-toy novelty timers.
      for (const f of room.furniture) {
        if (f.noveltySec > 0) {
          f.noveltySec = Math.max(0, f.noveltySec - dt);
          changed = true;
        }
      }
      for (const p of room.props) {
        p.ageSec += dt;
        p.usedSec += dt;
        if ((p.noveltySec ?? 0) > 0) {
          p.noveltySec = Math.max(0, (p.noveltySec ?? 0) - dt);
          changed = true;
        }
      }

      // Birds on the floor: gentle Happiness and Health rhythms.
      for (const bird of floorBirds) {
        if (bird.lifeStage === 'squab') continue;
        let happyRate = -BALANCE.NEEDS.happinessDecayPerMinSec;
        // Favorite activity item present and accessible (ramps / low-accessible items for disabled birds).
        const favItem = this.findBestActivityItem(room, bird);
        if (favItem) {
          const fresh = this.isFreshItem(favItem);
          happyRate += 0.55 * (fresh ? BALANCE.NEEDS.freshToyBonusMult : 1);
        }
        if (room.messes.length <= 2) happyRate += 0.14;
        if (favItem && (favItem.def.hideout || favItem.def.bath)) happyRate += 0.1;
        bird.happiness = clamp(bird.happiness + (happyRate * dt) / 60, 0, 100);
        // Health: steady when basic needs are met, gentle decline when bowls are missing/empty.
        // The guided first patient is exempt while the First Play Guide runs (see guideSafe above).
        if (!cleanWater || !cleanSeed) {
          if (!(guideSafe && bird.careRewarded)) bird.health = clamp(bird.health - (0.2 * dt) / 60, 20, 100);
        } else if (bird.ailment === 'none' && bird.treatmentStage === 0) {
          bird.health = guideSafe && bird.careRewarded ? 100 : clamp(bird.health + (0.9 * dt) / 60, 0, 100);
        }
      }

      // Stylish messes (active room, not while scouting).
      if (roomId === this.state.activeRoomId && !this.state.city) {
        if (this.messTimers[roomId] == null) {
          this.messTimers[roomId] = BALANCE.NEEDS.messEveryMinSec * 0.6 + this.rng() * 30;
        }
        this.messTimers[roomId] = (this.messTimers[roomId] ?? 60) - dt;
        if ((this.messTimers[roomId] ?? 0) <= 0) {
          if (room.messes.length < BALANCE.MESS_CAP) {
            const showDroppings = this.state.settings.showFloorDroppings !== false;
            const anchorBird = floorBirds.length ? floorBirds[Math.floor(this.rng() * floorBirds.length)] : null;
            // v1.12: an anchor bird on the floor always produces a stylized dropping clue. Abnormal clues are
            // snapshotted on the bird even when Show Floor Droppings is OFF, so sweeping never erases them.
            let droppingType: DroppingTypeId | undefined;
            if (anchorBird) {
              droppingType = droppingTypeForBird(anchorBird, roomDroppingContext(room), AILMENT_DROPPING_CUES);
              this.applyDroppingClue(anchorBird, droppingType);
            }
            const kindRoll = this.rng();
            const bowl = room.bowls.length ? room.bowls[Math.floor(this.rng() * room.bowls.length)] : null;
            const messKind = showDroppings ? (kindRoll < 0.45 ? 'pellet' : kindRoll < 0.8 ? 'splash' : 'cloudy') : (kindRoll < 0.55 ? 'splash' : 'cloudy');
            let tx: number;
            let ty: number;
            if (messKind === 'pellet' && anchorBird && anchorBird.roomId === roomId) {
              [tx, ty] = worldToTile(anchorBird.pos[0] + (this.rng() - 0.5) * 0.8, anchorBird.pos[2] + (this.rng() - 0.5) * 0.8);
            } else if (bowl) {
              const [wx, wz] = bowlWorldCenter(bowl);
              [tx, ty] = worldToTile(wx + (this.rng() - 0.5) * 1.6, wz + (this.rng() - 0.3) * 1.2);
            } else {
              [tx, ty] = this.chooseOpenTile(room);
            }
            // v1.25: messes and poos only land on a clear floor tile the player can see and tap.
            const safe = nearestMessTile(room, clamp(tx, 0, 9), clamp(ty, 1, 9));
            if (safe) {
              room.messes.push({
                id: nextUid(this.state, 'mess'),
                kind: messKind,
                x: safe[0],
                y: safe[1],
                contaminated: false,
                createdAtSec: this.state.activeSessionSec,
                droppingType: messKind === 'pellet' ? droppingType : undefined,
                birdId: messKind === 'pellet' ? anchorBird?.id : undefined,
              });
              changed = true;
              this.fx('newMess', { kind: messKind });
            }
          }
          this.messTimers[roomId] =
            BALANCE.NEEDS.messEveryMinSec + this.rng() * (BALANCE.NEEDS.messEveryMaxSec - BALANCE.NEEDS.messEveryMinSec);
        }
      }
    }
    return changed;
  }

  private findBestActivityItem(room: RoomState, bird: Pigeon): { def: NonNullable<ReturnType<typeof getCatalogItem>>; itemId: string; fresh: boolean } | null {
    const candidates = room.furniture.filter((f) => {
      const def = getCatalogItem(f.itemId);
      if (!def || def.activity !== bird.favActivity) return false;
      if (!bird.hasPermanentDisability) return true;
      if (!def.elevated) return true;
      if (def.lowAccessible) return true;
      return room.furniture.some((x) => getCatalogItem(x.itemId)?.ramp);
    });
    if (candidates.length > 0) {
      candidates.sort((a, b) => Number(b.noveltySec > 0) - Number(a.noveltySec > 0));
      const f = candidates[0];
      return { def: getCatalogItem(f.itemId)!, itemId: f.itemId, fresh: f.noveltySec > 0 };
    }
    // Window Watcher can always enjoy a screened window; Splash Fiend can enjoy a starter splash bowl.
    if (bird.favActivity === 'window' && room.windows.length > 0) {
      return { def: { ...CATALOG.cardboard_cubby, id: 'window_tile', activity: 'window', elevated: false, lowAccessible: true }, itemId: 'window', fresh: false };
    }
    if (bird.favActivity === 'splash') {
      const bath = room.bowls.find((b) => b.kind === 'water' && b.isBath && b.fill > 0.05 && !b.flagged);
      if (bath) return { def: { ...CATALOG.splash_pan, id: 'bath_bowl', activity: 'splash' }, itemId: 'bath_bowl', fresh: false };
    }
    if (bird.favActivity === 'hideout') {
      const hideout = room.furniture.some((f) => getCatalogItem(f.itemId)?.hideout);
      if (hideout) {
        const f = room.furniture.find((x) => getCatalogItem(x.itemId)?.hideout)!;
        return { def: getCatalogItem(f.itemId)!, itemId: f.itemId, fresh: f.noveltySec > 0 };
      }
    }
    return null;
  }

  private isFreshItem(item: { fresh: boolean }): boolean {
    return item.fresh;
  }

  private checkDailyCare(nowMs: number): boolean {
    const room = this.activeRoom;
    const today = dayKey(nowMs);
    if (this.state.lastDailyCareDay === today) return false;
    const birds = this.state.birds.filter((b) => b.roomId === this.state.activeRoomId && b.lifeStage !== 'egg' && !b.pendingTriage);
    if (birds.length === 0) return false;
    const seedOk = room.bowls.some((b) => b.kind === 'seed' && !b.flagged && b.fill > 0.5);
    const waterOk = room.bowls.some((b) => b.kind === 'water' && !b.flagged && b.fill > 0.5);
    if (!seedOk || !waterOk || room.messes.length > 2) return false;
    const yesterday = dayKey(nowMs - 24 * 60 * 60 * 1000);
    const streak = this.state.lastDailyCareDay === yesterday ? this.state.dailyCareStreak + 1 : 1;
    this.state.dailyCareStreak = streak;
    this.state.lastDailyCareDay = today;
    const rp = clamp(10 + (streak - 1) * 5, BALANCE.RP.dailyCareMin, BALANCE.RP.dailyCareMax);
    this.state.rescuePoints += rp;
    this.grantXp(BALANCE.XP.dailyCare);
    this.toast(`Daily care check-in: fresh bowls, tidy room, happy flock! +${rp} RP, +${BALANCE.XP.dailyCare} XP`, 'good', '🏡');
    return true;
  }

  /**
   * Daily Sanctuary Care Stipend: +50 RP per permanent resident (Banded Domestic, Mystery Crate,
   * domestic-lineage bird or disabled survivor), capped at +200 RP per day. Zero on a day already paid.
   */
  private checkSanctuaryStipend(nowMs: number): boolean {
    const today = dayKey(nowMs);
    if (this.state.lastStipendDay === today) return false;
    const residents = this.state.birds.filter((b) => {
      if (b.roomId !== 'room_1' && b.roomId !== 'room_2' && b.roomId !== 'aviary_1') return false;
      if (b.pendingTriage || b.lifeStage === 'egg') return false;
      // v1.17: also counts a healthy wild feral bonded to a Sanctuary Resident (it stays with its mate).
      return isSanctuaryResident(this.state, b);
    });
    if (residents.length === 0) return false;
    const amount = Math.min(BALANCE.SANCTUARY_STIPEND.max, residents.length * BALANCE.SANCTUARY_STIPEND.perResident);
    this.state.rescuePoints += amount;
    this.state.lastStipendDay = today;
    this.toast(`Sanctuary Care Stipend: ${residents.length} permanent resident${residents.length > 1 ? 's' : ''} → +${amount} RP today.`, 'good', '🏡');
    return true;
  }

  /** v1.3: tap tourist bread crumbs near the pile to sweep them. +5 XP once per trip. */
  sweepBreadCrumbs(): ActionResult & { xpAwarded?: boolean } {
    const city = this.state.city;
    if (!city || !city.breadPile) return { ok: false, error: 'No bread crumbs to sweep.' };
    city.breadPile = null;
    let xpAwarded = false;
    if (!city.breadSweptXpAwarded) {
      city.breadSweptXpAwarded = true;
      xpAwarded = true;
      this.grantXp(5);
    }
    this.toast(xpAwarded ? 'Bread crumbs swept away! +5 XP. Injury tells are clear again.' : 'Bread crumbs swept away.', 'good', '🧹');
    this.emitChange('throw');
    return { ok: true, xpAwarded };
  }

  /** v1.3 Day 1-7 daily care check-in streak. Once per local day. */
  claimDailyCheckIn(): ActionResult & { day?: number; reward?: { rp: number; xp: number; tokens: number } } {
    const nowMs = this.now();
    const today = dayKey(nowMs);
    if (!this.godMode && this.state.lastCheckInDate === today) return { ok: false, error: 'Today\'s care check-in is already done. Come back tomorrow!' };
    const yesterday = dayKey(nowMs - 24 * 60 * 60 * 1000);
    const streak = this.state.lastCheckInDate === yesterday ? this.state.dailyStreakCount + 1 : 1;
    const rewards = BALANCE.DAILY_STREAK.rewards;
    const day = ((streak - 1) % rewards.length) + 1;
    const reward = rewards[day - 1];
    this.state.lastCheckInDate = today;
    this.state.dailyStreakCount = streak;
    this.state.rescuePoints += reward.rp;
    if (reward.tokens > 0) this.state.goldenTokens += reward.tokens;
    if (reward.xp > 0) this.grantXp(reward.xp);
    this.toast(`Daily care check-in · Day ${streak}: +${reward.rp} RP, +${reward.xp} XP${reward.tokens ? `, +${reward.tokens} Golden Token` : ''}!`, 'good', '🎁');
    this.emitChange('checkIn');
    return { ok: true, day: streak, reward };
  }

  /** v1.13 level-up gift: pick one of three face-down cards. Each level-up adds one gift to the pile. */
  claimLevelUpGift(): ActionResult & { reward?: { kind: string; amount: number; icon: string; label: string } } {
    if ((this.state.levelGiftsDue ?? 0) <= 0) return { ok: false, error: 'No level-up gift is waiting.' };
    const table = BALANCE.LEVEL_GIFT.rewards;
    const total = table.reduce((sum, r) => sum + r.weight, 0);
    let roll = this.rng() * total;
    let pick: (typeof table)[number] = table[table.length - 1];
    for (const r of table) {
      roll -= r.weight;
      if (roll < 0) { pick = r; break; }
    }
    this.state.levelGiftsDue -= 1;
    if (pick.kind === 'rp') this.state.rescuePoints += pick.amount;
    else if (pick.kind === 'tokens') this.state.goldenTokens += pick.amount;
    else this.state.epicSpins = (this.state.epicSpins ?? 0) + pick.amount;
    this.toast(`Level-up gift: ${pick.icon} ${pick.label}!`, 'good', '🎁');
    this.saveNow();
    this.emitChange('levelGift');
    return { ok: true, reward: { kind: pick.kind, amount: pick.amount, icon: pick.icon, label: pick.label } };
  }

  // ---- v1.13 short daily goals -----------------------------------------------------------
  private ensureDailyGoals(): void {
    const today = dayKey(this.now());
    if (this.state.dailyGoalsDay === today) return;
    this.state.dailyGoalsDay = today;
    this.state.dailyGoalsPet = 0;
    this.state.dailyGoalsClean = 0;
    this.state.dailyGoalsScout = 0;
    this.state.dailyGoalsClaimed = false;
  }

  private bumpDailyGoal(kind: 'pet' | 'clean' | 'scout'): void {
    this.ensureDailyGoals();
    if (this.state.dailyGoalsClaimed) return;
    const cfg = BALANCE.DAILY_GOALS;
    if (kind === 'pet') this.state.dailyGoalsPet = Math.min(cfg.pet, this.state.dailyGoalsPet + 1);
    else if (kind === 'clean') this.state.dailyGoalsClean = Math.min(cfg.clean, this.state.dailyGoalsClean + 1);
    else this.state.dailyGoalsScout = Math.min(cfg.scout, this.state.dailyGoalsScout + 1);
  }

  /** v1.13: three short goals that reset each local day. Finish all three for a small gift box. */
  getDailyGoals(): { pet: number; petTarget: number; clean: number; cleanTarget: number; scout: number; scoutTarget: number; doneCount: number; total: number; allDone: boolean; claimed: boolean } {
    this.ensureDailyGoals();
    const cfg = BALANCE.DAILY_GOALS;
    const pet = Math.min(cfg.pet, this.state.dailyGoalsPet);
    const clean = Math.min(cfg.clean, this.state.dailyGoalsClean);
    const scout = Math.min(cfg.scout, this.state.dailyGoalsScout);
    const doneCount = (pet >= cfg.pet ? 1 : 0) + (clean >= cfg.clean ? 1 : 0) + (scout >= cfg.scout ? 1 : 0);
    return { pet, petTarget: cfg.pet, clean, cleanTarget: cfg.clean, scout, scoutTarget: cfg.scout, doneCount, total: 3, allDone: doneCount === 3, claimed: this.state.dailyGoalsClaimed };
  }

  claimDailyGoals(): ActionResult & { rp?: number; xp?: number } {
    const g = this.getDailyGoals();
    if (g.claimed) return { ok: false, error: "Today's gift is already claimed. New goals arrive tomorrow." };
    if (!g.allDone) return { ok: false, error: `Finish all three daily goals first (${g.doneCount}/3 done).` };
    const cfg = BALANCE.DAILY_GOALS;
    this.state.dailyGoalsClaimed = true;
    this.state.rescuePoints += cfg.rewardRp;
    // v1.53: the goal gift pays its full XP. It is not a routine care task, so the daily task XP cap never trims it.
    const xpGain = Math.max(0, Math.round(cfg.rewardXp));
    if (xpGain > 0) this.grantXp(xpGain);
    this.toast(`Daily goals complete! +${cfg.rewardRp} RP${xpGain ? `, +${xpGain} XP` : ''}.`, 'good', '🎯');
    this.emitChange('dailyGoals');
    return { ok: true, message: `+${cfg.rewardRp} RP${xpGain ? `, +${xpGain} XP` : ''}`, rp: cfg.rewardRp, xp: xpGain };
  }

  // ---- v1.13 Mystery Feather Bag ---------------------------------------------------------
  /** A small free bag every few hours: usually RP, sometimes Golden Tokens, rarely a room gift. */
  openFeatherBag(): ActionResult & { reward?: { kind: 'rp' | 'tokens' | 'decor'; amount: number; icon: string; label: string; itemId?: string } } {
    const nowMs = this.now();
    const waitMs = (this.state.featherBagReadyAtMs ?? 0) - nowMs;
    if (waitMs > 0) return { ok: false, error: `The next feather bag is ready in ${formatDuration(waitMs)}.` };
    const cfg = BALANCE.FEATHER_BAG;
    this.state.featherBagReadyAtMs = nowMs + cfg.cooldownMs;
    let reward: { kind: 'rp' | 'tokens' | 'decor'; amount: number; icon: string; label: string; itemId?: string };
    const roll = this.rng();
    const unowned = cfg.decorPool.filter((id) => !enrichmentOwned(this.state, id));
    if (roll < cfg.decorChance && unowned.length > 0) {
      const itemId = unowned[Math.floor(this.rng() * unowned.length)] ?? unowned[0];
      addToToyBin(this.state, itemId, 1, true);
      const def = getCatalogItem(itemId);
      const name = def?.name ?? itemId;
      reward = { kind: 'decor', amount: 1, icon: def?.emoji ?? '🎁', label: `Room gift: ${name}`, itemId };
    } else if (roll < cfg.decorChance + cfg.tokenChance) {
      const amount = cfg.tokensMin + Math.floor(this.rng() * (cfg.tokensMax - cfg.tokensMin + 1));
      this.state.goldenTokens += amount;
      reward = { kind: 'tokens', amount, icon: '🪙', label: `+${amount} Golden Token${amount === 1 ? '' : 's'}` };
    } else {
      const amount = cfg.rpMin + Math.floor(this.rng() * (cfg.rpMax - cfg.rpMin + 1));
      this.state.rescuePoints += amount;
      reward = { kind: 'rp', amount, icon: '⭐', label: `+${amount} RP` };
    }
    this.toast(`Mystery feather bag: ${reward.icon} ${reward.label}!`, 'good', '🪶');
    this.saveNow();
    this.emitChange('featherBag');
    return { ok: true, reward };
  }

  /** v1.3 late-game RP sink: 400 RP Enrichment Ticket, limit 1 per day. Adds one step toward the next Enrichment Draw. */
  buyEnrichmentTicket(): ActionResult & { drawQueued?: boolean } {
    const today = dayKey(this.now());
    if (!this.godMode && this.state.lastEnrichmentTicketDay === today) return { ok: false, error: 'You already bought today\'s Enrichment Ticket. Come back tomorrow!' };
    const cost = BALANCE.SHOP.enrichmentTicket;
    if (!this.godMode && this.state.rescuePoints < cost) return { ok: false, error: `An Enrichment Ticket costs ${cost} RP.` };
    if (!this.godMode) {
      this.state.rescuePoints -= cost;
      this.state.lastEnrichmentTicketDay = today;
    }
    this.state.rescueStreak += 1;
    const draw = rollStreakDrawIfDue(this.state, this.rng, this.now());
    this.toast(draw ? 'Enrichment Ticket used — your Enrichment Draw is ready!' : 'Enrichment Ticket used! One step closer to your next Enrichment Draw.', 'good', '🎟️');
    this.emitChange(draw ? 'drawQueued' : 'shop');
    return { ok: true, drawQueued: Boolean(draw) };
  }

  // ---- v1.43 Speed Ups: take 1 minute off one timed wait --------------------------------
  /** Buy one Speed Up for RP. */
  buySpeedUp(): ActionResult {
    const cost = BALANCE.SPEED_UP.price;
    if (!this.spend(cost)) return { ok: false, error: `Not enough RP. A Speed Up costs ${cost} RP.` };
    this.state.speedUps = (this.state.speedUps ?? 0) + 1;
    this.toast(`⏩ Speed Up added: ×${this.state.speedUps} ready.`, 'good', '⏩');
    this.emitChange('shop');
    return { ok: true, message: `+1 Speed Up (×${this.state.speedUps})` };
  }

  /**
   * Spend one Speed Up to take 1 minute off one timed wait (v1.44):
   * - birdRecovery: a recovery rest, a treated-water dose timer or unwrap day.
   * - birdDna: a running DNA test.
   * When less than 1 minute is left, the wait ends at once. No Speed Up is spent when
   * nothing is running or the wait is already over.
   */
  useSpeedUp(target: SpeedUpTarget): ActionResult {
    const nowMs = this.now();
    const bird = this.state.birds.find((b) => b.id === target.birdId);
    if (!bird) return { ok: false, error: 'Bird not found.' };
    if ((this.state.speedUps ?? 0) <= 0) return { ok: false, error: 'No Speed Ups left. Buy one in the Store.' };
    const step = BALANCE.SPEED_UP.msPerUse;
    if (target.kind === 'birdRecovery') {
      if (bird.treatmentStage <= 0 || bird.healCompleteAtMs == null || bird.healCompleteAtMs <= nowMs) {
        return { ok: false, error: 'There is no wait to speed up on this bird right now.' };
      }
      this.state.speedUps -= 1;
      const left = bird.healCompleteAtMs - nowMs;
      if (left > step) {
        bird.healCompleteAtMs = nowMs + (left - step);
        const msg = `⏩ Speed Up: 1 min off ${bird.name}'s wait — ${formatDuration(left - step)} left.`;
        this.toast(msg, 'good', '⏩');
        this.emitChange('speedUp');
        return { ok: true, message: msg };
      }
      bird.healCompleteAtMs = nowMs;
      if (bird.wrapStyleId && !bird.readyToUnwrap) bird.readyToUnwrap = true;
      const line = isWaterCourseAilment(bird.ailment)
        ? `next treated-water check-in for ${bird.name} is ready now`
        : bird.wrapStyleId
          ? `unwrap day for ${bird.name} is ready now`
          : `${bird.name} is ready for the check-up now`;
      const msg = `⏩ Speed Up: ${line}.`;
      this.fx('hearts', { birdId: bird.id });
      this.toast(msg, 'good', '⏩');
      this.emitChange('speedUp');
      return { ok: true, message: msg };
    }
    if (target.kind === 'birdDna') {
      if (bird.sexKnown || bird.dnaTestAtMs == null || bird.dnaTestAtMs <= nowMs) {
        return { ok: false, error: 'There is no DNA test to speed up right now.' };
      }
      this.state.speedUps -= 1;
      const left = bird.dnaTestAtMs - nowMs;
      if (left > step) {
        bird.dnaTestAtMs = nowMs + (left - step);
        const msg = `⏩ Speed Up: 1 min off ${bird.name}'s DNA test — ${formatDuration(left - step)} left.`;
        this.toast(msg, 'good', '🧬');
        this.emitChange('speedUp');
        return { ok: true, message: msg };
      }
      if (bird.sex !== 'male' && bird.sex !== 'female') bird.sex = deterministicSex(String(bird.id));
      bird.sexKnown = true;
      bird.dnaTestAtMs = null;
      const msg = `⏩ Speed Up: DNA test done — ${bird.name} is ${bird.sex === 'male' ? 'male' : 'female'}!`;
      this.fx('dnaResult', { birdId: bird.id });
      this.toast(msg, 'good', '🧬');
      this.emitChange('speedUp');
      return { ok: true, message: msg };
    }
    return { ok: false, error: 'Nothing to speed up.' };
  }

  // ---- Debug helpers for tests / local QA (not exposed in production UI) -------------

  /** For QA: add a test bird to the active room. */
  qaAddBird(overrides: Partial<Pigeon> & { roomId?: BirdRoomId; origin?: Pigeon['origin']; morph?: MorphId } = {}): Pigeon {
    const bird = createBird(
      this.state,
      {
        roomId: overrides.roomId ?? this.state.activeRoomId,
        origin: overrides.origin ?? 'wild',
        morph: overrides.morph ?? 'checker',
        ailment: overrides.ailment ?? 'none',
        lifeStage: overrides.lifeStage ?? 'adult',
        health: overrides.health ?? 100,
        happiness: overrides.happiness ?? 80,
        trust: overrides.trust ?? 30,
        pos: overrides.pos,
        name: overrides.name,
      },
      () => 0.42,
    );
    Object.assign(bird, overrides);
    this.state.birds.push(bird);
    this.emitChange('qa');
    return bird;
  }
}

/** v1.5: short text for task reward notes, e.g. " (+5 XP, +1 RP)". */
function taskRewardNote(r: { xp: number; rp: number }): string {
  if (r.xp <= 0 && r.rp <= 0) return '';
  const parts: string[] = [];
  if (r.xp > 0) parts.push(`+${r.xp} XP`);
  if (r.rp > 0) parts.push(`+${r.rp} RP`);
  return ` (${parts.join(', ')})`;
}

function CATALOG_MORPH_NAME(morph: MorphId): string {
  const names: Record<string, string> = {
    blue_bar: 'Blue Bar', checker: 'Checker', t_pattern: 'T-Pattern', red_bar: 'Red Bar', grizzle: 'Grizzle', pied: 'Pied', ash_red: 'Ash Red', solid_white: 'Solid White',
    fantail: 'Fantail', jacobin: 'Jacobin', frillback: 'Frillback', lahore: 'Lahore', archangel: 'Archangel',
  };
  return names[morph] ?? morph;
}

/** Convenience helper for tests that want formatted recovery labels. */
export function recoveryLabel(bird: Pigeon, nowMs: number): string {
  if (!bird.healCompleteAtMs) return '—';
  return formatDuration(Math.max(0, bird.healCompleteAtMs - nowMs));
}

export { ALL_ACTIVITIES, ACTIVITY_IDS, ATTITUDE_IDS };
