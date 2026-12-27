import { BALANCE, healDurationMs, xpForNextLevel } from '../data/balance';
import { AILMENTS, EVENT_RELEASE_RELEASE_LOCK_TEXT } from '../data/ailments';
import { DROPPINGS, isDroppingTypeId } from '../data/droppings';
import { droppingCardHtml, droppingChartHtml } from './droppingInspector';
import { BREAD_HAZARD, FOODS, PLAYABLE_FOOD_IDS } from '../data/foods';
import { CITY_ZONES, CITY_ZONE_IDS, cityZoneDef } from '../data/cityZones';
import { MEDS, MED_IDS, isWaterCourseAilment, waterCourseStages } from '../data/meds';
import { BASIC_FURNITURE_IDS, BENCH_TOOLS, BUSYWORK_UPGRADES, CATALOG, LEGENDARY_DECOR_IDS, LEGENDARY_POOL, MYSTERY_CRATE_IDS, PALETTES, SEASONAL_DECOR_IDS, SEASON_LABELS, getCatalogItem, itemTier, poolOdds, tierForPrice } from '../data/catalog';
import { ACTIVITIES, ATTITUDES, ID_BAND_COLORS, MORPHS } from '../data/breeds';
import { BLEACH_WARNING, FIELD_GUIDE, REHABBER_DISCLAIMER, SAFETY_STANCE_SHORT } from '../data/fieldGuide';
import { FIRST_PLAY_GUIDE, clampGuideStep } from '../data/firstPlayGuide';
import { APP_BYLINE, APP_TITLE, APP_VERSION, CREATOR_TAG, STUDIO_BADGE } from '../data/branding';
import { aboutSectionHtml } from '../data/about';
import { BUILD_TARGET, qaModeEnabled } from '../platform/target';
import { getContagionChecklist, isContagiousActive, isQuarantined, outbreakCauseFor } from '../systems/contagion';
import { WEATHER_LOOKS, WEATHER_PRESETS, isWeatherPreset } from '../engine/weatherSystem';
import { adoptionBlockedMessage, adoptionEligibility, birdCardExitChoice, isParentRaisingYoung, needsFinalCheck, ownSanctuaryResident, releaseBlockedMessage, releaseEligibility, type ReleaseEligibility } from '../systems/genetics';
import { ADOPTER_EXPERIENCE, ADOPTER_HOME, adoptionApplicantsFor, adoptionNeeds, adoptionNeedsLabels, applicantTraitsLine, type AdopterApplicant } from '../data/adoption';
import { sexLabel } from '../systems/sex';
import { CLOUD_ACCOUNTS_ENABLED, type CloudStatus } from '../systems/cloudSave';
import { dayKey, formatDuration, seasonFor } from '../state/clock';
import { roomCapacity, roomExpansionTier } from '../state/factories';
import { previewPet, previewTug } from '../systems/interactions';
import { ACHIEVEMENT_DEFS, freeSpinCount } from '../systems/draws';
import type { CityZoneId, DrawQueueItem, FoodId, ItemTier, MorphId, Pigeon, RoomZoneId, WeatherPreset } from '../state/types';
import type { DrawQueueItem as DrawItem } from '../state/types';
import { Store } from '../state/store';
import { barHtml, birdPortrait, esc, foodEmoji, foodShort, itemBlurb, itemEmoji, itemName, morphEmoji, morphName, rewardNote, showToast, tierBadge } from './helpers';
import { epicWheel, landingAngle, legendaryWheel, spinProgress, wheelFaceSvg, WHEEL_POINTER_SVG } from './spinWheel';

export type ModalKind =
  | 'none' | 'welcome' | 'store' | 'roster' | 'album' | 'trophies' | 'bird' | 'roomPicker' | 'weather' | 'outbreak' | 'guide' | 'firstGuide' | 'settings' | 'scout' | 'bait' | 'release' | 'adopt' | 'adoptThanks' | 'draw' | 'levelGift' | 'daily' | 'breadTip' | 'tug';

/** v1.21: data shown on the adoption thank-you card (the bird in its new home). */
export interface AdoptThanks {
  birdName: string;
  birdMorph: MorphId;
  mateName: string | null;
  mateMorph: MorphId | null;
  applicant: AdopterApplicant;
  rp: number;
  xp: number;
}

type StoreTab = 'shop' | 'gacha' | 'bin' | 'pantry';
type Rotation = 0 | 90 | 180 | 270;

export interface ModalActions {
  openBench(birdId?: string): void;
  startDecorPlace(itemId: string): void;
  onCityStarted(): void;
  confirmRelease(birdId: string): void;
  /** v1.21: adopt a Sanctuary Resident and play the adoption goodbye cutscene and thank-you card. */
  confirmAdopt?: (birdId: string, applicantId: string) => void;
  /** v1.23 cloud save: account actions from Settings. v1.32: Facebook login. */
  cloudSignInFacebook?: () => void;
  cloudSyncNow?: () => void;
  cloudSignOut?: () => void;
  refreshAll(): void;
  afterSettings(): void;
  afterReset(): void;
  afterImport(): void;
  onDrawResolved(): void;
  onDrawQueued?: () => void;
  /** v1.13: called after any modal closes, so queued rewards (draws, level gifts) can show next. */
  onModalClosed?: () => void;
  /** v1.6: optional sound hook for UI-only effects (wheel ticks). v1.13: optional pitch bias. */
  onSfx?: (name: string, pitchBias?: number) => void;
  /** Play a test chime after unlocking audio and return a status line for Settings. */
  testSound?: () => string;
}

function daysHash(): string {
  return 'wave1';
}
void daysHash;

/** v1.58 Play: tug-of-war mini-game tuning. Gentle: no timer, no fail, and the bird eases off as you pull. */
export const TUG = {
  start: 35, // pull 0..100; 100 puts the twig in the player's hand (win)
  tapGain: 6,
  minPull: 12, // the bird never drags the twig further than this
  firstStrength: 4.5,
  strengthEase: 0.35, // each bird tug is a little weaker, so slow tappers still win
  minStrength: 1.6,
  pullDelayMs: 800,
  pullJitterMs: 350,
};

interface TugGains {
  ok: boolean;
  error?: string;
  happinessGain?: number;
  trustGain?: number;
  xpGained?: number;
  rpGained?: number;
  combo?: { count: number; label: string; icon: string; rp: number } | null;
}

interface TugState {
  pull: number;
  status: 'playing' | 'won' | 'blocked';
  strength: number;
  taps: number;
  timer: number | null;
  message: string;
  gains: TugGains | null;
}

export class Modals {
  private container: HTMLElement;
  private store: Store;
  private actions: ModalActions;
  private kind: ModalKind = 'none';
  private panel: HTMLElement | null = null;

  // local UI state
  private storeTab: StoreTab = 'shop';
  private birdId: string | null = null;
  private guideOpen: Record<string, boolean> = {};
  private resetStep = 0;
  private backupConfirm = false;
  private importConfirm = false;
  private importError = '';
  private importDraft = '';
  private movePrompt: { birdId: string; target: RoomZoneId; mateId?: string; mateName?: string } | null = null;
  private scoutFood: FoodId | null = null;
  private scoutZone: CityZoneId | null = null;
  // v1.41: cards the player actually tapped in this open Scout panel (the First Play Guide
  // requires a real pick of the place and the bait instead of accepting the defaults).
  private scoutZonePicked: CityZoneId | null = null;
  private scoutBaitPicked: FoodId | null = null;
  private releaseBirdId: string | null = null;
  private releaseStep: 1 | 2 = 1;
  private adoptBirdId: string | null = null;
  private adoptThanks: AdoptThanks | null = null;
  // v1.23 cloud save (account) state and last rendered signature.
  private cloud: CloudStatus = { configured: false, signedIn: false, displayName: null, phase: 'off', message: '', lastSyncedAtMs: null };
  private cloudSig = '';
  private drawItem: DrawItem | null = null;
  private drawSpinTimer: number | null = null;
  private drawSpinRaf: number | null = null;
  // v1.58 Play: tug-of-war mini-game state (its timer is cleared on close).
  private tugBirdId: string | null = null;
  private tug: TugState | null = null;
  // v1.13 level-up gift state
  private levelGiftLevel = 1;
  private levelGiftPicked: number | null = null;
  private levelGiftReward: { icon: string; label: string } | null = null;
  private dailyBagReward: { icon: string; label: string } | null = null;
  private busy = false;

  constructor(container: HTMLElement, store: Store, actions: ModalActions) {
    this.container = container;
    this.store = store;
    this.actions = actions;
    this.container.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.classList.contains('modal-backdrop') && this.kind !== 'draw' && this.kind !== 'levelGift' && this.kind !== 'breadTip' && this.kind !== 'bait' && this.kind !== 'welcome' && this.kind !== 'tug') this.close();
    });
  }

  get currentKind(): ModalKind {
    return this.kind;
  }

  /** v1.41: zone and bait tapped in the open Scout panel (null until tapped). */
  get guideScoutPicks(): { zone: CityZoneId | null; bait: FoodId | null } {
    return { zone: this.scoutZonePicked, bait: this.scoutBaitPicked };
  }

  isOpen(): boolean {
    return this.kind !== 'none';
  }

  close(): void {
    const wasOpen = this.kind !== 'none';
    this.clearDrawSpin();
    this.stopTug();
    this.kind = 'none';
    this.birdId = null;
    this.movePrompt = null;
    this.releaseBirdId = null;
    this.adoptBirdId = null;
    this.adoptThanks = null;
    this.levelGiftPicked = null;
    this.levelGiftReward = null;
    this.dailyBagReward = null;
    this.container.innerHTML = '';
    this.panel = null;
    if (wasOpen) this.actions.onModalClosed?.();
  }

  private paint(html: string, cls = '', dismissible = true): void {
    this.container.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel ${cls}" role="dialog" aria-modal="true">
          ${dismissible ? '<button type="button" class="icon-btn modal-close" data-modal-close aria-label="Close">✕</button>' : ''}
          ${html}
        </div>
      </div>`;
    this.panel = this.container.querySelector('.modal-panel');
    this.container.querySelector('[data-modal-close]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.close();
    });
  }

  private repaint(scrollTop = 0): void {
    this.rerender();
    if (this.panel) this.panel.scrollTop = scrollTop;
  }

  /** Repaint the open panel in place and keep its scroll position (store purchases, toggles). */
  private repaintScroll(): void {
    this.repaint(this.panel?.scrollTop ?? 0);
  }

  private rerender(): void {
    switch (this.kind) {
      case 'welcome': this.renderWelcome(); break;
      case 'store': this.renderStore(); break;
      case 'roster': this.renderRoster(); break;
      case 'album': this.renderAlbum(); break;
      case 'trophies': this.renderTrophies(); break;
      case 'bird': this.renderBird(); break;
      case 'roomPicker': this.renderRoomPicker(); break;
      case 'weather': this.renderWeather(); break;
      case 'outbreak': this.renderOutbreak(); break;
      case 'guide': this.renderGuide(); break;
      case 'firstGuide': this.renderFirstGuide(); break;
      case 'settings': this.renderSettings(); break;
      case 'scout': this.renderScout(); break;
      case 'bait': this.renderBait(); break;
      case 'release': this.renderRelease(); break;
      case 'adopt': this.renderAdopt(); break;
      case 'adoptThanks': this.renderAdoptThanks(); break;
      case 'daily': this.renderDaily(); break;
      case 'tug': this.renderTug(); break;
      default: break;
    }
  }

  onStoreChange(reason: string): void {
    if (this.kind === 'none' || reason === 'tick') return;
    if (this.kind === 'store' || this.kind === 'roster' || this.kind === 'album' || this.kind === 'trophies' || this.kind === 'roomPicker' || this.kind === 'weather' || this.kind === 'outbreak' || this.kind === 'bird' || this.kind === 'adopt' || this.kind === 'daily') {
      const scroll = this.panel?.scrollTop ?? 0;
      if (this.kind === 'bird') {
        const b = this.store.state.birds.find((x) => x.id === this.birdId);
        if (!b) { this.close(); return; }
      }
      this.rerender();
      if (this.panel) this.panel.scrollTop = scroll;
    }
  }

  private bind(selector: string, fn: (el: HTMLElement, e: Event) => void): void {
    this.container.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        fn(el, e);
      });
    });
  }

  private toastResult(res: { ok: boolean; error?: string; message?: string }, okIcon = '✅'): void {
    if (!res.ok && res.error) showToast(res.error, 'warn', '⚠️');
    else if (res.ok && res.message) showToast(res.message, 'good', okIcon);
  }

  // =====================================================================================
  // Store & Toy Bin & Pantry
  // =====================================================================================

  openStore(tab: StoreTab = 'shop'): void {
    this.kind = 'store';
    this.storeTab = tab;
    this.rerender();
  }

  renderStore(): void {
    const tab = this.storeTab;
    // v1.6: show available free spins on the Gacha tab so they are easy to find from the Shop tab.
    const freeSpins = freeSpinCount(this.store.state);
    const gachaTabCls = `tab-btn ${tab === 'gacha' ? 'on' : ''}${freeSpins > 0 ? ' has-free-spin' : ''}`;
    const gachaTabAria = freeSpins > 0 ? ` aria-label="Gacha — ${freeSpins} free spin${freeSpins === 1 ? '' : 's'} available"` : '';
    const html = `
      <div class="modal-head">
        <div><div class="modal-kicker">Room supply cupboard</div><h2>Store & Pantry</h2></div>
      </div>
      <div class="tab-row" role="tablist">
        <button type="button" class="tab-btn ${tab === 'shop' ? 'on' : ''}" data-store-tab="shop">🛍️ Shop</button>
        <button type="button" class="${gachaTabCls}"${gachaTabAria} data-store-tab="gacha">🎰 Gacha${freeSpins > 0 ? ` <span class="tab-free" aria-hidden="true">Free ×${freeSpins}</span>` : ''}</button>
        <button type="button" class="tab-btn ${tab === 'bin' ? 'on' : ''}" data-store-tab="bin">🧸 Toy Bin</button>
        <button type="button" class="tab-btn ${tab === 'pantry' ? 'on' : ''}" data-store-tab="pantry">🌾 Pantry</button>
      </div>
      <div class="modal-body">${tab === 'shop' ? this.storeShopHtml() : tab === 'gacha' ? this.storeGachaHtml() : tab === 'bin' ? this.storeBinHtml() : this.storePantryHtml()}</div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-store-tab]', (el) => {
      this.storeTab = (el.dataset.storeTab as StoreTab) ?? 'shop';
      this.rerender();
    });
    if (tab === 'shop') this.bindShop();
    else if (tab === 'gacha') this.bindGacha();
    else if (tab === 'bin') this.bindBin();
    else this.bindPantry();
  }

  private storeShopHtml(): string {
    const st = this.store.state;
    const rp = st.rescuePoints;
    const foodRows = PLAYABLE_FOOD_IDS.map((id) => {
      const f = FOODS[id];
      const can = rp >= f.cost;
      const tier = tierForPrice(f.cost);
      return `<div class="shop-row" data-tier="${tier}">
        <span class="shop-emoji">${f.emoji}</span>
        <div class="shop-info"><strong>${esc(f.name)} ${tierBadge(tier)}</strong><small>${esc(f.cityAttraction)}</small><span class="shop-meta">+${f.stack} per bundle · Pantry: ${st.pantry[id] ?? 0}</span></div>
        <button type="button" class="btn btn-buy" data-buy-food="${id}" ${can ? '' : 'disabled'}>${f.cost} RP</button>
      </div>`;
    }).join('');
    const toolRows = BENCH_TOOLS.map((t) => {
      const owned = st.ownedTools.includes(t.id);
      const tier = tierForPrice(t.price);
      return `<div class="shop-row" data-tier="${tier}">
        <span class="shop-emoji">${t.emoji}</span>
        <div class="shop-info"><strong>${esc(t.name)} ${tierBadge(tier)}</strong><small>${esc(t.blurb)}</small><span class="shop-meta">${esc(t.effect)}</span></div>
        ${owned ? '<span class="owned-tag">Owned ✓</span>' : `<button type="button" class="btn btn-buy" data-buy-tool="${t.id}" ${rp >= t.price ? '' : 'disabled'}>${t.price} RP</button>`}
      </div>`;
    }).join('');
    const sprayerOwned = st.ownedTools.includes('fine_mist_sprayer');
    const sprayerTier = tierForPrice(BALANCE.SHOP.fineMistSprayer);
    const sprayerRow = `<div class="shop-row" data-tier="${sprayerTier}">
        <span class="shop-emoji">🧴</span>
        <div class="shop-info"><strong>Fine-Mist Vinegar Sprayer ${tierBadge(sprayerTier)}</strong><small>Unscented, bird-safe mist for spot-cleaning. Never bleach.</small><span class="shop-meta">Gentle cleaning spray</span></div>
        ${sprayerOwned ? '<span class="owned-tag">Owned ✓</span>' : `<button type="button" class="btn btn-buy" data-buy-sprayer ${rp >= BALANCE.SHOP.fineMistSprayer ? '' : 'disabled'}>${BALANCE.SHOP.fineMistSprayer} RP</button>`}
      </div>`;
    const upgradeRows = BUSYWORK_UPGRADES.map((u) => {
      const owned = st.ownedTools.includes(u.id);
      const tier = tierForPrice(u.price);
      return `<div class="shop-row" data-tier="${tier}">
        <span class="shop-emoji">${u.emoji}</span>
        <div class="shop-info"><strong>${esc(u.name)} ${tierBadge(tier)}</strong><small>${esc(u.blurb)}</small><span class="shop-meta">${esc(u.effect)}</span></div>
        ${owned ? '<span class="owned-tag">Installed ✓</span>' : `<button type="button" class="btn btn-buy" data-buy-upgrade="${u.id}" ${rp >= u.price ? '' : 'disabled'}>${u.price} RP</button>`}
      </div>`;
    }).join('');
    const tier = st.carrierTier;
    let carrierHtml = '';
    if (tier < 3) {
      const next = tier === 1 ? 2 : 3;
      const price = next === 2 ? BALANCE.SHOP.carrierTier2 : BALANCE.SHOP.carrierTier3;
      const label = next === 2 ? '2-Slot Soft Carrier' : '3-Slot Rigid Vet Crate';
      const desc = next === 2 ? 'Carry two rescued birds per scouting trip.' : 'Carry three birds, with a sealed divider against in-carrier contagion.';
      const cTier = tierForPrice(price);
      carrierHtml = `<div class="shop-row" data-tier="${cTier}">
        <span class="shop-emoji">🧺</span>
        <div class="shop-info"><strong>${label} ${tierBadge(cTier)}</strong><small>${desc}</small><span class="shop-meta">Current carrier: ${tier} slot${tier > 1 ? 's' : ''}</span></div>
        <button type="button" class="btn btn-buy" data-buy-carrier="${next}" ${rp >= price ? '' : 'disabled'}>${price} RP</button>
      </div>`;
    } else {
      carrierHtml = `<div class="shop-row" data-tier="blue"><span class="shop-emoji">🧺</span><div class="shop-info"><strong>3-Slot Rigid Vet Crate ${tierBadge('blue')}</strong><small>Top carrier with sealed divider.</small></div><span class="owned-tag">Owned ✓</span></div>`;
    }
    const wrapRows = Object.entries(BALANCE.WRAP_STYLES).map(([id, w]) => {
      const owned = st.ownedWrapStyles.includes(id);
      const cost = BALANCE.SHOP.wraps[id] ?? 45;
      const wTier = tierForPrice(cost);
      return `<div class="shop-row shop-row-slim" data-tier="${wTier}">
        <span class="shop-emoji">🎀</span>
        <div class="shop-info"><strong>${esc(w.name)} vet wrap ${tierBadge(wTier)}</strong><small>Cosmetic wrap style for wing and leg recovery.</small></div>
        ${owned ? '<span class="owned-tag">Owned ✓</span>' : `<button type="button" class="btn btn-buy" data-buy-wrap="${id}" ${rp >= cost ? '' : 'disabled'}>${cost} RP</button>`}
      </div>`;
    }).join('');
    const medRows = MED_IDS.map((id) => {
      const m = MEDS[id];
      const charges = st.medCharges?.[id] ?? 0;
      const mTier = tierForPrice(m.price);
      return `<div class="shop-row shop-row-slim" data-tier="${mTier}">
        <span class="shop-emoji">${m.emoji}</span>
        <div class="shop-info"><strong>${esc(m.name)} ${tierBadge(mTier)}</strong><small>${esc(m.symptomTag)}</small><span class="shop-meta">In cabinet: x${charges} · ${m.charges} charges per bottle · Stylized game medicine</span></div>
        <button type="button" class="btn btn-buy" data-buy-med="${id}" ${rp >= m.price ? '' : 'disabled'}>${m.price} RP</button>
      </div>`;
    }).join('');
    const r2 = st.room2Unlocked
      ? '<span class="owned-tag">Unlocked ✓</span>'
      : `<button type="button" class="btn btn-buy" data-buy-room2 ${rp >= BALANCE.SHOP.room2 ? '' : 'disabled'}>${BALANCE.SHOP.room2} RP</button>`;
    const av = st.aviaryUnlocked
      ? '<span class="owned-tag">Unlocked ✓</span>'
      : `<button type="button" class="btn btn-buy" data-buy-aviary ${rp >= BALANCE.SHOP.aviary ? '' : 'disabled'}>${BALANCE.SHOP.aviary} RP</button>`;
    const basicRows = BASIC_FURNITURE_IDS.map((id) => {
      const def = CATALOG[id];
      const price = BALANCE.SHOP.basicFurniture[id] ?? 0;
      const bTier = itemTier(id);
      return `<div class="shop-row" data-tier="${bTier}">
        <span class="shop-emoji">${def.emoji}</span>
        <div class="shop-info"><strong>${esc(def.name)} ${tierBadge(bTier)}</strong><small>${esc(def.blurb)}</small><span class="shop-meta">${def.kind === 'furniture' ? `${def.w}×${def.d} tiles` : 'Loose toy'} · goes to Toy Bin</span></div>
        <button type="button" class="btn btn-buy" data-buy-furniture="${id}" ${rp >= price ? '' : 'disabled'}>${price} RP</button>
      </div>`;
    }).join('');
    const nowSeason = seasonFor(this.store.now());
    const god = st.settings.godMode;
    const speedUps = st.speedUps ?? 0;
    const speedUpPrice = BALANCE.SPEED_UP.price;
    const speedUpSection = `<section class="shop-section"><h3>⏩ Speed Ups</h3>
        <div class="bin-note">A Speed Up takes 1 minute off one wait: a recovery rest, a treated-water timer or a DNA test. If less than 1 minute is left, it ends the wait. Use it from the bird's card or the Check-Up step card. Every new keeper starts with ${BALANCE.SPEED_UP.starter}; you have <strong>×${speedUps}</strong>.</div>
        <div class="shop-row shop-row-slim"><span class="shop-emoji">⏩</span><div class="shop-info"><strong>Speed Up</strong><small>Takes 1 min off one bird's wait: recovery rest, treated-water timer or DNA test.</small></div><button type="button" class="btn btn-buy" data-buy-speedup ${god || rp >= speedUpPrice ? '' : 'disabled'}>${speedUpPrice} RP</button></div>
      </section>`;
    const seasonalRows = SEASONAL_DECOR_IDS.map((id) => {
      const def = CATALOG[id];
      const price = BALANCE.SHOP.seasonalFurniture[id] ?? 0;
      const sTier = itemTier(id);
      const season = def.season ?? nowSeason;
      const inSeason = season === nowSeason;
      const seasonLabel = SEASON_LABELS[season];
      const canBuy = inSeason || god;
      const meta = inSeason
        ? `In season now · ${def.w}×${def.d} tile · goes to Toy Bin`
        : god
          ? `Out of season (back in ${seasonLabel}) · God mode can buy it now`
          : `Out of season · returns in ${seasonLabel}`;
      const action = canBuy
        ? `<button type="button" class="btn btn-buy" data-buy-seasonal="${id}" ${god || rp >= price ? '' : 'disabled'}>${price} RP</button>`
        : `<span class="owned-tag">Back in ${seasonLabel}</span>`;
      return `<div class="shop-row" data-tier="${sTier}" data-seasonal="${id}" data-in-season="${inSeason ? '1' : '0'}">
        <span class="shop-emoji">${def.emoji}</span>
        <div class="shop-info"><strong>${esc(def.name)} ${tierBadge(sTier)}${inSeason ? ' <span class="qty-tag">In season</span>' : ''}</strong><small>${esc(def.blurb)}</small><span class="shop-meta">${esc(meta)}</span></div>
        ${action}
      </div>`;
    }).join('');
    const expansionRows = (['room_1', 'room_2', 'aviary_1'] as const).map((rid) => {
      const r = st.rooms[rid];
      if (!r) return '';
      const unlocked = rid === 'room_1' || (rid === 'room_2' ? st.room2Unlocked : st.aviaryUnlocked);
      const tier = roomExpansionTier(st, rid);
      const cap = roomCapacity(st, rid);
      const exp = BALANCE.ROOM_EXPANSION;
      const maxCap = BALANCE.ROOM_CAP + exp.slotsPerTier * exp.maxTier;
      let action = '';
      if (!unlocked) action = '<span class="owned-tag">Unlock the room first</span>';
      else if (tier >= exp.maxTier) action = `<span class="owned-tag">Max ${cap} slots ✓</span>`;
      else {
        const cost = exp.costs[tier];
        action = `<button type="button" class="btn btn-buy" data-buy-expansion="${rid}" ${rp >= cost ? '' : 'disabled'}>${cost} RP</button>`;
      }
      const label = tier > 0 ? `Tier ${tier}/${exp.maxTier}` : `Tier 1 of ${exp.maxTier}`;
      return `<div class="shop-row"><span class="shop-emoji">📐</span><div class="shop-info"><strong>${esc(r.name)} Expansion · ${label}</strong><small>Adds +${exp.slotsPerTier} bird slots to this room. Now ${cap} of ${maxCap} slots.</small></div>${action}</div>`;
    }).join('');
    return `
      <div class="bin-note tier-key">Item ranks: ${tierBadge('green')} Common · ${tierBadge('blue')} Rare · ${tierBadge('gold')} Legendary. Earn RP from care tasks and spend it here!</div>
      <section class="shop-section"><h3>🌾 Foods</h3>${foodRows}</section>
      <section class="shop-section"><h3>🪑 Basic furniture & toys</h3><div class="bin-note">Starter pieces for RP. Bought items go to your Toy Bin, then place them in Decorate.</div>${basicRows}</section>
      <section class="shop-section"><h3>🍂 Seasonal loft decor</h3><div class="bin-note">One cozy piece for each real-world season. Only the piece that matches your device's date is for sale; the others come back each year. Bought pieces are yours to keep and place any time, in any room. ${esc(SEASON_LABELS[nowSeason])} is here now.</div>${seasonalRows}</section>
      <section class="shop-section"><h3>🩺 Care Bench tools</h3>${toolRows}</section>
      <section class="shop-section"><h3>🧴 Cleaning & Sanctuary upgrades</h3>${sprayerRow}${upgradeRows}</section>
      <section class="shop-section"><h3>🧺 Carrier</h3>${carrierHtml}</section>
      <section class="shop-section"><h3>🎀 Vet wrap styles</h3>${wrapRows}</section>
      <section class="shop-section"><h3>🧴 Med Cabinet bottles</h3><div class="bin-note">Each bottle holds 5 charges. A charge is only used on a correct match. Wrong picks cost nothing. Empty bottle and low on RP? The Care Bench gives one free Clinic Sample Dose per bottle each day (only when RP is below the bottle price).</div>${medRows}</section>
      ${speedUpSection}
      <section class="shop-section"><h3>🎟️ Daily extras</h3><div class="bin-note">Turn surplus RP into one extra Enrichment Draw per day. Limit 1 per day.</div><div class="shop-row"><span class="shop-emoji">🎟️</span><div class="shop-info"><strong>Enrichment Ticket</strong><small>Adds one rescue toward your next Enrichment Draw (every 3).</small></div><button type="button" class="btn btn-buy" data-buy-ticket ${rp >= BALANCE.SHOP.enrichmentTicket ? '' : 'disabled'}>${BALANCE.SHOP.enrichmentTicket} RP</button></div></section>
      <section class="shop-section"><h3>🏠 Rooms</h3>
        <div class="shop-row">
          <span class="shop-emoji">🏠</span>
          <div class="shop-info"><strong>Rescue Room 2</strong><small>A second rescue room (12 bird slots, expandable to 20) with its own bowls, decor and outbreak state. Shared pantry, Toy Bin and tokens.</small></div>
          ${r2}
        </div>
        <div class="shop-row"><span class="shop-emoji">🌤️</span><div class="shop-info"><strong>Outdoor Aviary</strong><small>A sunny screened flight aviary for healthy grown-up residents. Own bowls and decor; unlocked birds hop into joyful flights. Unlock adds a free Seed Bowl + Water Bowl to the Toy Bin.</small></div>${av}</div>
      </section>
      <section class="shop-section"><h3>📐 Room expansions</h3><div class="bin-note">Add +${BALANCE.ROOM_EXPANSION.slotsPerTier} bird slots to a room. Two tiers per room (${BALANCE.ROOM_CAP} → ${BALANCE.ROOM_CAP + BALANCE.ROOM_EXPANSION.slotsPerTier} → ${BALANCE.ROOM_CAP + BALANCE.ROOM_EXPANSION.slotsPerTier * BALANCE.ROOM_EXPANSION.maxTier} slots).</div>${expansionRows}</section>`;
  }

  private bindShop(): void {
    this.bind('[data-buy-furniture]', (el) => {
      const res = this.store.buyFurniture(el.dataset.buyFurniture!);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that item.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-seasonal]', (el) => {
      const res = this.store.buySeasonalFurniture(el.dataset.buySeasonal!);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that item.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-food]', (el) => {
      const res = this.store.buyFood(el.dataset.buyFood as FoodId);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-tool]', (el) => {
      const res = this.store.buyTool(el.dataset.buyTool!);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-upgrade]', (el) => {
      const res = this.store.buyUpgrade(el.dataset.buyUpgrade!);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-sprayer]', () => {
      const res = this.store.buyFineMistSprayer();
      if (!res.ok) showToast(res.error ?? 'Cannot buy that.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-carrier]', (el) => {
      const res = this.store.buyCarrierTier(Number(el.dataset.buyCarrier) === 3 ? 3 : 2);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-wrap]', (el) => {
      const res = this.store.buyWrapStyle(el.dataset.buyWrap!);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-med]', (el) => {
      const res = this.store.buyMed(el.dataset.buyMed as any);
      if (!res.ok) showToast(res.error ?? 'Cannot buy that bottle.', 'warn', '⚠️');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-speedup]', () => {
      const res = this.store.buySpeedUp();
      if (!res.ok) showToast(res.error ?? 'Cannot buy a Speed Up.', 'warn', '⏩');
      else this.actions.onSfx?.('buy');
      this.repaintScroll();
    });
    this.bind('[data-buy-expansion]', (el) => {
      const res = this.store.buyRoomExpansion(el.dataset.buyExpansion as RoomZoneId);
      if (!res.ok) showToast(res.error ?? 'Cannot expand that room.', 'warn', '⚠️');
      else {
        this.actions.onSfx?.('buy');
        showToast(res.message ?? 'Room expanded!', 'good', '🏠');
      }
      this.repaintScroll();
    });
    this.bind('[data-buy-room2]', () => {
      const res = this.store.unlockRoom2();
      if (!res.ok) showToast(res.error ?? 'Cannot unlock yet.', 'warn', '⚠️');
      else this.actions.onSfx?.('unlock');
      this.repaintScroll();
    });
    this.bind('[data-buy-aviary]', () => {
      const res = this.store.unlockAviary();
      if (!res.ok) showToast(res.error ?? 'Cannot unlock yet.', 'warn', '⚠️');
      else this.actions.onSfx?.('unlock');
      this.repaintScroll();
    });
    this.bind('[data-buy-ticket]', () => {
      const res = this.store.buyEnrichmentTicket();
      if (!res.ok) { showToast(res.error ?? 'Cannot buy the ticket.', 'warn', '🎟️'); this.repaintScroll(); return; }
      this.actions.onSfx?.('buy');
      if (res.drawQueued) { this.close(); this.actions.onDrawQueued?.(); }
      else this.repaintScroll();
    });
  }

  /** v1.4: Gacha tab. On-demand Legendary spin plus the Golden Feather Token shelf. */
  private storeGachaHtml(): string {
    const st = this.store.state;
    const tokens = st.goldenTokens;
    const epicSpins = st.epicSpins ?? 0;
    const G = BALANCE.GACHA;
    const goldPct = Math.round(G.epicGoldChance * 100);
    const bluePct = Math.round(G.epicBlueChance * 100);
    const greenPct = Math.max(0, 100 - goldPct - bluePct);
    const epicSection = `<section class="shop-section shop-epic"><h3>✨ Epic Spin · New Keeper Gift</h3>
        <div class="bin-note">Every new keeper starts with <strong>${G.starterEpicSpins} free Epic Spin</strong>. An Epic Spin can give a <strong>gold Legendary</strong> item (${goldPct}% chance), a blue Rare item (${bluePct}%), or a green Common item (${greenPct}%). You have <strong>${epicSpins} Epic Spin${epicSpins === 1 ? '' : 's'}</strong> left.</div>
        <div class="shop-row shop-row-epic" data-tier="gold">
          <span class="shop-emoji">✨</span>
          <div class="shop-info"><strong>Epic Spin ${tierBadge('gold')}</strong><small>${epicSpins > 0 ? 'Try your luck for a gold Legendary decor piece or Mystery Rescue Crate.' : 'No Epic Spins left right now. Keep an eye out for free spins.'}</small><span class="shop-meta">${goldPct}% Legendary · ${bluePct}% Rare · ${greenPct}% Common</span></div>
          <button type="button" class="btn btn-buy btn-epic" data-gacha-epic ${epicSpins > 0 ? '' : 'disabled'}>${epicSpins > 0 ? `Spin · Free ×${epicSpins}` : 'None left'}</button>
        </div>
      </section>`;
    const spinCost = BALANCE.TOKENS.legendarySpinCost;
    const pityLeft = Math.max(0, BALANCE.DRAWS.legendaryHardPity - st.legendaryPityCounter);
    const oddsHtml = poolOdds(LEGENDARY_POOL).map((e) => `${esc(e.name)} ${e.pct}`).join(' · ');
    const decorRows = LEGENDARY_DECOR_IDS.map((id) => {
      const def = CATALOG[id];
      const cost = BALANCE.TOKENS.legendaryDecorCost;
      const owned = st.ownedLegendaries.includes(id);
      return `<div class="shop-row" data-tier="gold">
        <span class="shop-emoji">${def.emoji}</span>
        <div class="shop-info"><strong>${esc(def.name)} ${tierBadge('gold')}</strong><small>${esc(def.blurb)}</small><span class="shop-meta">Legendary decor · ${def.w}×${def.d} tiles</span></div>
        ${owned ? '<span class="owned-tag">Owned ✓</span>' : `<button type="button" class="btn btn-buy" data-token-decor="${id}" ${tokens >= cost ? '' : 'disabled'}>${cost} 🪙</button>`}
      </div>`;
    }).join('');
    const crateRows = MYSTERY_CRATE_IDS.map((id) => {
      const def = CATALOG[id];
      const cost = BALANCE.TOKENS.mysteryCrateCost;
      return `<div class="shop-row" data-tier="gold">
        <span class="shop-emoji">${def.emoji}</span>
        <div class="shop-info"><strong>${esc(def.name)} ${tierBadge('gold')}</strong><small>${esc(def.blurb)}</small><span class="shop-meta">Mystery Rescue Crate · arrives at the door</span></div>
        <button type="button" class="btn btn-buy" data-token-crate="${id}" ${tokens >= cost ? '' : 'disabled'}>${cost} 🪙</button>
      </div>`;
    }).join('');
    const packRow = (kind: 'choice_pack' | 'twig_pack', emoji: string, name: string, desc: string, cost: number) =>
      `<div class="shop-row" data-tier="blue"><span class="shop-emoji">${emoji}</span><div class="shop-info"><strong>${name} ${tierBadge('blue')}</strong><small>${desc}</small></div><button type="button" class="btn btn-buy" data-token-pack="${kind}" ${tokens >= cost ? '' : 'disabled'}>${cost} 🪙</button></div>`;
    const freeLegendary = st.legendarySpins ?? 0;
    const canLegendarySpin = freeLegendary > 0 || tokens >= spinCost;
    const legendarySection = `<section class="shop-section shop-legendary"><h3>🌟 Legendary Spin Gacha</h3>
        <div class="bin-note">Every Legendary Spin gives a <strong>gold Legendary</strong> item: fancy decor for your room or a Mystery Rescue Crate with a new fancy bird. Every new keeper starts with <strong>${G.starterLegendarySpins} free Legendary Spin</strong>. After that, a spin costs ${spinCost} Golden Feather Tokens (you have <strong>🪙 ${tokens}</strong>). Tokens come from duplicate draws, crate exchanges and release rewards. Every ${BALANCE.DRAWS.legendaryHardPity}th spin gives an item you do not own yet${pityLeft > 0 ? ` (next guaranteed new item in ${pityLeft} spin${pityLeft === 1 ? '' : 's'})` : ' (your next spin is guaranteed new)'}. Duplicate decor turns into ${BALANCE.DRAWS.duplicateTokens.legendary} tokens. Duplicate crates let you keep a new bird or take ${BALANCE.DRAWS.duplicateTokens.legendary} tokens.</div>
        <div class="shop-row shop-row-legendary" data-tier="gold">
          <span class="shop-emoji">🎰</span>
          <div class="shop-info"><strong>Legendary Spin ${tierBadge('gold')}</strong><small>${freeLegendary > 0 ? `You have ${freeLegendary} free Legendary Spin${freeLegendary === 1 ? '' : 's'}! Try the golden gacha now.` : canLegendarySpin ? 'Spin the golden gacha for a gold Legendary item.' : `You need ${spinCost - tokens} more 🪙 for a spin. Win tokens from duplicate draws and releases.`}</small><span class="shop-meta">100% gold Legendary · ${LEGENDARY_DECOR_IDS.length} decor + ${MYSTERY_CRATE_IDS.length} Mystery Crates</span></div>
          <button type="button" class="btn btn-buy btn-legendary" data-gacha-spin ${canLegendarySpin ? '' : 'disabled'}>${freeLegendary > 0 ? `Spin · Free ×${freeLegendary}` : `Spin · ${spinCost} 🪙`}</button>
        </div>
        <details class="gacha-odds"><summary>See all ${LEGENDARY_POOL.length} Legendary items and their odds</summary><div class="shop-meta">${esc(oddsHtml)}</div></details>
      </section>`;
    return `
      ${epicSection}
      ${legendarySection}
      <section class="shop-section"><h3>🪶 Token shelf · pick your Legendary decor (${BALANCE.TOKENS.legendaryDecorCost} 🪙)</h3>${decorRows}</section>
      <section class="shop-section"><h3>🎁 Token shelf · Mystery Rescue Crates (${BALANCE.TOKENS.mysteryCrateCost} 🪙)</h3><div class="bin-note">Each crate brings a fresh fancy bird to your Rescue Room door. A duplicate crate lets you keep a second bird or take tokens.</div>${crateRows}</section>
      <section class="shop-section"><h3>🎁 Small token packs</h3>
        ${packRow('choice_pack', '🎁', 'Choice Pack', `One Uncommon or Rare Enrichment pick plus ${BALANCE.TOKENS.choicePackTwigs} fancy twig bundles.`, BALANCE.TOKENS.choicePackCost)}
        ${packRow('twig_pack', '🪵', 'Fancy Twig Pack', `${BALANCE.TOKENS.twigPackAmount} fancy twig bundles for nest building.`, BALANCE.TOKENS.twigPackCost)}
      </section>`;
  }

  private bindGacha(): void {
    const finishDraw = (res: { ok: boolean; error?: string; queueItem?: unknown }, failIcon: string) => {
      if (!res.ok) { showToast(res.error ?? 'That trade did not work.', 'warn', '⚠️'); this.repaintScroll(); return; }
      if (res.queueItem) { this.close(); this.actions.onDrawQueued?.(); }
      else this.repaintScroll();
    };
    this.bind('[data-gacha-epic]', () => finishDraw(this.store.spinEpicGacha(), '✨'));
    this.bind('[data-gacha-spin]', () => finishDraw(this.store.spinLegendaryGacha(), '🎰'));
    this.bind('[data-token-decor]', (el) => finishDraw(this.store.tradeTokens('legendary_decor', el.dataset.tokenDecor), '🌟'));
    this.bind('[data-token-crate]', (el) => finishDraw(this.store.tradeTokens('mystery_crate', el.dataset.tokenCrate), '🎁'));
    this.bind('[data-token-pack]', (el) => finishDraw(this.store.tradeTokens(el.dataset.tokenPack === 'choice_pack' ? 'choice_pack' : 'twig_pack'), '🎁'));
  }

  private storeBinHtml(): string {
    const entries = this.store.state.toyBin.filter((t) => t.qty > 0 && CATALOG[t.itemId]);
    if (entries.length === 0) {
      return `<div class="empty-note">🧸 The Toy Bin is empty. Complete rescues to earn Enrichment Draws — every 3 completed rescues earns a draw!</div>`;
    }
    const rows = entries.map((t) => {
      const def = CATALOG[t.itemId];
      const isFurn = def.kind === 'furniture';
      const bTier = itemTier(t.itemId);
      return `<div class="shop-row" data-tier="${bTier}">
        <span class="shop-emoji">${def.emoji}</span>
        <div class="shop-info"><strong>${esc(def.name)} <span class="qty-tag">×${t.qty}</span> ${tierBadge(bTier)}</strong><small>${esc(def.blurb)}</small><span class="shop-meta">${isFurn ? `Furniture · ${def.w}×${def.d} tiles${def.hideout ? ' · hideout' : ''}${def.elevated ? ' · elevated' : ''}` : `Scatter toy · ${def.scatter?.count[0] ?? 2}–${def.scatter?.count[1] ?? 3} pieces${t.noveltyBoost ? ' · ✨ fresh-toy boost' : ''}`}</span></div>
        ${isFurn
          ? `<button type="button" class="btn btn-buy" data-bin-place="${t.itemId}">Place</button>`
          : `<button type="button" class="btn btn-buy" data-bin-toss="${t.itemId}">Toss</button>`}
      </div>`;
    }).join('');
    return `<div class="bin-note">Tap <strong>Place</strong> to put furniture in the room, or <strong>Toss</strong> to scatter loose toys for the flock.</div>${rows}`;
  }

  private bindBin(): void {
    this.bind('[data-bin-place]', (el) => {
      const itemId = el.dataset.binPlace!;
      this.close();
      this.actions.startDecorPlace(itemId);
    });
    this.bind('[data-bin-toss]', (el) => {
      const itemId = el.dataset.binToss!;
      const res = this.store.tossScatterItemFromBin(itemId);
      if (!res.ok) showToast(res.error ?? 'Cannot toss that.', 'warn', '⚠️');
      this.repaintScroll();
    });
  }

  private storePantryHtml(): string {
    const st = this.store.state;
    const rows = PLAYABLE_FOOD_IDS.map((id) => {
      const f = FOODS[id];
      const qty = st.pantry[id] ?? 0;
      const current = st.city ? st.city.selectedFood === id : st.loadoutFood === id;
      return `<div class="shop-row">
        <span class="shop-emoji">${f.emoji}</span>
        <div class="shop-info"><strong>${esc(f.name)}</strong><small>${esc(f.roomPerk)}</small><span class="shop-meta">In pantry: ${qty}</span></div>
        ${current ? '<span class="owned-tag">Current bait ✓</span>' : `<button type="button" class="btn btn-buy" data-set-bait="${id}" ${qty > 0 ? '' : 'disabled'}>Use as bait</button>`}
      </div>`;
    }).join('');
    return `<div class="bin-note">The pantry is shared by every room and the Toy Bin. Seeds are only used up when thrown in the Park Plaza or added to room bowls.</div>${rows}`;
  }

  private bindPantry(): void {
    this.bind('[data-set-bait]', (el) => {
      const res = this.store.setLoadoutFood(el.dataset.setBait as FoodId);
      if (!res.ok) showToast(res.error ?? 'Choose food first.', 'warn', '⚠️');
      this.repaintScroll();
    });
  }

  // =====================================================================================
  // Roster
  // =====================================================================================

  openRoster(): void {
    this.kind = 'roster';
    this.rerender();
  }

  private birdStatusChips(b: Pigeon): string {
    const chips: string[] = [];
    if (this.store.getCooBirdId() === b.id) chips.push('<span class="chip chip-good">⭐ Coo of the Day</span>');
    if (b.pendingTriage) chips.push('<span class="chip chip-warn">Triage needed</span>');
    if (b.ailment !== 'none') chips.push(`<span class="chip chip-${AILMENTS[b.ailment].contagious ? 'danger' : 'warn'}">${AILMENTS[b.ailment].emoji} ${esc(AILMENTS[b.ailment].shortName)}</span>`);
    if (b.wrapStyleId) chips.push('<span class="chip chip-info">🎀 Wrapped</span>');
    if (b.isContagious) chips.push('<span class="chip chip-danger">Contagious</span>');
    if (isQuarantined(b) && b.roomId !== 'city') chips.push('<span class="chip chip-info">🧺 Quarantine</span>');
    if (b.hasPermanentDisability) chips.push('<span class="chip chip-info">🏡 Sanctuary Resident</span>');
    if (b.isBondedMate && b.bondTargetId) chips.push('<span class="chip chip-good">💞 Bonded</span>');
    // v1.16: sex shows on chips and cards only after a DNA test or an egg.
    if (b.sexKnown && b.sex) chips.push(`<span class="chip chip-info">${sexLabel(b.sex)}</span>`);
    if (b.lifeStage === 'squab' || b.lifeStage === 'fledgling') chips.push(`<span class="chip chip-good">🐣 ${esc(b.lifeStage)}</span>`);
    const st = this.store.state;
    if (isParentRaisingYoung(st, b.id)) chips.push('<span class="chip chip-info">Parent</span>');
    if (chips.length === 0) chips.push('<span class="chip chip-good">Healthy</span>');
    return chips.join('');
  }

  private renderRoster(): void {
    const st = this.store.state;
    const room = this.store.activeRoom;
    const birds = st.birds.filter((b) => b.roomId === room.id || (isQuarantined(b) && (b.qRoomId ?? b.homeRoomId) === room.id));
    const mood = this.store.getRoomMood(room.id);
    const cooId = this.store.getCooBirdId();
    const albumCount = st.flockAlbum.length;
    const notes: string[] = [];
    if (mood.crowded) notes.push('Crowded: −10 Happiness for everyone.');
    if (mood.messPenalty > 0) notes.push(`Messy: ${room.messes.length} mess${room.messes.length > 1 ? 'es' : ''} lowering Happiness.`);
    if (mood.raisingYoung) notes.push('Parents are raising young — they stay in this room.');
    const activeNests = room.nests.filter((n) => n.eggState === 'incubating' || n.eggState === 'squab' || n.eggState === 'fledgling');
    const eggBanner = activeNests.length
      ? `<button type="button" class="roster-egg-banner" data-focus-nest="${activeNests[0].id}">${activeNests.some((n) => n.eggState === 'squab') ? '🐣 Squab growing' : activeNests.some((n) => n.eggState === 'fledgling') ? '🐦 Fledgling growing' : '🥚 Egg on nest'} — tap to snap the camera there</button>`
      : '';
    const rows = birds.length
      ? birds.map((b) => {
        const nestHere = activeNests.find((n) => n.parentAId === b.id || n.parentBId === b.id);
        const eggChip = nestHere ? `<span class="roster-egg-chip">${nestHere.eggState === 'incubating' ? '🥚 Sitting on egg' : nestHere.eggState === 'squab' ? '🐣 Feeding squab' : '🐦 Fledgling'}</span>` : '';
        const eff = this.store.getEffectiveHappiness(b);
        const quarantine = isQuarantined(b) && b.roomId !== 'city' && b.roomId !== room.id;
        // v1.12: healthy birds with an abnormal dropping clue show a small magnifier dot badge (early warning).
        const clueBadge = b.ailment === 'none' && !b.pendingTriage && this.store.hasAbnormalDroppingClue(b)
          ? '<span class="roster-clue-badge" title="Abnormal dropping clue — check the Care Bench tray sample" aria-label="Abnormal dropping clue">🔍</span>'
          : '';
        return `<button type="button" class="roster-row ${quarantine ? 'roster-quarantine' : ''}" data-open-bird="${b.id}">
          <span class="roster-portrait">${birdPortrait(b.morph, { emoji: true })}${clueBadge}</span>
          <span class="roster-main">
            <span class="roster-name">${cooId === b.id ? '⭐ ' : ''}${esc(b.name)} <small>${esc(morphName(b.morph))}</small>${eggChip}</span>
            <span class="roster-chips">${this.birdStatusChips(b)}</span>
            <span class="roster-bars">
              <span class="mini-bar"><span>❤️</span>${barHtml(b.health, 'bar-health')}</span>
              <span class="mini-bar"><span>💛</span>${barHtml(eff, 'bar-happy')}</span>
            </span>
          </span>
          <span class="roster-stage">${esc((ATTITUDES[b.attitude]?.emoji ?? '🐦') + ' ' + (b.lifeStage === 'adult' ? '' : b.lifeStage + ' '))}${b.lifeStage === 'adult' ? '›' : ''}</span>
        </button>`;
      }).join('')
      : '<div class="empty-note">No birds in this room yet. Head to the Park Plaza and bring home a bird who needs help.</div>';
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">${esc(room.name)} · ${mood.count}/${mood.cap} birds</div><h2>Flock Roster</h2></div></div>
      ${notes.length ? `<div class="roster-notes">${notes.map((n) => `<span>⚠️ ${esc(n)}</span>`).join('')}</div>` : ''}
      ${eggBanner ? `<div class="roster-egg-wrap">${eggBanner}</div>` : ''}
      <div class="roster-links">
        <button type="button" class="btn btn-secondary btn-full" data-open-album>📔 Flock Album · ${albumCount} pin${albumCount === 1 ? '' : 's'}</button>
        <button type="button" class="btn btn-secondary btn-full" data-open-trophies>🏆 Achievements · ${ACHIEVEMENT_DEFS.filter((d) => this.store.state.achievements[d.id]?.claimed).length}/${ACHIEVEMENT_DEFS.length}</button>
      </div>
      <div class="modal-body">${rows}</div>
      <div class="roster-foot">Tap a bird to open its card: treats, rename, ID band, room moves, Care Bench and release.</div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-open-bird]', (el) => this.openBird(el.dataset.openBird!));
    this.bind('[data-open-album]', () => this.openAlbum());
    this.bind('[data-open-trophies]', () => this.openTrophies());
    this.bind('[data-focus-nest]', () => {
      this.close();
      window.dispatchEvent(new CustomEvent('mpr:focusNest'));
    });
  }

  // =====================================================================================
  // Flock Album (v1.9): enamel-pin collection page for every bird ever cared for
  // =====================================================================================

  openAlbum(): void {
    this.kind = 'album';
    this.rerender();
  }

  private renderAlbum(): void {
    const st = this.store.state;
    const pins = st.flockAlbum;
    const rewards = BALANCE.ALBUM.rewards;
    const nextReward = rewards[st.albumRewardsClaimed] ?? null;
    const stickers = Store.ALBUM_STICKERS;
    const pinCards = [...pins].reverse().map((pin) => {
      const marks = pin.milestones.map((m) => {
        const meta = stickers[m];
        return meta ? `<span class="album-sticker" title="${esc(meta.label)}">${meta.icon}</span>` : '';
      }).join('');
      const att = ATTITUDES[pin.attitude];
      return `<div class="album-pin">
        <div class="album-pin-frame">${birdPortrait(pin.morph, { className: 'album-pin-portrait' })}</div>
        <strong class="album-pin-name">${esc(pin.name)}</strong>
        <small class="album-pin-sub">${att ? `${esc(att.emoji)} ${esc(att.name)}` : ''}</small>
        <div class="album-pin-stickers">${marks || '<span class="album-sticker album-sticker-empty" title="No stickers yet">＋</span>'}</div>
      </div>`;
    }).join('');
    const placeholders = nextReward
      ? Array.from({ length: Math.max(0, Math.min(6, nextReward.pins - pins.length)) }, () =>
        '<div class="album-pin album-pin-empty" aria-hidden="true"><div class="album-pin-frame">?</div><strong class="album-pin-name">Empty pin</strong><small class="album-pin-sub">Care for a bird</small></div>',
      ).join('')
      : '';
    const rewardList = rewards.map((r, i) => `<span class="album-reward ${i < st.albumRewardsClaimed ? 'done' : ''}">${i < st.albumRewardsClaimed ? '✅' : '🎁'} ${r.pins} pins: ${esc(r.label)}</span>`).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Every bird you cared for</div><h2>📔 Flock Album</h2></div></div>
      <div class="modal-body">
        <div class="album-summary">
          <strong>${pins.length} enamel pin${pins.length === 1 ? '' : 's'}</strong>
          <span>${nextReward ? `${nextReward.pins - pins.length} more pin${nextReward.pins - pins.length === 1 ? '' : 's'} to the next reward: ${esc(nextReward.label)}.` : 'All album rewards collected. Keep caring for birds to add more pins!'}</span>
          <div class="album-rewards">${rewardList}</div>
        </div>
        ${pins.length ? `<div class="album-grid">${pinCards}${placeholders}</div>` : '<div class="empty-note">No pins yet. Pet, hand-treat or head-scritch a bird to add its enamel pin here. Every bird stays in your album, even after adoption or release.</div>'}
        <div class="modal-foot-note">Stickers: ${Object.values(stickers).map((s) => `${s.icon} ${esc(s.label)}`).join(' · ')}</div>
      </div>`;
    this.paint(html, 'modal-tall');
  }

  // =====================================================================================
  // Achievements, badges and trophies (v1.11)
  // =====================================================================================

  openTrophies(): void {
    this.kind = 'trophies';
    this.rerender();
  }

  private renderTrophies(): void {
    const st = this.store.state;
    const earned = ACHIEVEMENT_DEFS.filter((d) => st.achievements[d.id]?.claimed);
    const hungBy: Record<string, string> = {};
    for (const rid of ['room_1', 'room_2', 'aviary_1'] as const) {
      const room = st.rooms[rid];
      for (const t of room?.wallTrophies ?? []) hungBy[t.achievementId] = room?.name ?? rid;
    }
    const totalXp = ACHIEVEMENT_DEFS.reduce((sum, d) => sum + d.xp, 0);
    const earnedXp = earned.reduce((sum, d) => sum + d.xp, 0);
    const cards = ACHIEVEMENT_DEFS.map((def) => {
      const entry = st.achievements[def.id];
      const claimed = !!entry?.claimed;
      const prog = Math.min(def.target, claimed ? def.target : entry?.progress ?? 0);
      const pct = Math.round((prog / def.target) * 100);
      const roomName = hungBy[def.id];
      const status = claimed
        ? roomName
          ? `🖼️ Hung in ${esc(roomName)}`
          : def.kind === 'trophy'
            ? '🪝 Ready to hang: tap it on the Decorate award shelf'
            : '🎖️ Badge earned · hangs as a wall plaque in Decorate'
        : `Progress: ${prog}/${def.target}`;
      return `<div class="ach-card ${claimed ? 'earned' : 'locked'} ${def.kind === 'trophy' ? 'kind-trophy' : 'kind-badge'}">
        <div class="ach-medal" aria-hidden="true">${claimed ? def.emoji : '🔒'}</div>
        <div class="ach-main">
          <div class="ach-name">${esc(def.name)} <span class="ach-kind">${def.kind === 'trophy' ? '🏆 Trophy' : '🎖️ Badge'} · +${def.xp} XP</span></div>
          <div class="ach-desc">${esc(def.desc)}</div>
          <div class="ach-progress"><span style="width:${pct}%"></span></div>
          <div class="ach-status">${status}</div>
        </div>
      </div>`;
    }).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">${earned.length}/${ACHIEVEMENT_DEFS.length} earned · ${earnedXp}/${totalXp} XP from awards</div><h2>🏆 Achievements</h2></div></div>
      <div class="modal-body">
        <div class="ach-summary">Earn badges and trophies by caring for pigeons. Every award gives XP on unlock. Earned badges and trophies can hang on a Rescue Room wall: open Decorate, tap an award on the shelf, then tap a free wall tile.</div>
        <div class="ach-grid">${cards}</div>
        <div class="modal-foot-note">Some awards also grant a Legendary spin wheel draw.</div>
      </div>`;
    this.paint(html, 'modal-tall');
  }

  // =====================================================================================
  // Bird card
  // =====================================================================================

  // =====================================================================================
  // v1.58 Play: tug-of-war mini-game
  // =====================================================================================
  openTug(birdId: string): void {
    const bird = this.store.state.birds.find((b) => b.id === birdId);
    if (!bird) return;
    this.stopTug();
    this.kind = 'tug';
    this.birdId = null;
    this.tugBirdId = birdId;
    this.startTugRound();
    this.rerender();
  }

  /** Start one round: the bird holds the twig on its side of the rope and tugs back now and then. */
  private startTugRound(): void {
    this.stopTugTimer();
    const bird = this.tugBirdId ? this.store.state.birds.find((b) => b.id === this.tugBirdId) : undefined;
    if (!bird) { this.close(); return; }
    const pv = previewTug(bird, this.store.now(), dayKey(this.store.now()));
    this.tug = { pull: TUG.start, status: 'playing', strength: TUG.firstStrength, taps: 0, timer: null, message: '', gains: null };
    if (!pv.canPlay) {
      // The 24-hour limit was reached before this round could start.
      this.tug.status = 'blocked';
      this.tug.gains = { ok: false, error: pv.error ?? 'Not now.' };
      return;
    }
    this.scheduleTugPull();
  }

  private scheduleTugPull(): void {
    const g = this.tug;
    if (!g || g.status !== 'playing') return;
    g.timer = window.setTimeout(() => {
      g.timer = null;
      if (this.tug !== g || this.kind !== 'tug' || g.status !== 'playing') return;
      const bird = this.tugBirdId ? this.store.state.birds.find((b) => b.id === this.tugBirdId) : undefined;
      g.pull = Math.max(TUG.minPull, g.pull - g.strength);
      g.strength = Math.max(TUG.minStrength, g.strength - TUG.strengthEase);
      g.message = `${bird?.name ?? 'The bird'} tugs back! Tap Pull!`;
      this.actions.onSfx?.('scuffle', 0.1);
      this.updateTugDom();
      this.scheduleTugPull();
    }, TUG.pullDelayMs + Math.random() * TUG.pullJitterMs);
  }

  /** One tap on Pull!: the knot moves toward the player's hand. */
  private tugPull(): void {
    const g = this.tug;
    if (!g || g.status !== 'playing') return;
    g.taps += 1;
    g.pull = Math.min(100, g.pull + TUG.tapGain);
    g.message = '';
    if (g.pull >= 100) { this.finishTug(); return; }
    this.actions.onSfx?.('wheelTick', 0.35 + g.pull / 160);
    this.updateTugDom();
  }

  /** The knot reached the player's hand: ask the store for the reward and show the result. */
  private finishTug(): void {
    const g = this.tug;
    const bird = this.tugBirdId ? this.store.state.birds.find((b) => b.id === this.tugBirdId) : undefined;
    if (!g || g.status !== 'playing' || !bird) return;
    this.stopTugTimer();
    g.pull = 100;
    g.message = '';
    const res = this.store.tugBird(bird.id);
    if (!res.ok) {
      g.status = 'blocked';
      g.gains = { ok: false, error: res.error };
    } else {
      g.status = 'won';
      g.gains = { ok: true, happinessGain: res.happinessGain, trustGain: res.trustGain, xpGained: res.xpGained, rpGained: res.rpGained, combo: res.combo };
      this.actions.onSfx?.('tada');
    }
    this.updateTugDom();
  }

  private renderTug(): void {
    const g = this.tug;
    const bird = this.tugBirdId ? this.store.state.birds.find((b) => b.id === this.tugBirdId) : undefined;
    if (!g || !bird) { this.close(); return; }
    const html = `
      <div class="modal-head tug-head">
        <div class="modal-kicker">Play · Tug-of-war</div>
        <h2>🌿 Tug-of-war with ${esc(bird.name)}</h2>
      </div>
      <div class="tug-body">
        <p class="tug-hint">Tap <strong>Pull!</strong> to tug the twig. ${esc(bird.name)} pulls back. Bring the twig to your hand to win!</p>
        <div class="tug-stage" data-tug-stage role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Your pull">
          <div class="tug-end tug-you"><span class="tug-end-emoji" aria-hidden="true">🤚</span><small>You</small></div>
          <div class="tug-rope-wrap" aria-hidden="true">
            <div class="tug-rope"></div>
            <div class="tug-knot" data-tug-knot>🌿</div>
          </div>
          <div class="tug-end tug-bird">${birdPortrait(bird.morph, { className: 'tug-face' })}<small>${esc(bird.name)}</small></div>
        </div>
        <div class="tug-status" data-tug-status role="status" aria-live="polite"></div>
        <button type="button" class="btn btn-primary btn-big tug-pull-btn" data-tug-pull>🪢 Pull!</button>
        <div class="tug-result" data-tug-result hidden>
          <div class="status-box good" data-tug-reward></div>
          <div class="tug-result-actions">
            <button type="button" class="btn btn-primary btn-big" data-tug-again hidden>🔁 Play again</button>
            <button type="button" class="btn btn-secondary btn-big" data-tug-done>Done</button>
          </div>
          <small class="muted tug-note" data-tug-note hidden></small>
        </div>
      </div>`;
    this.paint(html, 'modal-tug');
    this.bind('[data-tug-pull]', () => this.tugPull());
    this.bind('[data-tug-again]', () => {
      const b = this.tugBirdId ? this.store.state.birds.find((x) => x.id === this.tugBirdId) : undefined;
      if (!b) { this.close(); return; }
      const pv = previewTug(b, this.store.now(), dayKey(this.store.now()));
      if (!pv.canPlay) { showToast(pv.error ?? 'Not now.', 'warn', '🌿'); this.updateTugDom(); return; }
      this.actions.onSfx?.('open');
      this.startTugRound();
      this.renderTug();
    });
    this.bind('[data-tug-done]', () => this.close());
    this.updateTugDom();
  }

  /** Update the knot, the status line and the result box in place, so taps keep their listeners. */
  private updateTugDom(): void {
    const g = this.tug;
    const bird = this.tugBirdId ? this.store.state.birds.find((b) => b.id === this.tugBirdId) : undefined;
    if (!g || !bird || this.kind !== 'tug' || !this.panel) return;
    const stage = this.panel.querySelector<HTMLElement>('[data-tug-stage]');
    const knot = this.panel.querySelector<HTMLElement>('[data-tug-knot]');
    const status = this.panel.querySelector<HTMLElement>('[data-tug-status]');
    const pullBtn = this.panel.querySelector<HTMLButtonElement>('[data-tug-pull]');
    const result = this.panel.querySelector<HTMLElement>('[data-tug-result]');
    const reward = this.panel.querySelector<HTMLElement>('[data-tug-reward]');
    const again = this.panel.querySelector<HTMLButtonElement>('[data-tug-again]');
    const note = this.panel.querySelector<HTMLElement>('[data-tug-note]');
    if (!stage || !knot || !status || !pullBtn || !result || !reward || !again || !note) return;
    const pct = Math.round(g.pull);
    knot.style.left = `${100 - g.pull}%`;
    stage.setAttribute('aria-valuenow', String(pct));
    stage.classList.toggle('is-win', g.status === 'won');
    const playing = g.status === 'playing';
    pullBtn.hidden = !playing;
    if (playing) {
      status.textContent = g.message || `Pull: ${pct}% — bring the twig to your hand!`;
      status.classList.toggle('is-tug', !!g.message);
      result.hidden = true;
      return;
    }
    status.classList.remove('is-tug');
    result.hidden = false;
    const pv = previewTug(bird, this.store.now(), dayKey(this.store.now()));
    if (g.gains?.ok) {
      status.textContent = `🎉 ${bird.name} lets go and flaps happily!`;
      const bits: string[] = [];
      if ((g.gains.happinessGain ?? 0) > 0) bits.push(`+${g.gains.happinessGain} Happiness`);
      if ((g.gains.trustGain ?? 0) > 0) bits.push(`+${g.gains.trustGain} Trust`);
      const gainText = bits.length ? bits.join(', ') : 'Happiness is already full (100%)';
      reward.className = 'status-box good';
      reward.innerHTML = `<strong>🎉 ${esc(bird.name)} had a blast!</strong><span>You won the tug-of-war! ${esc(gainText)}${esc(rewardNote(g.gains))}.</span>${g.gains.combo ? `<span>Combo ×${g.gains.combo.count} — ${esc(g.gains.combo.label)} +${g.gains.combo.rp} RP!</span>` : ''}`;
    } else {
      status.textContent = 'Tug-of-war is resting.';
      reward.className = 'status-box warn';
      reward.innerHTML = `<strong>🌿 Not this time</strong><span>${esc(g.gains?.error ?? 'Not now.')}</span>`;
    }
    const canAgain = !!g.gains?.ok && pv.canPlay;
    again.hidden = !canAgain;
    if (canAgain) again.textContent = `🔁 Play again (${pv.playsLeft} left)`;
    const showNote = !!g.gains?.ok && !pv.canPlay;
    note.hidden = !showNote;
    note.textContent = showNote ? `That's all the tug-of-war for today. Come back tomorrow for more play!` : '';
  }

  private stopTugTimer(): void {
    if (this.tug && this.tug.timer !== null) {
      window.clearTimeout(this.tug.timer);
      this.tug.timer = null;
    }
  }

  private stopTug(): void {
    this.stopTugTimer();
    this.tug = null;
    this.tugBirdId = null;
  }

  // =====================================================================================

  openBird(birdId: string): void {
    this.kind = 'bird';
    this.birdId = birdId;
    this.movePrompt = null;
    this.rerender();
  }

  private renderBird(): void {
    const st = this.store.state;
    const bird = st.birds.find((b) => b.id === this.birdId);
    if (!bird) { this.close(); return; }
    const now = this.store.now();
    const a = AILMENTS[bird.ailment];
    const eff = this.store.getEffectiveHappiness(bird);
    const mood = this.store.getBirdMood(bird);
    const moodBits: string[] = [];
    if (mood.messCount > 0) moodBits.push(`${mood.messCount} mess${mood.messCount > 1 ? 'es' : ''} (−${Math.round(mood.messPenalty * 10) / 10})`);
    if (mood.crowded) moodBits.push(`crowded (−${-mood.crowdOffset})`);
    // v1.48: the card's Happiness number is the stored value that treats, scritches and pets raise.
    // When the room lowers it (messes, crowding), this note shows the room mood and the fix.
    const moodHtml = moodBits.length
      ? `<div class="mood-note">🏠 Room mood: <strong>${Math.round(eff)}%</strong> — ${moodBits.join(', ')}. ${mood.messCount > 0 ? 'Sweep the floor' : 'Make more space'}${mood.messCount > 0 && mood.crowded ? ' and make more space' : ''} to clear the penalty.</div>`
      : '';
    const quarantine = isQuarantined(bird) && bird.roomId !== 'city' && bird.roomId !== (bird.qRoomId ?? bird.homeRoomId ?? '');
    const roomHome: RoomZoneId = (bird.qRoomId ?? bird.homeRoomId ?? (bird.roomId === 'city' ? st.activeRoomId : (bird.roomId as RoomZoneId)));
    const inActiveRoom = bird.roomId === st.activeRoomId || ((bird.qRoomId ?? bird.homeRoomId) === st.activeRoomId && String(bird.roomId).startsWith('quarantine'));
    const mate = bird.bondTargetId ? st.birds.find((b) => b.id === bird.bondTargetId) : null;
    // v1.43: Speed Ups take 1 min off a recovery / DNA test wait from this card (v1.44; ends the wait if under 1 min is left).
    const speedUps = st.speedUps ?? 0;
    const speedUpRow = (attr: string): string =>
      `<div class="card-action-row"><button type="button" class="btn btn-secondary" ${attr} ${speedUps > 0 ? '' : 'disabled'}>⏩ Speed Up ${speedUps > 0 ? `· −1 min (×${speedUps})` : '(none left)'}</button></div>`;

    // Status block
    let statusHtml = '';
    let recoveryWait = false; // a treatment timer is still running: offer a Speed Up button
    if (bird.pendingTriage) {
      statusHtml = `<div class="status-box warn"><strong>🏥 Waiting for triage</strong><span>Start at the Care Bench: tare & weigh, rotate & inspect, then gentle treatment.</span></div>`;
    } else if (bird.ailment !== 'none') {
      let detail = '';
      if (bird.treatmentStage > 0) {
        const rem = bird.healCompleteAtMs != null ? bird.healCompleteAtMs - now : 0;
        recoveryWait = rem > 0;
        if (isWaterCourseAilment(bird.ailment)) {
          // v1.38 follow-up: every treated-water illness (canker, coccidiosis, respiratory, worms) shows its own dose count and timer.
          const stages = waterCourseStages(bird.ailment);
          const done = Math.min(stages, Math.max(bird.treatmentStage, bird.treatStagesDone ?? 0));
          detail = rem > 0
            ? `Water course dose ${done} of ${stages} given · next treated-water check-in in <strong>${formatDuration(rem)}</strong>.`
            : `Treated-water check-in is <strong>ready now</strong> (dose ${Math.min(stages, done + 1)} of ${stages}).`;
        } else if (rem > 0) {
          detail = `Recovery rest: <strong>${formatDuration(rem)}</strong> left${bird.sipShave ? ' (glucose sip −15%)' : ''}.`;
        } else {
          detail = 'Recovery timer complete — final check-in is <strong>ready now</strong>!';
        }
      } else {
        detail = 'Gentle Care Bench intake needed.';
      }
      const wrapLine = bird.wrapStyleId ? `<span class="status-line">🎀 ${esc(BALANCE.WRAP_STYLES[bird.wrapStyleId]?.name ?? bird.wrapStyleId)} vet wrap · stays on until unwrap day.</span>` : '';
      const paintName = bird.paintColor === 'blue' ? 'blue' : 'pink';
      const eventReleaseLine = bird.ailment === 'event_painted'
        ? `<span class="status-line">${bird.treatmentStage <= 0
            ? `🎨 Painted bright ${paintName} for an event release — human harm. Wash the paint off gently at the Care Bench.`
            : `🎨 Was painted bright ${paintName} for an event release — the paint is washed off and the real feathers show.`} Rescued, never released again. 100% permanent Sanctuary Resident.</span>
           <span class="status-line">🔒 <strong>Release locked:</strong> ${esc(EVENT_RELEASE_RELEASE_LOCK_TEXT)}</span>`
        : bird.ailment === 'event_release_domestic' || bird.origin === 'event_release'
          ? `<span class="status-line">🕊️ Tame captive-bred bird from an event release — rescued, never released again. ${bird.isBandPresent ? 'Faint plain leg band present.' : 'No leg band — not every lost domestic wears one.'} 100% permanent Sanctuary Resident.</span>
             <span class="status-line">🔒 <strong>Release locked:</strong> ${esc(EVENT_RELEASE_RELEASE_LOCK_TEXT)}</span>`
          : '';
      const wormsLine = bird.ailment === 'internal_worms'
        ? '<span class="status-line">🌀 Anti-Worm Drops: 2 treated-water refreshes + diluted white vinegar tray scrub. Pays 75 RP when cured. Contagious — quarantine is required until cleared.</span>'
        : '';
      statusHtml = `<div class="status-box ${a.contagious ? 'danger' : 'warn'}">
        <strong>${a.emoji} ${esc(a.name)}</strong>
        <span>${detail}</span>${recoveryWait ? speedUpRow(`data-speedup-bird="${esc(bird.id)}"`) : ''}${wrapLine}${eventReleaseLine}${wormsLine}
        ${bird.isContagious ? '<span class="status-line">🦠 Contagious — keep away from shared bowls. Never use bleach; diluted white vinegar only, away from birds.</span>' : ''}
      </div>`;
    } else if (bird.hasPermanentDisability) {
      // v1.38: a lasting quirk keeps a bird out of the wild for life. It can stay with the player for as long as they like, or move to a matched adopter family.
      const whyLocked = bird.disabilityType === 'blind'
        ? 'Blind birds cannot go back to the wild.'
        : bird.disabilityType === 'partial_blind'
          ? 'A partially blind bird cannot go back to the wild.'
          : `This bird has a lasting ${esc((bird.disabilityType ?? 'gentle').replace('_', ' '))} quirk and cannot go back to the wild.`;
      statusHtml = `<div class="status-box good"><strong>🏡 Sanctuary Resident</strong><span>${whyLocked} Can stay here for as long as you like, or move to a carefully matched adopter family — your choice. No Release button.</span><span class="status-line">Counts toward the daily +${BALANCE.SANCTUARY_STIPEND.perResident} RP Sanctuary Care Stipend (max ${BALANCE.SANCTUARY_STIPEND.max} RP/day).</span></div>`;
    } else if (bird.careRewarded) {
      statusHtml = `<div class="status-box good"><strong>✨ Healthy and happy</strong><span>Bright eyes, smooth feathers, clean pink feet.</span></div>`;
    }
    const miteHtml = bird.needsMiteTreatment && bird.ailment !== 'feather_mites'
      ? (bird.miteMedGiven
          ? `<div class="status-box good"><strong>✅ Feather mites treated</strong><span>Mite Mist was applied to this wild rescue.</span></div>`
          : `<div class="status-box warn"><strong>🕷️ Feather mites</strong><span>All wild rescues carry feather mites. Treat them with ${esc(MEDS.mite_mist.name)} at the Care Bench along with the main ailment.</span></div>`)
      : '';
    const parentLine = isParentRaisingYoung(st, bird.id) ? `<div class="status-box warn"><strong>🐣 Raising young</strong><span>Parents feed their squab automatically and stay in this room until the fledgling is grown.</span></div>` : '';
    const bondLine = mate ? `<div class="status-box info"><strong>💞 Bonded with ${esc(mate.name)}</strong><span>${bird.isBondedMate ? 'Bonded pair — they share hideouts and may build a nest.' : `Building a bond (${Math.round(bird.bondScore)}%).`}</span></div>` : '';
    // v1.16: hidden sex. The card shows it only after a DNA test or an egg; until then a test can be started.
    let sexHtml = '';
    if (bird.lifeStage !== 'egg') {
      const cost = BALANCE.SEX.dnaCostRp;
      const known = bird.sexKnown === true && (bird.sex === 'male' || bird.sex === 'female');
      const testing = !known && bird.dnaTestAtMs != null && bird.dnaTestAtMs > now;
      let inner = '';
      if (known) {
        let note = 'Confirmed by a DNA test.';
        if (bird.isBondedMate && mate && mate.isBondedMate) {
          if (mate.sexKnown && mate.sex) {
            note = bird.sex !== mate.sex
              ? 'A male and a female pair — they can build a nest and raise a clutch together.'
              : `Two ${bird.sex === 'male' ? 'males' : 'females'} — great company, but this pair will not lay eggs.`;
          } else {
            note = `Bonded with ${esc(mate.name)}. ${esc(mate.name)}'s sex is still unknown.`;
          }
        } else if (bird.sex === 'female') {
          note = 'Confirmed by a DNA test or an egg.';
        }
        inner = `<div class="status-box good"><strong>${sexLabel(bird.sex)}</strong><span>${note}</span></div>`;
      } else if (testing) {
        const rem = Math.max(0, (bird.dnaTestAtMs ?? 0) - now);
        inner = `<div class="status-box info"><strong>🧬 DNA test running</strong><span>Result ready in <strong>${formatDuration(rem)}</strong>. Reopen this card to see it.</span>${speedUpRow(`data-speedup-dna="${esc(bird.id)}"`)}</div>`;
      } else {
        const short = st.rescuePoints < cost;
        inner = `<div class="status-box info"><strong>❔ Sex unknown</strong><span>Pigeons look the same from outside. A DNA test or an egg will tell.</span></div>
          <div class="card-action-row"><button type="button" class="btn btn-secondary" data-dna-test ${short ? 'disabled' : ''}>🧬 DNA test (${cost} RP · ${Math.round(BALANCE.SEX.dnaWaitSec / 60)} min)</button></div>`;
      }
      sexHtml = `<div class="card-section"><h4>⚥ Sex</h4>${inner}</div>`;
    }
    const lifeLine = bird.lifeStage !== 'adult' ? `<div class="status-box info"><strong>${bird.lifeStage === 'squab' ? '🐣 Squab' : '🐦 Fledgling'}</strong><span>Grows up with active play. ${bird.lifeStage === 'squab' ? 'Fed by parents.' : 'Almost ready for adult life.'}</span></div>` : '';

    // Care actions
    const careDisabled = bird.isContagious || bird.pendingTriage;
    const petPv = previewPet(bird, now, dayKey(now));
    const tugPv = previewTug(bird, now, dayKey(now));
    const favDef = FOODS[bird.favFood];
    // Wave 2 pantry supplements: Sunflower Hearts shave recovery time; Pigeon Grit speeds up an egg.
    const canSunflower = bird.roomId !== 'city' && !careDisabled && bird.treatmentStage > 0 && bird.healCompleteAtMs != null && !bird.sunflowerBoosted && (st.pantry.sunflower_hearts ?? 0) > 0;
    const perkHome = bird.qRoomId ?? bird.homeRoomId ?? (bird.roomId !== 'city' ? (bird.roomId as RoomZoneId) : undefined);
    const perkNest = perkHome ? st.rooms[perkHome]?.nests.find((n) => n.eggState === 'incubating' && !n.gritBoosted && (n.parentAId === bird.id || n.parentBId === bird.id)) : undefined;
    const canGrit = bird.roomId !== 'city' && !bird.isContagious && !bird.pendingTriage && !!perkNest && (st.pantry.pigeon_grit ?? 0) > 0;
    const perkRow = canSunflower || canGrit ? `<div class="card-action-row wave2-treats">
          ${canSunflower ? `<button type="button" class="btn btn-secondary" data-treat-food="sunflower_hearts">🌻 Sunflower (rest −3m)</button>` : ''}
          ${canGrit ? `<button type="button" class="btn btn-secondary" data-treat-food="pigeon_grit">🐚 Grit (egg +30%)</button>` : ''}
        </div>` : '';
    const careHtml = `
      <div class="card-actions">
        ${(bird.pendingTriage || bird.treatmentStage > 0) ? `<button type="button" class="btn btn-primary btn-big btn-full" data-bench-bird>🩺 Care Bench${bird.pendingTriage ? ' intake' : (needsFinalCheck(bird, now) || (isWaterCourseAilment(bird.ailment) && (bird.healCompleteAtMs ?? 0) <= now)) ? ' check-in' : ' info'}</button>` : ''}
        ${bird.roomId !== 'city' ? `<div class="card-action-row">
          <button type="button" class="btn btn-secondary" data-treat-bird ${careDisabled ? 'disabled' : ''}>${favDef.emoji} Treat ${esc(favDef.shortName)}</button>
          <button type="button" class="btn btn-secondary" data-pet-bird ${petPv.canPet ? '' : 'disabled'} title="${esc(petPv.error ?? '')}">🤚 Pet${petPv.petsLeft > 0 ? ` (${petPv.petsLeft} left)` : ''}</button>
          <button type="button" class="btn btn-secondary" data-play-bird ${tugPv.canPlay ? '' : 'disabled'} title="${esc(tugPv.error ?? `Play tug-of-war with ${bird.name}`)}">🌿 Play${tugPv.playsLeft > 0 ? ` (${tugPv.playsLeft} left)` : ''}</button>
          <button type="button" class="btn btn-secondary" data-scritch-bird ${bird.trust >= BALANCE.TRUST.scritchMinTrust ? '' : 'disabled'}>💞 Head-scritch</button>
        </div>` : ''}
        ${perkRow}
      </div>`;

    // Band swatches
    const bandHtml = `<div class="card-section">
      <h4>🔵 Free clip-on ID band</h4>
      <div class="swatch-row">
        <button type="button" class="swatch swatch-none ${bird.idBandColor == null ? 'selected' : ''}" data-band="none" aria-label="No clip band">∅</button>
        ${ID_BAND_COLORS.map((c) => `<button type="button" class="swatch ${bird.idBandColor === c.hex ? 'selected' : ''}" style="background:${c.hex}" data-band="${c.hex}" aria-label="${esc(c.name)}" title="${esc(c.name)}"></button>`).join('')}
      </div>
      <small class="muted">Plastic clip band for sanctuary birds. Never a metal leg band.</small>
    </div>`;

    // Move section: each other unlocked room is a move button with its own reason when blocked (Wave 3 adds the aviary).
    const otherRooms = (['room_1', 'room_2', 'aviary_1'] as RoomZoneId[]).filter((id) => id !== st.activeRoomId && (
      id === 'room_1' || (id === 'room_2' && st.room2Unlocked) || (id === 'aviary_1' && st.aviaryUnlocked)
    ));
    let moveHtml = '';
    if (inActiveRoom) {
      const promptActive = this.movePrompt && this.movePrompt.birdId === bird.id;
      const moveBtns = otherRooms.map((t) => {
        const c = this.store.checkMoveBird(bird.id, t);
        return `<button type="button" class="btn btn-secondary btn-full" data-move-bird="${t}" ${c.ok ? '' : 'disabled'}>Move to ${esc(st.rooms[t].name)}</button>${!c.ok ? `<small class="muted">${esc(c.reason ?? '')}</small>` : ''}`;
      }).join('');
      const lockedHint = otherRooms.length === 0
        ? `<small class="muted">Rescue Room 2 is locked. Unlock it in the Store for ${BALANCE.SHOP.room2} RP.</small>`
        : '';
      moveHtml = `<div class="card-section">
        <h4>🏠 Room</h4>
        ${promptActive
          ? `<div class="confirm-box">
              <strong>Bring ${esc(this.movePrompt?.mateName ?? 'mate')} along too?</strong>
              <span>${esc(bird.name)} is bonded with ${esc(this.movePrompt?.mateName ?? 'their mate')}.</span>
              <div class="card-action-row">
                <button type="button" class="btn btn-primary" data-move-confirm="mate">Move both</button>
                <button type="button" class="btn btn-secondary" data-move-confirm="alone">Move alone</button>
                <button type="button" class="btn btn-ghost" data-move-confirm="cancel">Cancel</button>
              </div>
            </div>`
          : `${moveBtns}${lockedHint}`}
        ${quarantine && !bird.isContagious ? `<button type="button" class="btn btn-secondary btn-full" data-unquarantine>Move out of Quarantine to the floor</button>` : ''}
      </div>`;
    } else {
      moveHtml = `<div class="card-section"><h4>🏠 Room</h4><small class="muted">This bird is currently in another room.</small></div>`;
    }

    // Tray sample clue (v1.12): abstract SVG clue card stays available even after a floor mess is swept.
    const dropSample = bird.lastDroppingSample;
    const trayClueHtml = dropSample && bird.roomId !== 'city' && isDroppingTypeId(dropSample.typeId)
      ? `<div class="card-section tray-clue-section">
          <h4>🔍 Tray sample clue <small class="muted">${dropSample.inspected ? 'logged' : 'not yet matched on the Care Bench'}</small></h4>
          ${droppingCardHtml(dropSample.typeId, { compact: true })}
          <small class="muted">${esc(DROPPINGS[dropSample.typeId].guideBlurb)}</small>
          <small class="muted">Match it in the Care Bench Tray Magnifier for +5 XP and a Field Guide card.</small>
        </div>`
      : '';

    // Release & adoption
    const elig: ReleaseEligibility = releaseEligibility(st, bird.id);
    const adElig = adoptionEligibility(st, bird.id);
    let releaseHtml = '';
    // v1.30: one shared rule picks the exit action. God mode keeps Release for healthy wild ferals,
    // so the First Play Guide release step still works while testing.
    const exitChoice = birdCardExitChoice(st, bird);
    if (exitChoice === 'release_locked') {
      // v1.12: captive-bred event releases (and v1.30 painted event birds) are 100% permanent Sanctuary Residents. Release is locked.
      // v1.38: once healthy, these residents move to the Find an adopter button below, so this box only shows while adoption is not open yet.
      releaseHtml = `<button type="button" class="btn btn-release btn-big btn-full" disabled aria-disabled="true" title="${esc(EVENT_RELEASE_RELEASE_LOCK_TEXT)}">🔒 Release locked — permanent Sanctuary Resident</button>
        <small class="muted center">${esc(EVENT_RELEASE_RELEASE_LOCK_TEXT)}</small>
        <div class="status-box info"><strong>🏡 Permanent Sanctuary Resident</strong><span>Counts toward the daily +50 RP Sanctuary Care Stipend (max 200 RP/day), with or without a leg band.</span>
        <span class="status-line">Adoption: ${esc(adoptionBlockedMessage(adElig.reasons))}</span></div>`;
    } else if (exitChoice === 'adopt') {
      const pairNote = adElig.bondedMateName ? ` Adopts together with bonded mate ${esc(adElig.bondedMateName)}.` : '';
      // v1.17: a healthy wild feral bonded to a Sanctuary Resident stays with its mate.
      const bondNote = elig.mateStays && elig.mateName && !ownSanctuaryResident(bird)
        ? ` Bonded to ${esc(elig.mateName)}, who is a Sanctuary Resident: pigeons pair for life, so ${esc(bird.name)} stays with its mate.`
        : '';
      // v1.38: event-release, painted and permanently disabled birds keep Release locked forever, and still get the adopter button.
      const eventLocked = bird.origin === 'event_release' || bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted';
      const releaseLocked = eventLocked || bird.hasPermanentDisability;
      const residentNote = releaseLocked ? '🔒 Release locked — permanent Sanctuary Resident. ' : `Sanctuary Resident.${bondNote} `;
      const adRw = BALANCE.ADOPTION;
      const adPay = ` Adoption pays +${adRw.rpPerBird} RP and +${adRw.xpPerBird} XP per bird, with +${adRw.specialCareBonusXp} extra XP for a special-needs bird and +${adRw.pairBonusXp} for a bonded pair.`;
      releaseHtml = `<button type="button" class="btn btn-release btn-big btn-full" data-adopt-start>🏡 Find an adopter for ${esc(bird.name)}</button>
        <small class="muted center">${residentNote}Pick the right adopter from today's three applicants.${pairNote}${adPay}</small>`;
    } else if (exitChoice === 'resident') {
      const bondStay = elig.mateStays && elig.mateName && !ownSanctuaryResident(bird)
        ? `<span class="status-line">💞 Bonded to ${esc(elig.mateName)}, who is a Sanctuary Resident. Pigeons pair for life, so ${esc(bird.name)} stays with its mate as a Sanctuary Resident too. They can be adopted together once both are healthy and ready.</span>`
        : '';
      releaseHtml = `<div class="status-box info"><strong>🏡 Sanctuary Resident</strong><span>Wild release is for wild ferals only. Lost domestics, fancy breeds and banded birds stay in the sanctuary until a good adopter is found.</span>${bondStay}
        <span class="status-line">Adoption: ${esc(adoptionBlockedMessage(adElig.reasons))}</span></div>`;
    } else if (exitChoice === 'release') {
      const pair = elig.pairReady && elig.mateName;
      releaseHtml = `<button type="button" class="btn btn-release btn-big btn-full" data-release-start>${pair ? `🕊️ Release ${esc(bird.name)} &amp; ${esc(elig.mateName)} together` : `🕊️ Release ${esc(bird.name)} to the sky`}</button>
        <small class="muted center">${pair ? `Bonded pair: both fly free together. Both are 100% healthy wild ferals. Pays +${BALANCE.RP.wildRelease * 2} RP, +${BALANCE.XP.wildRelease * 2} XP and a reward draw.` : `Health 100%, no wraps, no active treatment, wild lineage${elig.highCare ? ' · High-Care bonus ready!' : ''}. Pays +${BALANCE.RP.wildRelease} RP, +${BALANCE.XP.wildRelease} XP and a reward draw.`}</small>`;
    } else {
      releaseHtml = `<div class="status-box info"><strong>🕊️ Release requirements</strong><span>${esc(releaseBlockedMessage(elig.reasons, { birdName: bird.name, mateName: elig.mateName }))}</span>
        <span class="status-line">Needs: 100% Health, all wraps off, treatment finished, in a Rescue Room, not raising young, no permanent disability, and a ready mate for bonded birds. Happiness is not needed for release.</span></div>`;
    }

    // v1.34: original intake condition — why this bird first came into the sanctuary. It stays on the card after recovery.
    const intakeId = bird.intakeAilment && bird.intakeAilment !== 'none' ? bird.intakeAilment : null;
    const intakeDef = intakeId ? AILMENTS[intakeId] : null;
    const intakeInCare = Boolean(intakeId && (bird.pendingTriage || bird.ailment === intakeId));
    const hatchedHere = Boolean(bird.parentIds?.length) || bird.lifeStage === 'egg' || bird.origin === 'hatched_wild' || bird.origin === 'hatched_domestic';
    let intakeValue: string;
    if (intakeDef) intakeValue = `${intakeDef.emoji} ${esc(intakeDef.name)}`;
    else if (hatchedHere) intakeValue = '🐣 Hatched here — came in healthy';
    else if (bird.origin === 'mystery_crate') intakeValue = '🎁 Mystery crate — came in healthy';
    else intakeValue = 'Not recorded';
    const intakeHtml = `<div class="intake-note${intakeDef ? '' : ' is-empty'}">
      <span class="intake-note-label">🩺 Came in with</span>
      <strong class="intake-note-value">${intakeValue}</strong>
      ${intakeDef ? `<span class="intake-note-state ${intakeInCare ? 'in-care' : 'done'}">${intakeInCare ? 'In care now' : 'Care complete'}</span>` : ''}
    </div>`;

    const html = `
      <div class="bird-card-head">
        ${birdPortrait(bird.morph, { className: 'bird-card-portrait' })}
        <div class="bird-card-title">
          <h2>${esc(bird.name)}</h2>
          <div class="bird-card-sub">${esc(morphName(bird.morph))} · ${esc(ATTITUDES[bird.attitude]?.name ?? bird.attitude)}</div>
          <div class="bird-card-chips">${this.birdStatusChips(bird)}</div>
        </div>
      </div>
      <div class="modal-body">
        <div class="stat-grid">
          <div class="stat"><span>❤️ Health</span><strong>${Math.round(bird.health)}%</strong>${barHtml(bird.health, 'bar-health')}</div>
          <div class="stat"><span>💛 Happiness</span><strong>${Math.round(bird.happiness)}%</strong>${barHtml(bird.happiness, 'bar-happy')}</div>
          <div class="stat"><span>🤝 Trust</span><strong>${Math.round(bird.trust)}%</strong>${barHtml(bird.trust, 'bar-trust')}</div>
          <div class="stat"><span>⚖️ Weight</span><strong>${bird.weightGrams} g</strong><small>scale-set dosing</small></div>
        </div>
        ${moodHtml}
        ${intakeHtml}
        ${statusHtml}${miteHtml}${lifeLine}${trayClueHtml}${parentLine}${bondLine}${sexHtml}
        ${bird.favFood || bird.favActivity ? `<div class="card-section fav-line">
          <span>${bird.favFoodDiscovered ? `${favDef.emoji} Favorite food: <strong>${esc(favDef.name)}</strong>` : '❓ Favorite food: <strong>???</strong> — toss hand-treats to discover'}</span>
          <span>${ACTIVITIES[bird.favActivity]?.emoji ?? '🎯'} Favorite activity: <strong>${esc(ACTIVITIES[bird.favActivity]?.name ?? bird.favActivity)}</strong></span>
          ${bird.hasRescueLegBand ? '<span>💍 Stamped leg band</span>' : ''}
        </div>` : ''}
        ${careHtml}
        <div class="card-section">
          <h4>📝 Name</h4>
          <div class="rename-row">
            <input type="text" class="text-input" data-rename-input maxlength="16" value="${esc(bird.name)}" aria-label="Bird name" />
            <button type="button" class="btn btn-secondary" data-rename-save>Save</button>
          </div>
        </div>
        ${bandHtml}
        ${moveHtml}
        <div class="card-section">
          <h4>🕊️ Release &amp; Adoption</h4>
          ${releaseHtml}
        </div>
        <div class="card-disclaimer">${esc(REHABBER_DISCLAIMER)}</div>
      </div>`;
    this.paint(html, 'modal-bird');
    this.bindBird(bird);
  }

  private bindBird(bird: Pigeon): void {
    this.bind('[data-bench-bird]', () => {
      const id = bird.id;
      this.close();
      this.actions.openBench(id);
    });
    this.bind('[data-treat-bird]', () => {
      const res = this.store.handTreatBird(bird.id);
      if (!res.ok) showToast(res.error ?? 'Cannot treat right now.', 'warn', '⚠️');
      else this.actions.onSfx?.('treat');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-treat-food]', (el) => {
      const res = this.store.handTreatBird(bird.id, el.dataset.treatFood as FoodId);
      if (!res.ok) showToast(res.error ?? 'Cannot offer that right now.', 'warn', '⚠️');
      else this.actions.onSfx?.('treat');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-pet-bird]', () => {
      const res = this.store.petBird(bird.id);
      if (!res.ok) showToast(res.error ?? 'Not now.', 'warn', '🤚');
      else {
        this.actions.onSfx?.('heart');
        showToast(`${bird.name} ${res.message ?? 'enjoys the pet'}! +${res.happinessGain} Happiness${res.trustGain ? `, +${res.trustGain} Trust` : ''}${rewardNote(res)}.`, 'good', '💖');
      }
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-play-bird]', () => {
      const pv = previewTug(bird, this.store.now(), dayKey(this.store.now()));
      if (!pv.canPlay) {
        showToast(pv.error ?? 'Not now.', 'warn', '🌿');
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      this.actions.onSfx?.('open');
      this.openTug(bird.id);
    });
    this.bind('[data-scritch-bird]', () => {
      const res = this.store.scritchBird(bird.id);
      if (!res.ok) showToast(res.error ?? 'Not ready yet.', 'warn', '⚠️');
      else this.actions.onSfx?.('treat');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-rename-save]', () => {
      const input = this.container.querySelector<HTMLInputElement>('[data-rename-input]');
      const res = this.store.renameBird(bird.id, input?.value ?? '');
      if (!res.ok) showToast(res.error ?? 'Enter a name.', 'warn', '⚠️');
      else showToast(`Name set to ${input?.value.trim() ?? ''}.`, 'good', '📝');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-band]', (el) => {
      const hex = el.dataset.band === 'none' ? null : el.dataset.band!;
      const res = this.store.setIdBandColor(bird.id, hex);
      if (!res.ok) showToast(res.error ?? 'Cannot set that band.', 'warn', '⚠️');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-dna-test]', () => {
      const res = this.store.dnaTestBird(bird.id);
      if (!res.ok) showToast(res.error ?? 'Cannot start a DNA test right now.', 'warn', '⚠️');
      else {
        this.actions.onSfx?.('sparkle');
        showToast(res.message ?? 'DNA test started.', 'info', '🧬');
      }
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    // v1.43: Speed Up buttons on the card (recovery rest / treated-water timer, and DNA test).
    this.bind('[data-speedup-bird]', () => {
      const res = this.store.useSpeedUp({ kind: 'birdRecovery', birdId: bird.id });
      if (!res.ok) showToast(res.error ?? 'Cannot speed that up right now.', 'warn', '⏩');
      else this.actions.onSfx?.('sparkle');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-speedup-dna]', () => {
      const res = this.store.useSpeedUp({ kind: 'birdDna', birdId: bird.id });
      if (!res.ok) showToast(res.error ?? 'Cannot speed that up right now.', 'warn', '⏩');
      else this.actions.onSfx?.('sparkle');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-move-bird]', (el) => {
      const target = el.dataset.moveBird as RoomZoneId;
      const check = this.store.checkMoveBird(bird.id, target);
      if (!check.ok) {
        showToast(check.reason ?? 'Cannot move that bird.', 'warn', '⚠️');
        return;
      }
      if (check.needsMateConfirm) {
        this.movePrompt = { birdId: bird.id, target, mateId: check.mateId, mateName: check.mateName };
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      const res = this.store.moveBird(bird.id, target);
      if (!res.ok) showToast(res.error ?? 'Cannot move that bird.', 'warn', '⚠️');
      else showToast(res.message ?? 'Moved!', 'good', '🏡');
      this.birdId = null;
      this.close();
    });
    this.bind('[data-move-confirm]', (el) => {
      const prompt = this.movePrompt;
      if (!prompt) return;
      const mode = el.dataset.moveConfirm;
      if (mode === 'cancel') {
        this.movePrompt = null;
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      const res = this.store.moveBird(prompt.birdId, prompt.target, mode === 'mate');
      if (!res.ok) showToast(res.error ?? 'Cannot move right now.', 'warn', '⚠️');
      else showToast(res.message ?? 'Moved!', 'good', '🏡');
      this.movePrompt = null;
      this.birdId = null;
      this.close();
    });
    this.bind('[data-unquarantine]', () => {
      const res = this.store.releaseFromQuarantine(bird.id);
      if (!res.ok) showToast(res.error ?? 'Cannot leave quarantine yet.', 'warn', '🦠');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-release-start]', () => {
      this.openRelease(bird.id, 1);
    });
    this.bind('[data-adopt-start]', () => {
      this.openAdopt(bird.id);
    });
  }

  // =====================================================================================
  // Release two-step confirmation
  // =====================================================================================

  openRelease(birdId: string, step: 1 | 2): void {
    this.kind = 'release';
    this.releaseBirdId = birdId;
    this.releaseStep = step;
    this.rerender();
  }

  private renderRelease(): void {
    const st = this.store.state;
    const bird = st.birds.find((b) => b.id === this.releaseBirdId);
    if (!bird) { this.close(); return; }
    const elig = releaseEligibility(st, bird.id);
    if (!elig.eligible) {
      this.paint(`<div class="modal-head"><h2>Release</h2></div><div class="modal-body"><div class="status-box info">${esc(releaseBlockedMessage(elig.reasons, { birdName: bird.name, mateName: elig.mateName }))}</div><button type="button" class="btn btn-primary btn-full" data-release-cancel>Back to card</button></div>`, 'modal-small');
      this.bind('[data-release-cancel]', () => this.openBird(bird.id));
      return;
    }
    // v1.17: two bonded wild ferals leave together, so the goodbye names both birds.
    const mate = elig.pairReady && elig.mateId ? st.birds.find((b) => b.id === elig.mateId) ?? null : null;
    const highCare = elig.highCare;
    const both = mate ? `${esc(bird.name)} &amp; ${esc(mate.name)}` : esc(bird.name);
    const n = mate ? 2 : 1;
    const xpBase = BALANCE.XP.wildRelease * n;
    const rpBase = BALANCE.RP.wildRelease * n;
    const portraits = mate
      ? `${birdPortrait(bird.morph, { className: 'release-portrait' })}${birdPortrait(mate.morph, { className: 'release-portrait' })}`
      : birdPortrait(bird.morph, { className: 'release-portrait' });
    const body = this.releaseStep === 1
      ? `
        <div class="release-card">
          ${portraits}
          <h2>Ready to say goodbye, ${both}?</h2>
          <p class="release-copy">${mate
            ? `${esc(bird.name)} and ${esc(mate.name)} are bonded wild ferals, both with 100% Health, no wraps and no active treatment. Pigeons pair for life, so they fly free together!`
            : `${esc(bird.name)} is a wild feral with 100% Health, no wraps and no active treatment. The sky is calling!`}</p>
          <ul class="release-list">
            <li>+${xpBase} XP & +${rpBase} RP${mate ? ' (both birds)' : ''}</li>
            <li>${highCare ? `High-Care release bonus: +${BALANCE.XP.highCareRelease} XP per high-care bird & better Legendary odds!` : 'Tip: raise Happiness to 75+ and Trust to 40+ for a High-Care bonus.'}</li>
            <li>Reward draws: Enrichment Draw (+ Legendary chance every 5th release)</li>
            <li>${mate ? 'The pair stays together in the wild and may visit the park as happy Alumni' : `${esc(bird.name)} may return to the park as a happy Alumni visitor`}</li>
          </ul>
          <div class="card-action-row release-actions">
            <button type="button" class="btn btn-secondary" data-release-cancel>Not yet</button>
            <button type="button" class="btn btn-release" data-release-next>Continue</button>
          </div>
        </div>`
      : `
        <div class="release-card">
          ${portraits}
          <div class="modal-kicker">Final step</div>
          <h2>Release ${both} to the park${mate ? ' together' : ''}?</h2>
          <p class="release-copy">${mate
            ? 'This cannot be undone. Both birds will fly out together and stay a bonded pair in the wild.'
            : `This cannot be undone. ${esc(bird.name)} will fly out through the top of the Rescue Room to the Park Plaza and live free. You may spot ${esc(bird.name)} again as an Alumni!`}</p>
          <div class="card-action-row release-actions">
            <button type="button" class="btn btn-secondary" data-release-cancel>Back</button>
            <button type="button" class="btn btn-release btn-big" data-release-confirm>${mate ? 'Yes, release both 🕊️' : `Yes, release ${esc(bird.name)} 🕊️`}</button>
          </div>
        </div>`;
    this.paint(`<div class="modal-head"><div><div class="modal-kicker">Wild release · step ${this.releaseStep} of 2</div></div></div>${body}`, 'modal-small');
    this.bind('[data-release-next]', () => this.openRelease(bird.id, 2));
    this.bind('[data-release-cancel]', () => {
      if (this.releaseStep === 2) this.openRelease(bird.id, 1);
      else this.openBird(bird.id);
    });
    this.bind('[data-release-confirm]', () => {
      const id = bird.id;
      this.close();
      this.actions.confirmRelease(id);
    });
  }

  // =====================================================================================
  // Sanctuary adoption: pick the right adopter from today's three applicants
  // =====================================================================================

  openAdopt(birdId: string): void {
    this.kind = 'adopt';
    this.adoptBirdId = birdId;
    this.rerender();
  }

  private renderAdopt(): void {
    const st = this.store.state;
    const bird = st.birds.find((b) => b.id === this.adoptBirdId);
    if (!bird) { this.close(); return; }
    const elig = adoptionEligibility(st, bird.id);
    if (!elig.eligible) {
      this.paint(`<div class="modal-head"><div><div class="modal-kicker">Sanctuary adoption</div><h2>🏡 Adoption</h2></div></div><div class="modal-body"><div class="status-box info"><strong>Not ready for adoption</strong><span>${esc(adoptionBlockedMessage(elig.reasons))}</span></div><button type="button" class="btn btn-primary btn-full" data-adopt-cancel>Back to card</button></div>`, 'modal-small');
      this.bind('[data-adopt-cancel]', () => this.openBird(bird.id));
      return;
    }
    const mate = elig.bondedMateId ? st.birds.find((b) => b.id === elig.bondedMateId) ?? null : null;
    const today = dayKey(this.store.now());
    const applicants = adoptionApplicantsFor(bird, mate, today);
    const needs = adoptionNeeds(bird, mate);
    const labels = adoptionNeedsLabels(needs);
    const needsHtml = labels.length > 0
      ? `<span class="status-line">${labels.map((l) => esc(l)).join(' · ')}</span>`
      : `<span class="status-line">Easy-going: any loving home can fit this bird.</span>`;
    const rows = applicants.map((a) => `<div class="shop-row">
        <span class="shop-emoji">${a.emoji}</span>
        <div class="shop-info"><strong>${esc(a.name)}</strong><small>${esc(applicantTraitsLine(a))}</small></div>
        <button type="button" class="btn btn-buy" data-adopt-choose="${a.id}">Choose</button>
      </div>`).join('');
    const pairText = mate ? ` and ${esc(mate.name)}` : '';
    const slotText = mate ? 'their room slots' : 'the room slot';
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Sanctuary adoption · ${esc(today)}</div><h2>🏡 Find the right adopter for ${esc(bird.name)}</h2></div></div>
      <div class="modal-body">
        <p class="settings-copy">${esc(bird.name)} is a Sanctuary Resident (${esc(morphName(bird.morph))} · ${esc(ATTITUDES[bird.attitude]?.name ?? bird.attitude)}). Pick the applicant who fits ${mate ? `${esc(bird.name)} and ${esc(mate.name)}'s needs` : `${esc(bird.name)}'s needs`}. A wrong pick does no harm, so you can choose again.</p>
        ${mate ? `<div class="bin-note">💞 Bonded pair: ${esc(bird.name)} and ${esc(mate.name)} are adopted together. The adopter needs space for 2 birds and must fit both birds' needs.</div>` : ''}
        <div class="status-box info"><strong>What ${esc(bird.name)}${mate ? ` and ${esc(mate.name)}` : ''} ${mate ? 'need' : 'needs'}</strong>${needsHtml}</div>
        <section class="shop-section"><h3>Today's applicants (${applicants.length})</h3><div class="bin-note">Applicants refresh each day. Adoption is permanent: ${esc(bird.name)}${pairText} ${mate ? 'leave the sanctuary and free their room slots' : 'leaves the sanctuary and frees the room slot'}. It pays +${BALANCE.ADOPTION.rpPerBird} RP and +${BALANCE.ADOPTION.xpPerBird} XP per bird (+${BALANCE.ADOPTION.specialCareBonusXp} XP for a special-needs bird, +${BALANCE.ADOPTION.pairBonusXp} XP for a bonded pair).</div>${rows}</section>
        <button type="button" class="btn btn-secondary btn-full" data-adopt-cancel>Back to ${esc(bird.name)}'s card</button>
      </div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-adopt-choose]', (el) => {
      const applicantId = el.dataset.adoptChoose ?? '';
      // v1.21: the main loop adopts the bird, plays the goodbye cutscene, then opens the thank-you card.
      if (this.actions.confirmAdopt) {
        this.actions.confirmAdopt(bird.id, applicantId);
        return;
      }
      const res = this.store.adoptSanctuaryBird(bird.id, applicantId);
      if (!res.ok) {
        this.actions.onSfx?.('miss');
        showToast(res.error ?? 'That applicant is not the right match.', 'warn', '🏡');
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      this.actions.onSfx?.('success');
      showToast(res.message ?? `${bird.name} found a new home!`, 'good', '🏡');
      if (this.isOpen()) this.close();
    });
    this.bind('[data-adopt-cancel]', () => this.openBird(bird.id));
  }

  // v1.21: the thank-you card shows the adopted bird (or pair) in its new home.
  openAdoptThanks(card: AdoptThanks): void {
    this.adoptThanks = card;
    this.kind = 'adoptThanks';
    this.rerender();
  }

  private renderAdoptThanks(): void {
    const c = this.adoptThanks;
    if (!c) { this.close(); return; }
    const home = ADOPTER_HOME[c.applicant.home];
    const ex = ADOPTER_EXPERIENCE[c.applicant.experience];
    const pair = !!(c.mateName && c.mateMorph);
    const portraits = pair
      ? `${birdPortrait(c.birdMorph, { className: 'thanks-portrait' })}${birdPortrait(c.mateMorph!, { className: 'thanks-portrait' })}`
      : birdPortrait(c.birdMorph, { className: 'thanks-portrait' });
    const names = pair ? `${esc(c.birdName)} &amp; ${esc(c.mateName!)}` : esc(c.birdName);
    const owner = esc(c.applicant.name);
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Adoption day · thank-you card</div><h2>🏡 A new home for ${names}</h2></div></div>
      <div class="modal-body">
        <div class="thanks-card">
          <div class="thanks-home">
            <span class="thanks-home-emoji" aria-hidden="true">${home.emoji}</span>
            <div class="thanks-home-copy"><strong>${owner}’s ${esc(home.label)}</strong><small>${esc(home.blurb)}</small></div>
            <span class="thanks-home-heart" aria-hidden="true">❤️</span>
          </div>
          <div class="thanks-scene">
            <div class="thanks-window" aria-hidden="true">☀️</div>
            <div class="thanks-portraits">${portraits}</div>
            <div class="thanks-owner"><span aria-hidden="true">${esc(c.applicant.emoji)}</span>${owner}</div>
          </div>
          <p class="thanks-copy"><strong>${names}</strong> ${pair ? 'are' : 'is'} home! ${owner} sent a thank-you card: “They settled in straight away. Warm window spot, fresh water and a soft corner to nap. Thank you for caring for ${pair ? 'them' : 'this little one'}!”</p>
          <div class="thanks-badges">
            <span class="chip chip-good">${ex.emoji} ${esc(ex.label)}</span>
            <span class="chip">${home.emoji} ${esc(home.label)}</span>
            ${c.applicant.specialCare ? '<span class="chip">🩺 Special-needs ready</span>' : ''}
          </div>
          <div class="thanks-reward"><strong>+${c.rp} RP</strong><span>+${c.xp} XP</span></div>
        </div>
        <button type="button" class="btn btn-primary btn-full" data-thanks-done>Back to the room</button>
      </div>`;
    this.paint(html, 'modal-small');
    this.bind('[data-thanks-done]', () => this.close());
  }

  // =====================================================================================
  // Room picker + paint palettes
  // =====================================================================================

  /** Wave 3: aviary weather picker. Cosmetic only: it never changes bird stats. */
  openWeather(): void {
    this.kind = 'weather';
    this.rerender();
  }

  private renderWeather(): void {
    const s = this.store.state.settings;
    const on = s.weatherEnabled;
    const cur = WEATHER_LOOKS[s.weatherPreset] ?? WEATHER_LOOKS.morning;
    const cards = WEATHER_PRESETS.map((id) => {
      const l = WEATHER_LOOKS[id];
      const active = on && s.weatherPreset === id;
      return `<button type="button" class="toggle-card ${active ? 'on' : ''}" data-weather-preset="${id}"><span class="toggle-check">${active ? '✔' : ''}</span><span><strong>${l.emoji} ${esc(l.label)}</strong><small>${esc(l.blurb)}</small></span></button>`;
    }).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Outdoor Aviary</div><h2>🌤️ Aviary Weather</h2></div></div>
      <div class="modal-body">
        <p class="weather-intro">${on ? `Now showing: <strong>${cur.emoji} ${esc(cur.label)}</strong>.` : 'Weather is off. The aviary follows your local day and night sky.'} Weather is cosmetic only — it never changes your birds' health or happiness.</p>
        <section class="shop-section"><h3>Pick a sky</h3><div class="weather-list">${cards}</div></section>
        <button type="button" class="btn btn-secondary btn-full" data-weather-off ${on ? '' : 'disabled'}>${on ? 'Turn weather off (use normal day/night sky)' : 'Weather is off'}</button>
      </div>`;
    this.paint(html, '');
    this.bind('[data-weather-preset]', (el) => {
      const id = el.dataset.weatherPreset as WeatherPreset;
      if (!isWeatherPreset(id)) return;
      this.store.setSettings({ weatherEnabled: true, weatherPreset: id });
      this.actions.onSfx?.('weather');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-weather-off]', () => {
      this.store.setSettings({ weatherEnabled: false });
      this.actions.onSfx?.('toggle');
      this.repaint(this.panel?.scrollTop ?? 0);
    });
  }

  openRoomPicker(): void {
    this.kind = 'roomPicker';
    this.rerender();
  }

  private renderRoomPicker(): void {
    const st = this.store.state;
    const rooms: Array<{ id: RoomZoneId; locked: boolean; note?: string }> = [
      { id: 'room_1', locked: false },
      { id: 'room_2', locked: !st.room2Unlocked, note: st.room2Unlocked ? undefined : `Unlock for ${BALANCE.SHOP.room2} RP` },
      { id: 'aviary_1', locked: !st.aviaryUnlocked, note: st.aviaryUnlocked ? undefined : `Unlock for ${BALANCE.SHOP.aviary} RP` },
    ];
    const roomCards = rooms.map(({ id, locked, note }) => {
      const r = st.rooms[id];
      const isCurrent = st.activeRoomId === id;
      const count = st.birds.filter((b) => b.roomId === id || ((b.qRoomId ?? b.homeRoomId) === id && String(b.roomId).startsWith('quarantine'))).length;
      const name = iDName(id) ?? r?.name ?? id;
      const cap = roomCapacity(st, id);
      const expTier = roomExpansionTier(st, id);
      const expNote = expTier > 0 ? ` · Expanded +${expTier * BALANCE.ROOM_EXPANSION.slotsPerTier}` : '';
      let btn = '';
      if (locked) {
        btn = id === 'room_2'
          ? `<button type="button" class="btn btn-buy" data-unlock-room2b ${st.rescuePoints >= BALANCE.SHOP.room2 ? '' : 'disabled'}>Unlock · ${BALANCE.SHOP.room2} RP</button>`
          : `<button type="button" class="btn btn-buy" data-unlock-aviary ${st.rescuePoints >= BALANCE.SHOP.aviary ? '' : 'disabled'}>Unlock · ${BALANCE.SHOP.aviary} RP</button>`;
      } else if (isCurrent) {
        btn = '<span class="owned-tag">You are here ✓</span>';
      } else {
        btn = `<button type="button" class="btn btn-primary" data-enter-room="${id}">Enter</button>`;
      }
      return `<div class="room-card ${isCurrent ? 'current' : ''} ${locked ? 'locked' : ''}">
        <span class="room-emoji">${id === 'room_1' ? '🏠' : id === 'room_2' ? '🏡' : '🌤️'}</span>
        <div class="room-info"><strong>${esc(name)}</strong><small>${locked ? esc(note ?? 'Locked') : `${count}/${cap} birds${expNote} · ${r?.bowls.length ?? 0} bowls · ${r?.furniture.length ?? 0} furniture`}</small>${id === 'room_2' && !locked ? '<small>Separate bowls, decor and outbreak state. Shared pantry & Toy Bin.</small>' : ''}${id === 'aviary_1' ? `<small>${locked ? 'A sunny screened flight aviary for healthy grown-up residents.' : 'Sunny flights for healthy adult residents. Own bowls and decor; birds fly for joy.'}</small>` : ''}</div>
        ${btn}
      </div>`;
    }).join('');
    const pals = Object.values(PALETTES).map((p) => {
      const active = this.store.activeRoom.floorTheme === p.id;
      const unlocked = st.settings.godMode || st.level >= p.unlockLevel;
      return `<button type="button" class="paint-swatch ${active ? 'selected' : ''}" data-palette="${p.id}" ${unlocked ? '' : 'disabled'} title="${esc(p.name)}">
        <span class="paint-chip" style="background:linear-gradient(135deg, ${p.wallBase} 0 50%, ${p.floorBase} 50% 100%); border-color:${p.accent}"></span>
        <span>${esc(p.name)}${unlocked ? '' : ` 🔒 Lv ${p.unlockLevel}`}</span>
      </button>`;
    }).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Sanctuary</div><h2>Rescue Rooms</h2></div></div>
      <div class="modal-body">${roomCards}
        ${st.activeRoomId === 'aviary_1' ? '' : `<section class="shop-section"><h3>🎨 Paint this room</h3><div class="paint-grid">${pals}</div></section>`}
      </div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-enter-room]', (el) => {
      const res = this.store.setActiveRoom(el.dataset.enterRoom as RoomZoneId);
      if (!res.ok) showToast(res.error ?? 'Cannot enter that room.', 'warn', '⚠️');
      this.close();
    });
    // v1.40: keep the panel scroll position on these in-place repaints (unlock and paint).
    this.bind('[data-unlock-room2b]', () => {
      const res = this.store.unlockRoom2();
      if (!res.ok) showToast(res.error ?? 'Cannot unlock yet.', 'warn', '⚠️');
      else this.actions.onSfx?.('unlock');
      this.repaintScroll();
    });
    this.bind('[data-unlock-aviary]', () => {
      const res = this.store.unlockAviary();
      if (!res.ok) showToast(res.error ?? 'Cannot unlock yet.', 'warn', '⚠️');
      else this.actions.onSfx?.('unlock');
      this.repaintScroll();
    });
    this.bind('[data-palette]', (el) => {
      const res = this.store.setPalette(el.dataset.palette!);
      if (!res.ok) showToast(res.error ?? 'Paint locked.', 'warn', '⚠️');
      this.repaintScroll();
    });
  }

  // =====================================================================================
  // Outbreak checklist
  // =====================================================================================

  openOutbreak(): void {
    this.kind = 'outbreak';
    this.rerender();
  }

  private renderOutbreak(): void {
    const st = this.store.state;
    const now = this.store.now();
    const room = this.store.activeRoom;
    const cl = getContagionChecklist(st, room.id, now);
    if (!cl.active) {
      this.paint(`
        <div class="modal-head"><div><div class="modal-kicker">${esc(room.name)}</div><h2>Outbreak Checklist</h2></div></div>
        <div class="modal-body"><div class="status-box good"><strong>✅ No outbreak active</strong><span>Shared bowls are clean and no contagious birds are in ${esc(room.name)}. Wash hands between birds and keep new arrivals isolated if they look puffy or drop food.</span></div>
        <div class="card-disclaimer">${esc(BLEACH_WARNING)}</div></div>`, 'modal-mid');
      return;
    }
    const birdBtn = (b: Pigeon, label: string) => {
      const where = b.quarantineSlot != null && b.quarantineSlot >= BALANCE.QUARANTINE_BASE_SLOTS ? 'Quarantine Shelf' : isQuarantined(b) ? 'tote' : '';
      const meta = `${b.treatmentStage > 0 ? `stage ${b.treatmentStage}/${BALANCE.HEAL.cankerStages}` : b.inRoomInfection ? 'caught in room' : 'untreated'}${where ? ` · ${where}` : ''}`;
      return `<div class="outbreak-row"><span>${morphEmoji(b.morph)} <strong>${esc(b.name)}</strong> <small>${meta}</small></span><button type="button" class="btn btn-secondary btn-small" data-outbreak-bird="${b.id}">${label}</button></div>`;
    };
    const bowlRows = cl.flaggedBowls.map((b) => {
      const steps = ['Dump old contents', 'Spray diluted white vinegar', 'Rinse with clean water', 'Refill fresh'];
      return `<div class="outbreak-row"><span>🥣 <strong>${b.isBath ? 'Splash tray' : b.kind === 'water' ? 'Water bowl' : 'Seed bowl'}</strong> <small>${steps[Math.min(3, b.sanitizeStep)]}</small></span><button type="button" class="btn btn-secondary btn-small" data-outbreak-bowl="${b.id}">${steps[Math.min(3, b.sanitizeStep)]}</button></div>`;
    }).join('');
    const messRows = cl.contaminatedMesses.map((m) => `<div class="outbreak-row"><span>🧽 <strong>Contaminated mess</strong></span><button type="button" class="btn btn-secondary btn-small" data-outbreak-mess="${m.id}">Clean with vinegar</button></div>`).join('');
    const step1 = cl.floorContagious.filter((b) => !b.pendingTriage);
    const quarantineNeeded = cl.floorContagious.length > 0;
    // Name the real illness on the checklist card (for example "Respiratory Outbreak"), or keep it generic when mixed.
    const cause = outbreakCauseFor(st, room.id);
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">${esc(room.name)} · shared-bowl safety</div><h2>🦠 ${esc(cause.heading)} Checklist</h2></div></div>
      <div class="modal-body">
        <div class="outbreak-steps">
          <div class="outbreak-step ${cl.step1Done ? 'done' : ''}">
            <h3>${cl.step1Done ? '✅' : '1️⃣'} Step 1 · Isolate contagious birds</h3>
            <p>Contagious birds on the room floor can flag shared bowls. Keep them in a Quarantine tote until their water course finishes.</p>
            ${step1.length ? step1.map((b) => birdBtn(b, b.inRoomInfection ? 'Isolate + water course' : b.pendingTriage ? 'Care Bench intake' : b.treatmentStage <= 0 ? 'Care Bench intake' : 'Open')).join('') : '<div class="outbreak-ok">No contagious birds on the floor.</div>'}
            ${quarantineNeeded ? '<div class="outbreak-hint">Tip: birds caught inside the room have a one-tap Isolate button. Other arrivals finish Care Bench intake and choose a Quarantine tote. Slots beyond the 2 clear totes rest on the free Quarantine Shelf.</div>' : ''}
          </div>
          <div class="outbreak-step ${cl.step2Done ? 'done' : ''}">
            <h3>${cl.step2Done ? '✅' : '2️⃣'} Step 2 · Sanitize flagged bowls & messes</h3>
            <p>Each flagged shared bowl needs: <strong>Dump → Spray diluted white vinegar → Rinse → Refill</strong>. The amber ring clears after the refill.</p>
            ${bowlRows || '<div class="outbreak-ok">No flagged bowls.</div>'}
            ${messRows}
            ${cl.contaminatedMesses.length ? '<div class="outbreak-hint">Contaminated messes also need cleaning before the outbreak can close.</div>' : ''}
          </div>
          <div class="outbreak-step ${cl.step3Done ? 'done' : ''}">
            <h3>${cl.step3Done ? '✅' : '3️⃣'} Step 3 · Finish the treated-water course</h3>
            <p>Each sick bird needs its own care course. Water-course illnesses (canker, respiratory infection, coccidiosis) need 3 timed treated-water refreshes; mites clear after their mist course. Log each check-in when its timer completes. Timers tick in real time.</p>
            ${cl.untreated.map((b) => birdBtn(b, 'Care Bench intake')).join('')}
            ${cl.readyCheckins.map((b) => birdBtn(b, 'Log check-in now')).join('')}
            ${cl.waitingCheckins.map((b) => `<div class="outbreak-row"><span>⏳ <strong>${esc(b.name)}</strong> <small>next check-in in ${formatDuration(Math.max(0, (b.healCompleteAtMs ?? now) - now))}</small></span></div>`).join('')}
            ${cl.allContagious.length === 0 ? '<div class="outbreak-ok">All contagious birds are clear.</div>' : ''}
          </div>
        </div>
        <div class="outbreak-hint">Active-play contagion pauses while the game is closed. While active, a healthy bird drinking from a flagged bowl has a risk every 90 seconds.</div>
        <div class="card-disclaimer">${esc(BLEACH_WARNING)}</div>
        <button type="button" class="btn btn-primary btn-big btn-full" data-modal-close>Done</button>
      </div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-outbreak-bird]', (el) => {
      const id = el.dataset.outbreakBird!;
      const b = st.birds.find((x) => x.id === id);
      if (b?.inRoomInfection) {
        // Fast re-triage: 1-tap Isolate -> water course, no Weigh/Diagnosis bench.
        const res = this.store.isolateInfectedBird(id);
        if (!res.ok) showToast(res.error ?? 'Cannot isolate that bird right now.', 'warn', '🧺');
        this.repaintScroll();
        return;
      }
      this.close();
      this.actions.openBench(id);
      void b;
    });
    this.bind('[data-outbreak-bowl]', (el) => {
      const res = this.store.bowlAction(el.dataset.outbreakBowl!);
      if (!res.ok) showToast(res.error ?? 'Bowl step failed.', 'warn', '⚠️');
      else if (res.message) showToast(res.message, 'info', '🧴');
      this.repaintScroll();
    });
    this.bind('[data-outbreak-mess]', (el) => {
      const res = this.store.cleanMess(el.dataset.outbreakMess!);
      if (!res.ok) showToast(res.error ?? 'Could not clean that.', 'warn', '⚠️');
      this.repaintScroll();
    });
    this.container.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); this.close(); }));
  }

  // =====================================================================================
  // Field guide
  // =====================================================================================

  openGuide(): void {
    this.kind = 'guide';
    this.rerender();
  }

  openFirstGuide(): void {
    this.kind = 'firstGuide';
    this.rerender();
  }

  /** v1.46: first-launch card — play the First Play Guide or skip it. No close button and no backdrop close. */
  openWelcome(): void {
    this.kind = 'welcome';
    this.rerender();
  }

  private renderWelcome(): void {
    const html = `
      <div class="welcome-card">
        <div class="welcome-art" aria-hidden="true">🐦</div>
        <div class="modal-kicker">Your first rescue</div>
        <h2>Welcome to My Pigeon Rescue!</h2>
        <p class="welcome-byline">${esc(APP_BYLINE)}</p>
        <p class="welcome-copy">A wild pigeon needs your help. The <strong>First Play Guide</strong> walks you through your first rescue in 10 short steps, one glowing tap at a time.</p>
        <p class="welcome-copy">Want to explore on your own first? Skip the guide. Your free Starter Kit still waits in the Toy Bin.</p>
        <div class="welcome-actions">
          <button type="button" class="btn btn-primary btn-big btn-full" data-welcome-play>🧭 Play the tutorial</button>
          <button type="button" class="btn btn-secondary btn-big btn-full" data-welcome-skip>Skip the tutorial</button>
        </div>
        <p class="welcome-note">You can reopen the guide from 📖 Guide any time. Your progress saves by itself.</p>
      </div>`;
    this.paint(html, 'modal-welcome', false);
    this.bind('[data-welcome-play]', () => {
      const res = this.store.chooseTutorialPlay();
      this.close();
      this.actions.onSfx?.('click');
      showToast(res.message ?? 'Tutorial on — follow the glowing steps.', 'good', '🧭');
    });
    this.bind('[data-welcome-skip]', () => {
      const res = this.store.skipFirstPlayGuide();
      this.close();
      this.actions.onSfx?.('sparkle');
      showToast(res.message ?? 'Tutorial skipped.', 'good', '🧭');
    });
  }

  private renderFirstGuide(): void {
    const cur = clampGuideStep(this.store.state.onboardingStep ?? FIRST_PLAY_GUIDE.length);
    const allDone = cur >= FIRST_PLAY_GUIDE.length;
    // v1.46: a player who skipped from the welcome card never ran the steps — keep this page as a plain checklist.
    const skipped = allDone && this.store.state.tutorialChoice === 'skip';
    // v1.50: guided entry point. The page can start, continue or replay the First Play Guide coach.
    const entry = this.store.firstPlayGuideEntryStep();
    const roomName = this.store.activeRoom.name;
    const rows = FIRST_PLAY_GUIDE.map((g, i) => {
      const done = !skipped && i < cur;
      const current = !skipped && i === cur;
      return `<li class="fpg-step ${done ? 'done' : ''} ${current ? 'current' : ''}">
        <span class="fpg-dot">${done ? '✓' : g.icon}</span>
        <span class="fpg-text"><strong>${i + 1}. ${esc(g.title)}</strong><small>${esc(g.body)}</small></span>
        ${current ? '<span class="fpg-tag">Now</span>' : done ? '<span class="fpg-tag done">Done</span>' : ''}
      </li>`;
    }).join('');
    const hint = !allDone
      ? '🧭 During the First Play Guide, only the highlighted control is active. After step 10, the whole sanctuary is yours. Your progress saves by itself.'
      : skipped
        ? '🧭 You skipped the guided tour. Use these steps as a checklist any time. Your progress saves by itself.'
        : entry == null
          ? '🧭 The guided tutorial starts at the scouting step and needs one free bird spot in this room.'
          : `🧭 The guided tutorial starts at Step ${entry + 1} of ${FIRST_PLAY_GUIDE.length} and shows each tap on screen.${entry === 0 ? ' Your free Starter Kit is in the Toy Bin.' : ''} Your progress stays.`;
    const startBox = allDone && entry == null
      ? `<div class="status-box info"><strong>🏠 ${esc(roomName)} is full</strong><span>Make one free spot for a rescue bird, then open this page again to start the guided tutorial.</span></div>`
      : '';
    const startBtn = allDone && entry == null
      ? ''
      : `<button type="button" class="btn btn-primary btn-big btn-full" data-first-guide-start>${allDone ? '🧭 Start the guided tutorial' : '🧭 Continue the guided tutorial'}</button>`;
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Your first rescue, step by step</div><h2>🧭 First Play Guide</h2></div></div>
      <div class="modal-body">
        ${allDone
          ? skipped
            ? '<div class="status-box info"><strong>🧭 Tutorial skipped</strong><span>You chose to explore on your own. Open 🎨 Decorate → 🧸 Toy Bin to place your free Starter Kit, then tap 🚪 Go Scouting for your first rescue. Or start the guided tutorial below.</span></div>'
            : '<div class="status-box good"><strong>🎉 Guide complete!</strong><span>You built a room, rescued a bird and sent one home. Keep caring for your flock and grow the sanctuary at your own pace.</span></div>'
          : `<div class="guide-intro">Step ${cur + 1} of ${FIRST_PLAY_GUIDE.length}. Follow the glowing guide on screen. Each step opens the next tap.</div>`}
        ${startBox}
        ${startBtn}
        <ol class="fpg-list">${rows}</ol>
        <div class="outbreak-hint">${hint}</div>
        <button type="button" class="btn ${startBtn ? 'btn-secondary' : 'btn-primary'} btn-big btn-full" data-modal-close>Got it</button>
      </div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-modal-close]', () => this.close());
    this.bind('[data-first-guide-start]', () => {
      // Close the page first so the coach never draws its ring over the closing panel for a frame.
      this.close();
      const res = this.store.startFirstPlayGuide();
      if (!res.ok) {
        showToast(res.error ?? 'Could not start the guided tutorial.', 'warn', '🧭');
        return;
      }
      this.actions.onSfx?.('click');
      showToast(res.message ?? 'First Play Guide on — follow the glowing steps.', 'good', '🧭');
    });
  }

  private renderGuide(): void {
    const level = this.store.state.level;
    const cards = FIELD_GUIDE.map((c) => {
      // A Field Guide badge earned in the field unlocks its card early (for example the emergency card from a vet return).
      const earned = this.store.state.unlockedFieldGuideIds.includes(c.id);
      const lockedByLevel = !earned && c.minLevel != null && level < c.minLevel;
      // v1.12: some cards unlock through play (for example the Event Release card unlocks on first rescue).
      const lockedByPlay = !earned && c.requiresUnlock === true;
      const locked = lockedByLevel || lockedByPlay;
      const open = !!this.guideOpen[c.id];
      if (locked) {
        const lockTag = lockedByPlay ? (c.unlockHint ?? 'Rescue an event release') : `Level ${c.minLevel}`;
        return `<div class="guide-card locked"><div class="guide-head"><span class="guide-emoji">🔒</span><div><span class="guide-tag">${esc(c.tag)}</span><strong>${esc(c.title)}</strong></div><span class="owned-tag locked">${esc(lockTag)}</span></div></div>`;
      }
      return `<div class="guide-card ${open ? 'open' : ''}">
        <button type="button" class="guide-head" data-guide-toggle="${c.id}">
          <span class="guide-emoji">${c.emoji}</span>
          <span class="guide-title"><span class="guide-tag">${esc(c.tag)}</span><strong>${esc(c.title)}</strong><small>${esc(c.summary)}</small></span>
          <span class="guide-chev">${open ? '▾' : '▸'}</span>
        </button>
        ${open ? `<div class="guide-body">
          ${c.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
          ${c.chart ? droppingChartHtml() : ''}
          ${c.safetyNote ? `<div class="guide-safety">⚠️ ${esc(c.safetyNote)}</div>` : ''}
          ${this.store.state.unlockedFieldGuideIds.includes(c.id) ? '<div class="guide-badge">🎖️ Field Guide badge earned!</div>' : ''}
        </div>` : ''}
      </div>`;
    }).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Pigeon care & city scouting</div><h2>📖 Field Guide</h2></div></div>
      <div class="modal-body">
        <button type="button" class="btn btn-secondary btn-full" data-open-first-guide>🧭 First Play Guide · steps & guided tour</button>
        <div class="guide-intro">${esc(REHABBER_DISCLAIMER)}</div>
        ${cards}
        <div class="card-disclaimer">${esc(BLEACH_WARNING)}</div>
      </div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-guide-toggle]', (el) => {
      const id = el.dataset.guideToggle!;
      this.guideOpen[id] = !this.guideOpen[id];
      const scroll = this.panel?.scrollTop ?? 0;
      this.rerender();
      if (this.panel) this.panel.scrollTop = scroll;
    });
    this.bind('[data-open-first-guide]', () => this.openFirstGuide());
  }

  // =====================================================================================
  // Settings / Export / Import / Reset
  // =====================================================================================

  openSettings(): void {
    this.kind = 'settings';
    this.resetStep = 0;
    this.backupConfirm = false;
    this.importConfirm = false;
    this.importError = '';
    this.importDraft = '';
    this.rerender();
  }

  /** v1.23: main pushes the cloud save status here; Settings re-renders when something changed. */
  setCloudStatus(status: CloudStatus): void {
    const sig = `${status.configured}|${status.signedIn}|${status.displayName ?? ''}|${status.phase}|${status.message}`;
    this.cloud = status;
    if (sig === this.cloudSig) return;
    this.cloudSig = sig;
    if (this.kind === 'settings') this.repaint(this.panel?.scrollTop ?? 0);
  }

  /** v1.23: Account & cloud save section for Settings. v1.29: hidden while the game is local-save only. */
  private cloudSectionHtml(): string {
    if (!CLOUD_ACCOUNTS_ENABLED) return '';
    const c = this.cloud;
    let body = '';
    if (!c.configured) {
      body = `<p class="settings-copy">Cloud save is not set up in this copy yet. For now your sanctuary is saved only in this browser. Use the save code below to back it up or move it to another device.</p>`;
    } else if (!c.signedIn) {
      const busy = c.phase === 'signingIn' || c.phase === 'syncing';
      const note = c.message || 'Until you sign in, the game is saved in this browser only.';
      body = `<p class="settings-copy">Sign in with Facebook to keep your sanctuary safe and load it on any device. You can also play as a guest — your save then stays in this browser.</p>
        <button type="button" class="btn btn-primary btn-full" data-cloud-facebook ${busy ? 'disabled' : ''}>${c.phase === 'signingIn' ? 'Opening Facebook…' : '📘 Continue with Facebook'}</button>
        <div class="settings-note" data-cloud-status aria-live="polite">${esc(note)}</div>`;
    } else {
      const busy = c.phase === 'syncing' || c.phase === 'saving';
      const note = c.message || 'Cloud save is on. It saves as you play.';
      body = `<p class="settings-copy">Signed in as <strong>${esc(c.displayName ?? 'your Facebook account')}</strong>. Your sanctuary saves to your account and loads on any device when you sign in. Your save also stays on this device for offline play.</p>
        <div class="settings-note" data-cloud-status aria-live="polite">${esc(note)}</div>
        <div class="card-action-row">
          <button type="button" class="btn btn-secondary" data-cloud-sync ${busy ? 'disabled' : ''}>🔄 ${c.phase === 'syncing' ? 'Syncing…' : 'Sync now'}</button>
          <button type="button" class="btn btn-ghost" data-cloud-signout>Sign out</button>
        </div>`;
    }
    return `<section class="settings-section cloud-section">
          <h3>☁️ Account &amp; cloud save</h3>
          ${body}
        </section>`;
  }
  private renderSettings(): void {
    const st = this.store.state;
    const s = st.settings;
    const code = this.store.exportCode();
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Audio, accessibility & save data</div><h2>⚙️ Settings</h2></div></div>
      <div class="modal-body">
        <section class="settings-section">
          <h3>🔊 Audio</h3>
          <label class="slider-row"><span>Music</span><input type="range" min="0" max="100" value="${Math.round(s.musicVol * 100)}" data-slider="musicVol" aria-label="Music volume" /><output>${Math.round(s.musicVol * 100)}%</output></label>
          <label class="slider-row"><span>Sound effects</span><input type="range" min="0" max="100" value="${Math.round(s.sfxVol * 100)}" data-slider="sfxVol" aria-label="Sound effects volume" /><output>${Math.round(s.sfxVol * 100)}%</output></label>
          <label class="slider-row"><span>Environment</span><input type="range" min="0" max="100" value="${Math.round(s.ambienceVol * 100)}" data-slider="ambienceVol" aria-label="Environment noise volume" /><output>${Math.round(s.ambienceVol * 100)}%</output></label>
          <button type="button" class="btn btn-secondary btn-full" data-test-sound>🔔 Test sound</button>
          <div class="settings-note" data-sound-status aria-live="polite">Tap Test sound to play a chime and check your speakers.</div>
          <button type="button" class="toggle-card ${s.muted ? 'on' : ''}" data-toggle="muted"><span class="toggle-check">${s.muted ? '✔' : ''}</span><span><strong>Mute all sound</strong><small>Silence music, coos, environment noise and effects.</small></span></button>
        </section>
        <section class="settings-section">
          <h3>♿ Accessibility</h3>
          <button type="button" class="toggle-card ${s.reducedMotion ? 'on' : ''}" data-toggle="reducedMotion"><span class="toggle-check">${s.reducedMotion ? '✔' : ''}</span><span><strong>Reduced motion</strong><small>Shorter camera glides, calm release cutscene, slower pulse timing.</small></span></button>
          <button type="button" class="toggle-card ${s.lockDaylight ? 'on' : ''}" data-toggle="lockDaylight"><span class="toggle-check">${s.lockDaylight ? '✔' : ''}</span><span><strong>Lock Daylight: ${s.lockDaylight ? 'ON' : 'OFF'}</strong><small>OFF follows your local clock (morning, bright midday, golden hour, royal-blue lamp-lit evening). ON keeps sunny midday light all day.</small></span></button>
          <button type="button" class="toggle-card ${s.showFloorDroppings ? 'on' : ''}" data-toggle="showFloorDroppings"><span class="toggle-check">${s.showFloorDroppings ? '✔' : ''}</span><span><strong>Show Floor Droppings: ${s.showFloorDroppings ? 'ON' : 'OFF'}</strong><small>ON shows tiny stylized droplet clues. OFF swaps every floor dropping for a neutral tidy sparkle-towel sweep spot — zero floor-poop visuals. The Care Bench Tray Magnifier and Flock Inspector still show the abstract clue card, and all rewards stay the same.</small></span></button>
          <button type="button" class="toggle-card ${s.weatherEnabled ? 'on' : ''}" data-toggle="weatherEnabled"><span class="toggle-check">${s.weatherEnabled ? '✔' : ''}</span><span><strong>Aviary Weather: ${s.weatherEnabled ? 'ON' : 'OFF'}</strong><small>ON shows your picked weather look (${esc((WEATHER_LOOKS[s.weatherPreset] ?? WEATHER_LOOKS.morning).label)}) in the Outdoor Aviary. Tap the Weather button in the aviary to pick a sky. Cosmetic only.</small></span></button>
          <div class="settings-note">Music follows each place: a cozy room loop, a bright aviary melody, a lively city tune and a calm night track. <em>${s.useCustomMusic ? 'Custom stems on' : 'Synth soundtrack'}</em>.</div>
        </section>
        ${this.cloudSectionHtml()}
        <section class="settings-section">
          <h3>💾 Save code &amp; backup</h3>
          ${this.store.loadWarning ? `<div class="bench-feedback warn" role="status">💾 ${esc(this.store.loadWarning)}</div>` : ''}
          <p class="settings-copy">${BUILD_TARGET === 'fb'
            ? 'Your sanctuary is saved to your player profile after every action. Copy this checksummed code to back up your sanctuary or move it to another device.'
            : 'Your sanctuary is saved on this device in this browser after every action. There is no account or login right now. Copy this checksummed code to back up your sanctuary or move it to another device.'}</p>
          ${this.store.hasBackupSave() ? (this.backupConfirm
            ? `<div class="confirm-box danger"><strong>Restore the backup save?</strong><span>This replaces your sanctuary with the last backup copy. Use it if the current save looks wrong or empty.</span><div class="card-action-row"><button type="button" class="btn btn-secondary" data-backup-cancel>Cancel</button><button type="button" class="btn btn-danger" data-backup-yes>Yes, restore backup</button></div></div>`
            : `<button type="button" class="btn btn-secondary btn-full" data-backup-start>♻️ Restore backup save</button>`) : ''}
          <textarea class="code-box" readonly rows="3" data-export-code aria-label="Export save code">${esc(code)}</textarea>
          <div class="card-action-row"><button type="button" class="btn btn-secondary" data-copy-code>📋 Copy code</button><button type="button" class="btn btn-secondary" data-select-code>Select all</button></div>
          <p class="settings-copy">Importing a save code <strong>replaces</strong> your current sanctuary. Codes are validated with a checksum before loading.</p>
          <textarea class="code-box" rows="3" placeholder="Paste an MPR1… save code here" data-import-code aria-label="Import save code">${esc(this.importDraft)}</textarea>
          ${this.importError ? `<div class="bench-feedback warn">${esc(this.importError)}</div>` : ''}
          ${this.importConfirm ? `<div class="confirm-box danger"><strong>Replace this sanctuary?</strong><span>Your current birds, rooms, items and tokens will be overwritten by the imported save. This cannot be undone.</span><div class="card-action-row"><button type="button" class="btn btn-secondary" data-import-cancel>Cancel</button><button type="button" class="btn btn-danger" data-import-yes>Yes, import & replace</button></div></div>` : `<button type="button" class="btn btn-secondary btn-full" data-import-start>📥 Import save code</button>`}
        </section>
        ${qaModeEnabled() ? `<section class="settings-section">
          <h3>🧪 Testing</h3>
          <p class="settings-copy">Use God mode to test the whole game. It is saved in this save only.</p>
          <button type="button" class="toggle-card ${s.godMode ? 'on' : ''}" data-toggle="godMode"><span class="toggle-check">${s.godMode ? '✔' : ''}</span><span><strong>God mode (testing): ${s.godMode ? 'ON' : 'OFF'}</strong><small>ON opens every room, city zone and carrier, fills RP, Golden Tokens and spins, and removes prices, room caps, cooldowns and release/adoption requirements. OFF returns to normal prices, caps and care rules. Things you unlocked stay unlocked.</small></span></button>
          ${s.godMode ? '<div class="settings-note" data-god-status>God mode is ON. Press it again to turn it off.</div>' : ''}
        </section>` : ''}
        <section class="settings-section danger-zone">
          <h3>🧹 Reset all progress</h3>
          <p class="settings-copy">Starts a brand-new empty sanctuary: Rescue Room 1 is empty again, with the free Starter Kit in the Toy Bin and one Window Cut Voucher. All birds, names, unlocks, RP, Golden Tokens and decor reset. Settings are kept.</p>
          ${CLOUD_ACCOUNTS_ENABLED && this.cloud.signedIn ? `<div class="settings-note">☁️ You are signed in to cloud save. Reset clears this device only. To start a brand-new cloud sanctuary too, tap Sign out above first, then reset and sign in again.</div>` : ''}
          ${this.resetStep === 1 ? `<div class="confirm-box danger"><strong>Delete everything and start over?</strong><span>Type <b>RESET</b> below to confirm. This clears all birds, names, unlocks, RP, Golden Tokens and decor. This cannot be undone.</span><input type="text" class="code-input reset-input" data-reset-input placeholder="Type RESET" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Type RESET to confirm" /><div class="card-action-row"><button type="button" class="btn btn-secondary" data-reset-cancel>Keep my sanctuary</button><button type="button" class="btn btn-danger" data-reset-yes disabled>Reset everything</button></div></div>` : `<button type="button" class="btn btn-danger-outline btn-full" data-reset-start>Reset all progress…</button>`}
        </section>
        ${aboutSectionHtml(BUILD_TARGET, { version: APP_VERSION })}
        <div class="card-disclaimer">${esc(REHABBER_DISCLAIMER)}<br><br>${esc(BLEACH_WARNING)}</div>
        <div class="settings-version">${esc(APP_TITLE)}${STUDIO_BADGE ? ` · ${esc(STUDIO_BADGE)}` : ''}${CREATOR_TAG ? ` · ${esc(CREATOR_TAG)}` : ''} · v${esc(APP_VERSION)} · Wave 1 · save v${st.saveVersion}${st.saveVersion !== BALANCE.SAVE_VERSION ? ` (schema v${BALANCE.SAVE_VERSION})` : ''}</div>
      </div>`;
    this.paint(html, 'modal-tall');
    // Sliders
    this.container.querySelectorAll<HTMLInputElement>('[data-slider]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.slider as 'musicVol' | 'sfxVol' | 'ambienceVol';
        const val = Number(inp.value) / 100;
        this.store.setSettings({ [key]: val });
        const out = inp.parentElement?.querySelector('output');
        if (out) out.textContent = `${Math.round(val * 100)}%`;
        this.actions.afterSettings();
      });
    });
    // Import textarea draft preservation without re-rendering on each keystroke
    const importBox = this.container.querySelector<HTMLTextAreaElement>('[data-import-code]');
    importBox?.addEventListener('input', () => {
      this.importDraft = importBox.value;
    });
    // v1.23 cloud save: start Facebook Login through main and the cloud manager.
    this.bind('[data-cloud-facebook]', () => this.actions.cloudSignInFacebook?.());
    this.bind('[data-cloud-sync]', () => this.actions.cloudSyncNow?.());
    this.bind('[data-cloud-signout]', () => this.actions.cloudSignOut?.());
    this.bind('[data-test-sound]', () => {
      const msg = this.actions.testSound?.() ?? 'Sound test is not ready.';
      const status = this.container.querySelector('[data-sound-status]');
      if (status) status.textContent = msg;
    });
    this.bind('[data-toggle]', (el) => {
      const key = el.dataset.toggle as 'muted' | 'reducedMotion' | 'lockDaylight' | 'showFloorDroppings' | 'weatherEnabled' | 'godMode';
      this.store.setSettings({ [key]: !this.store.state.settings[key] });
      this.actions.afterSettings();
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-copy-code]', async () => {
      const box = this.container.querySelector<HTMLTextAreaElement>('[data-export-code]');
      if (!box) return;
      try {
        await navigator.clipboard.writeText(box.value);
        showToast('Save code copied to clipboard.', 'good', '📋');
      } catch {
        box.select();
        try { document.execCommand('copy'); showToast('Save code copied.', 'good', '📋'); } catch { showToast('Long-press the code box and copy it manually.', 'info', '📋'); }
      }
    });
    this.bind('[data-select-code]', () => {
      const box = this.container.querySelector<HTMLTextAreaElement>('[data-export-code]');
      if (box) { box.focus(); box.select(); }
    });
    this.bind('[data-import-start]', () => {
      const codeIn = this.container.querySelector<HTMLTextAreaElement>('[data-import-code]')?.value.trim() ?? '';
      this.importDraft = codeIn;
      if (!codeIn) {
        this.importError = 'Paste a save code first.';
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      this.importError = '';
      this.importConfirm = true;
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-import-cancel]', () => {
      this.importConfirm = false;
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-import-yes]', () => {
      const res = this.store.importFromCode(this.importDraft);
      if (!res.ok) {
        this.importError = res.error ?? 'That save code is not valid.';
        this.importConfirm = false;
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      this.importConfirm = false;
      this.importDraft = '';
      showToast('Save imported! Welcome back to your sanctuary.', 'good', '📥');
      this.close();
      this.actions.afterImport();
    });
    this.bind('[data-backup-start]', () => {
      this.backupConfirm = true;
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-backup-cancel]', () => {
      this.backupConfirm = false;
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-backup-yes]', () => {
      const res = this.store.restoreBackupSave();
      this.backupConfirm = false;
      if (!res.ok) {
        showToast(res.error ?? 'The backup save could not be restored.', 'warn', '💾');
        this.repaint(this.panel?.scrollTop ?? 0);
        return;
      }
      showToast('Backup save restored!', 'good', '♻️');
      this.close();
      this.actions.afterImport();
    });
    this.bind('[data-reset-start]', () => {
      this.resetStep = 1;
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    this.bind('[data-reset-cancel]', () => {
      this.resetStep = 0;
      this.repaint(this.panel?.scrollTop ?? 0);
    });
    const resetInput = this.container.querySelector<HTMLInputElement>('[data-reset-input]');
    const resetYes = this.container.querySelector<HTMLButtonElement>('[data-reset-yes]');
    resetInput?.addEventListener('input', () => {
      if (resetYes) resetYes.disabled = resetInput.value.trim().toUpperCase() !== 'RESET';
    });
    this.bind('[data-reset-yes]', () => {
      // Two-step safeguard: the player must type RESET before the button works.
      if (!resetInput || resetInput.value.trim().toUpperCase() !== 'RESET') return;
      this.store.resetAll();
      this.resetStep = 0;
      this.close();
      this.actions.afterReset();
    });
  }

  // =====================================================================================
  // Scouting setup (room) & bait info (city)
  // =====================================================================================

  openScout(): void {
    const st = this.store.state;
    // v1.3 Front Door soft-gate: starter kit + first window before the first scouting trip.
    if (st.onboardingStep < 3) {
      showToast('Place the starter bowls and cubby, then cut your first window before scouting Park Plaza.', 'info', '🪟');
      return;
    }
    // v1.49: First Play Guide step 3 can never open with an empty pantry: one guide gift of seed if needed.
    this.store.ensureGuideScoutBait();
    this.kind = 'scout';
    this.scoutZonePicked = null;
    this.scoutBaitPicked = null;
    if (!this.scoutFood || (st.pantry[this.scoutFood] ?? 0) <= 0) {
      this.scoutFood = PLAYABLE_FOOD_IDS.find((id) => (st.pantry[id] ?? 0) > 0) ?? st.loadoutFood;
    }
    if (!this.scoutZone || !st.unlockedCityZones.includes(this.scoutZone)) {
      // Default to the newest unlocked zone (Park Plaza first).
      const unlocked = CITY_ZONE_IDS.filter((z) => st.unlockedCityZones.includes(z));
      this.scoutZone = unlocked[unlocked.length - 1] ?? 'park_plaza';
    }
    this.rerender();
  }

  private renderScout(): void {
    const st = this.store.state;
    const selected = this.scoutFood ?? st.loadoutFood;
    const zoneId: CityZoneId = this.scoutZone && st.unlockedCityZones.includes(this.scoutZone) ? this.scoutZone : 'park_plaza';
    const zone = cityZoneDef(zoneId);
    const anyFood = PLAYABLE_FOOD_IDS.some((id) => (st.pantry[id] ?? 0) > 0);
    // v1.41: in First Play Guide step 3 the player must pick the place and the bait themselves,
    // so the default zone and bait show no selected mark until the player taps them.
    const guidePick = clampGuideStep(st.onboardingStep ?? FIRST_PLAY_GUIDE.length) === 3;
    const shownZone: CityZoneId | null = guidePick && !this.scoutZonePicked ? null : zoneId;
    const shownFood: FoodId | null = guidePick && !this.scoutBaitPicked ? null : selected;
    const zoneCards = CITY_ZONE_IDS.map((zid) => {
      const z = CITY_ZONES[zid];
      const unlocked = st.unlockedCityZones.includes(zid);
      const active = shownZone === zid;
      const affordable = st.rescuePoints >= z.unlockRp;
      return `<div class="zone-card ${active ? 'selected' : ''} ${unlocked ? '' : 'locked'}">
        <button type="button" class="zone-pick" data-scout-zone="${zid}" ${unlocked ? '' : 'disabled'}>
          <span class="zone-emoji">${z.emoji}</span>
          <span class="zone-info"><strong>${esc(z.name)}${active ? ' ✓' : ''}</strong><small>${esc(z.kicker)} · ${esc(unlocked ? z.searchHint : (zid === 'winter_plaza' ? 'Frosty pavers, fluffed birds & Sunflower Hearts.' : zid === 'train_station' ? 'More Stringfoot cases & bread crowds.' : 'Lost domestics, fancy breeds & wind-swept feathers.'))}</small></span>
          ${unlocked ? `<span class="zone-radio">${active ? '●' : '○'}</span>` : ''}
        </button>
        ${unlocked ? '' : `<button type="button" class="btn btn-buy zone-unlock" data-unlock-zone="${zid}" ${affordable ? '' : 'disabled'}>🔓 ${z.unlockRp} RP</button>`}
      </div>`;
    }).join('');
    const cards = PLAYABLE_FOOD_IDS.map((id) => {
      const f = FOODS[id];
      const qty = st.pantry[id] ?? 0;
      const fav = zone.spawn.favours.includes(id);
      return `<button type="button" class="bait-card ${shownFood === id ? 'selected' : ''}" data-scout-food="${id}" ${qty > 0 ? '' : 'disabled'}>
        <span class="bait-emoji">${f.emoji}</span>
        <span class="bait-info"><strong>${esc(f.name)}${fav ? ' · ⭐ zone favorite' : ''}</strong><small>${esc(f.cityAttraction)}</small><span class="shop-meta">In pantry: ${qty} · ${esc(f.capturePerk)}</span></span>
        <span class="bait-radio">${shownFood === id ? '●' : '○'}</span>
      </button>`;
    }).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Front Door · ${zone.emoji} ${esc(zone.name)}</div><h2>🗺️ Go Scouting</h2></div></div>
      <div class="modal-body">
        <div class="card-section"><div class="support-label">Pick a city zone</div><div class="zone-list">${zoneCards}</div></div>
        <p class="settings-copy">${esc(zone.blurb)} <strong>${esc(zone.baitHint)}</strong></p>
        <div class="card-section"><div class="support-label">Pick the bait for this trip</div><div class="bait-list">${cards}</div></div>
        <div class="card-section fav-line"><span>🛡️ ${esc(SAFETY_STANCE_SHORT)}</span><span>🌾 Seeds are deducted <strong>only when thrown</strong> — unthrown bait stays in your pantry.</span><span>🔎 Scan 3 healthy birds for an Observation Walk bonus (+${BALANCE.OBSERVATION_XP} XP).</span><span>🍞 Watch for tourist bread crowds that hide injury tells.</span></div>
        ${anyFood ? '' : '<div class="bench-feedback warn">Your pantry is empty! Buy seeds in the Store first.</div>'}
        <button type="button" class="btn btn-primary btn-big btn-full" data-start-trip ${anyFood ? '' : 'disabled'}>${zone.emoji} Visit ${esc(zone.name)}</button>
      </div>`;
    this.paint(html, 'modal-mid');
    this.bind('[data-scout-zone]', (el) => {
      // v1.40: picking a zone, unlocking a zone or picking bait repaints in place; keep the scroll.
      this.scoutZone = el.dataset.scoutZone as CityZoneId;
      this.scoutZonePicked = this.scoutZone;
      this.repaintScroll();
    });
    this.bind('[data-unlock-zone]', (el) => {
      const res = this.store.unlockCityZone(el.dataset.unlockZone as CityZoneId);
      if (!res.ok) {
        showToast(res.error ?? 'Cannot unlock that zone yet.', 'warn', '⚠️');
        return;
      }
      this.scoutZone = el.dataset.unlockZone as CityZoneId;
      this.scoutZonePicked = this.scoutZone;
      this.repaintScroll();
    });
    this.bind('[data-scout-food]', (el) => {
      this.scoutFood = el.dataset.scoutFood as FoodId;
      this.scoutBaitPicked = this.scoutFood;
      this.repaintScroll();
    });
    this.bind('[data-start-trip]', () => {
      const food = this.scoutFood ?? selected;
      const zid: CityZoneId = this.scoutZone && st.unlockedCityZones.includes(this.scoutZone) ? this.scoutZone : 'park_plaza';
      const res = this.store.startCityTrip(food, zid);
      if (!res.ok) {
        showToast(res.error ?? 'Cannot visit the plaza right now.', 'warn', '⚠️');
        return;
      }
      this.close();
      this.actions.onCityStarted();
    });
  }

  openBait(): void {
    this.kind = 'bait';
    this.rerender();
  }

  private renderBait(): void {
    const st = this.store.state;
    const city = st.city;
    if (!city) { this.close(); return; }
    const cur = FOODS[city.selectedFood];
    const zdef = cityZoneDef(city.zoneId);
    const rows = PLAYABLE_FOOD_IDS.map((id) => {
      const f = FOODS[id];
      const active = city.selectedFood === id;
      return `<div class="shop-row ${active ? 'current' : ''}">
        <span class="shop-emoji">${f.emoji}</span>
        <div class="shop-info"><strong>${esc(f.name)}${active ? ' · this trip' : ''}</strong><small>${esc(f.cityAttraction)}</small><span class="shop-meta">In pantry: ${st.pantry[id] ?? 0} · ${esc(f.roomPerk)}</span></div>
        ${active ? '<span class="owned-tag">Bait ✓</span>' : ''}
      </div>`;
    }).join('');
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">${zdef.emoji} ${esc(zdef.name)} bait</div><h2>${cur.emoji} ${esc(cur.name)}</h2></div></div>
      <div class="modal-body">
        <div class="bin-note">Bait is chosen for the whole trip, so the flock stays settled. Head home to switch — unthrown bait stays in your pantry.</div>
        ${rows}
      </div>`;
    this.paint(html, 'modal-mid', true);
  }

  // =====================================================================================
  // Draw card & bread tip
  // =====================================================================================

  // =====================================================================================
  // v1.13 Daily panel: short daily goals + Mystery Feather Bag + quick care check-in
  // =====================================================================================

  openDaily(): void {
    this.kind = 'daily';
    this.dailyBagReward = null;
    this.rerender();
  }

  private renderDaily(): void {
    const st = this.store.state;
    const nowMs = this.store.now();
    const cfg = BALANCE.DAILY_GOALS;
    const g = this.store.getDailyGoals();
    // v1.40: the panel reads the same check-in date the claim button writes (lastCheckInDate).
    const careReady = st.lastCheckInDate !== dayKey(nowMs);
    const bagWait = Math.max(0, (st.featherBagReadyAtMs ?? 0) - nowMs);
    const goalRow = (icon: string, label: string, count: number, target: number): string => {
      const done = count >= target;
      const pct = Math.min(100, Math.round((count / Math.max(1, target)) * 100));
      return `<div class="daily-goal${done ? ' is-done' : ''}">
        <span class="daily-goal-ic" aria-hidden="true">${icon}</span>
        <span class="daily-goal-text"><strong>${esc(label)}</strong><small>${count}/${target}</small></span>
        <span class="daily-goal-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
        <span class="daily-goal-check" aria-hidden="true">${done ? '✓' : ''}</span>
      </div>`;
    };
    const goalsBtn = g.claimed
      ? `<button type="button" class="btn btn-secondary btn-full" disabled>Gift claimed — new goals tomorrow</button>`
      : g.allDone
        ? `<button type="button" class="btn btn-primary btn-full" data-daily-claim>Open gift box: +${cfg.rewardRp} RP, +${cfg.rewardXp} XP</button>`
        : `<button type="button" class="btn btn-secondary btn-full" disabled>Gift box locked (${g.doneCount}/${g.total})</button>`;
    let bagHtml: string;
    if (this.dailyBagReward) {
      bagHtml = `<div class="bag-reveal">
          <span class="bag-reveal-ic" aria-hidden="true">${esc(this.dailyBagReward.icon)}</span>
          <strong>${esc(this.dailyBagReward.label)}</strong>
          <p class="daily-note">Added! The next bag arrives in ${esc(formatDuration(BALANCE.FEATHER_BAG.cooldownMs))}.</p>
          <button type="button" class="btn btn-primary btn-full" data-bag-collect>Collect</button>
        </div>`;
    } else if (bagWait <= 0) {
      bagHtml = `<div class="bag-ready">
          <span class="feather-bag-art" aria-hidden="true">👜<i>🪶</i></span>
          <p class="daily-note">A little bag of feathers arrived! It holds RP, sometimes Golden Tokens, and rarely a room gift.</p>
          <button type="button" class="btn btn-primary btn-full" data-bag-open>Open the bag</button>
        </div>`;
    } else {
      bagHtml = `<div class="bag-wait">
          <span class="feather-bag-art is-sleeping" aria-hidden="true">👜<i>🪶</i></span>
          <p class="daily-note">The next bag is ready in <strong>${esc(formatDuration(bagWait))}</strong>.</p>
        </div>`;
    }
    const html = `
      <div class="modal-head"><div><div class="modal-kicker">Everyday rituals</div><h2>🎯 Daily</h2></div></div>
      <div class="modal-body daily-panel">
        <section class="daily-card">
          <div class="daily-card-head"><span class="daily-card-title">🎁 Daily care check-in</span><span class="daily-streak">Day ${Math.max(1, st.dailyStreakCount)}</span></div>
          ${careReady
            ? `<p class="daily-note">One tap keeps your care streak alive.</p><button type="button" class="btn btn-primary btn-full" data-daily-care>Claim today's check-in</button>`
            : `<p class="daily-note">✓ Checked in today. Come back tomorrow!</p>`}
        </section>
        <section class="daily-card">
          <div class="daily-card-head"><span class="daily-card-title">✅ Short daily goals</span><span class="daily-streak">${g.doneCount}/${g.total}</span></div>
          ${goalRow('🐦', `Pet ${g.petTarget} birds`, g.pet, g.petTarget)}
          ${goalRow('🧹', `Clean ${g.cleanTarget} messes`, g.clean, g.cleanTarget)}
          ${goalRow('🚪', 'Scout the city once', g.scout, g.scoutTarget)}
          <p class="daily-note">${g.claimed ? 'Gift claimed — new goals tomorrow.' : g.allDone ? 'All done! Open today\'s gift box.' : 'Finish all three for a gift box. Goals reset each day.'}</p>
          ${goalsBtn}
        </section>
        <section class="daily-card">
          <div class="daily-card-head"><span class="daily-card-title">🪶 Mystery feather bag</span><span class="daily-streak">Free</span></div>
          ${bagHtml}
        </section>
      </div>`;
    this.paint(html, 'modal-tall');
    this.bind('[data-daily-care]', () => {
      const res = this.store.claimDailyCheckIn();
      if (!res.ok && res.error) showToast(res.error, 'warn', '🎁');
      this.actions.onSfx?.(res.ok ? 'coin' : 'error');
      this.repaintScroll();
    });
    this.bind('[data-daily-claim]', () => {
      const res = this.store.claimDailyGoals();
      if (!res.ok) { this.toastResult(res); this.actions.onSfx?.('error'); return; }
      this.toastResult(res, '🎯');
      this.actions.onSfx?.('coin');
      this.repaintScroll();
    });
    this.bind('[data-bag-open]', () => {
      // Keep the scroll from before the store tick: the bag's own change event repaints the panel
      // once while the reward block is not set yet, which would clamp the scroll early.
      const scroll = this.panel?.scrollTop ?? 0;
      const res = this.store.openFeatherBag();
      if (!res.ok || !res.reward) { this.toastResult(res); this.actions.onSfx?.('error'); return; }
      this.dailyBagReward = { icon: res.reward.icon, label: res.reward.label };
      this.actions.onSfx?.('sparkle');
      this.repaint(scroll);
    });
    this.bind('[data-bag-collect]', () => {
      this.dailyBagReward = null;
      this.actions.onSfx?.('click');
      this.close();
    });
  }

  /** v1.13: level-up gift — pick one of three face-down cards for a small reward. */
  showLevelUpGift(level: number, remaining: number): void {
    this.clearDrawSpin();
    this.kind = 'levelGift';
    this.levelGiftLevel = level;
    this.levelGiftPicked = null;
    this.levelGiftReward = null;
    this.renderLevelUpGift(remaining);
  }

  private renderLevelUpGift(remaining = this.store.state.levelGiftsDue): void {
    const picked = this.levelGiftPicked;
    const reward = this.levelGiftReward;
    const cards = [0, 1, 2].map((i) => {
      const isPicked = picked === i;
      const dim = picked !== null && !isPicked;
      const face = isPicked && reward
        ? `<span class="gift-card-icon">${esc(reward.icon)}</span><span class="gift-card-label">${esc(reward.label)}</span>`
        : `<span class="gift-card-icon">🎁</span><span class="gift-card-label">${picked === null ? 'Tap to pick' : '…'}</span>`;
      const aria = picked === null ? `Pick gift card ${i + 1}` : isPicked && reward ? `Gift: ${esc(reward.label)}` : `Gift card ${i + 1}`;
      return `<button type="button" class="level-gift-card${isPicked ? ' is-picked' : ''}${dim ? ' is-dim' : ''}" data-gift-card="${i}"${picked !== null ? ' disabled' : ''} aria-label="${aria}">${face}</button>`;
    }).join('');
    const html = `
      <div class="level-gift ${picked !== null ? 'is-revealed' : ''}">
        <div class="draw-rays" aria-hidden="true"></div>
        <div class="draw-kicker">⭐ Level ${this.levelGiftLevel} reached!</div>
        <h2>${picked === null ? 'Pick a level-up gift!' : 'You got…'}</h2>
        <p class="draw-sub">${picked === null ? 'Three cards, one prize. Pick the one that feels lucky.' : reward ? `${esc(reward.icon)} ${esc(reward.label)} — added to your sanctuary.` : ''}</p>
        <div class="level-gift-cards" role="group" aria-label="Level-up gift cards">${cards}</div>
        ${picked !== null ? `<button type="button" class="btn btn-primary btn-big btn-full" data-gift-collect>${remaining > 0 ? `Next gift (${remaining} left)` : 'Collect'}</button>` : ''}
      </div>`;
    this.paint(html, 'modal-draw', false);
    if (picked === null) {
      this.bind('[data-gift-card]', (el) => {
        const idx = Number(el.dataset.giftCard);
        const res = this.store.claimLevelUpGift();
        if (!res.ok || !res.reward) {
          if (res.error) showToast(res.error, 'warn', '🎁');
          this.close();
          return;
        }
        this.levelGiftPicked = Number.isFinite(idx) ? idx : 0;
        this.levelGiftReward = { icon: res.reward.icon, label: res.reward.label };
        this.actions.onSfx?.('sparkle');
        this.renderLevelUpGift(this.store.state.levelGiftsDue);
      });
    } else {
      this.bind('[data-gift-collect]', () => {
        if (this.store.state.levelGiftsDue > 0) {
          this.levelGiftPicked = null;
          this.levelGiftReward = null;
          this.actions.onSfx?.('page');
          this.renderLevelUpGift(this.store.state.levelGiftsDue);
        } else {
          this.actions.onSfx?.('coin');
          this.close();
        }
      });
    }
  }

  showDraw(item: DrawQueueItem, onCollect: () => void): void {
    if (this.kind === 'draw') return;
    this.kind = 'draw';
    this.drawItem = item;
    // v1.6: Legendary and Epic spins open the wheel of chance first, then reveal the item. Reduced motion goes straight to the card.
    const wheelKind: 'legendary' | 'epic' | null = item.pool === 'legendary' ? 'legendary' : item.source === 'Epic Spin' ? 'epic' : null;
    if (wheelKind && !this.store.state.settings.reducedMotion) {
      this.paintDrawWheel(item, onCollect, wheelKind);
      return;
    }
    this.paintDrawCard(item, onCollect);
  }

  /** v1.6: wheel of chance. A real casino-style prize wheel: tap it, and it spins, ticks and lands under the pointer. */
  private paintDrawWheel(item: DrawQueueItem, onCollect: () => void, kind: 'legendary' | 'epic'): void {
    this.clearDrawSpin();
    const legendary = item.pool === 'legendary';
    const tier: ItemTier = item.tier ?? 'gold';
    const spec = kind === 'legendary' ? legendaryWheel(item.itemId) : epicWheel(tier);
    const stepDeg = 360 / spec.segments.length;
    const kicker = item.source === 'Epic Spin' ? '✨ Epic Spin' : '🌟 Legendary Spin Gacha';
    const html = `
      <div class="draw-card draw-wheel-card ${legendary ? 'draw-legendary' : 'draw-enrichment'} draw-tier-${tier}" data-spin-wheel>
        <div class="draw-rays" aria-hidden="true"></div>
        <div class="draw-kicker">${kicker}</div>
        <button type="button" class="wheel-stage" data-wheel-spin aria-label="Spin the wheel of chance">
          <span class="wheel-shadow" aria-hidden="true"></span>
          <span class="wheel-rotor" aria-hidden="true">${wheelFaceSvg(spec)}</span>
          <span class="wheel-hub" aria-hidden="true">SPIN</span>
          <span class="wheel-glow" aria-hidden="true"></span>
          <span class="wheel-pointer" aria-hidden="true">${WHEEL_POINTER_SVG}</span>
          <span class="wheel-spark" aria-hidden="true">✦</span>
        </button>
        <div class="wheel-label" data-wheel-label role="status">Tap the wheel to spin!</div>
      </div>`;
    this.paint(html, 'modal-draw', false);
    const stage = this.container.querySelector<HTMLButtonElement>('[data-wheel-spin]');
    if (!stage) return;
    stage.addEventListener('click', () => {
      if (stage.disabled) return;
      stage.disabled = true;
      const hub = this.container.querySelector<HTMLElement>('.wheel-hub');
      const label = this.container.querySelector<HTMLElement>('[data-wheel-label]');
      if (hub) hub.textContent = '…';
      if (label) label.textContent = 'Round and round it goes…';
      this.actions.onSfx?.('click');
      this.runWheel(item, onCollect, stepDeg, spec.winIndex);
    });
  }

  /** v1.6: animate the wheel: fast take-off, long slow-down, a tick each time a peg passes the pointer, then the winner. */
  private runWheel(item: DrawQueueItem, onCollect: () => void, stepDeg: number, winIndex: number): void {
    const rotor = this.container.querySelector<HTMLElement>('.wheel-rotor');
    const pointer = this.container.querySelector<HTMLElement>('.wheel-pointer');
    const label = this.container.querySelector<HTMLElement>('[data-wheel-label]');
    const hub = this.container.querySelector<HTMLElement>('.wheel-hub');
    if (!rotor) return;
    const stage = this.container.querySelector<HTMLElement>('[data-wheel-spin]');
    const spark = this.container.querySelector<HTMLElement>('.wheel-spark');
    const reduced = this.store.state.settings.reducedMotion;
    const turns = 5 + Math.floor(Math.random() * 2);
    const total = landingAngle(stepDeg, winIndex, Math.random(), turns);
    const duration = 4200;
    const start = performance.now();
    let crossed = 0;
    let lastTickAt = 0;
    let nearMissed = false;
    const finish = (): void => {
      rotor.style.transform = `rotate(${total.toFixed(2)}deg)`;
      stage?.classList.add('is-landed');
      if (hub) hub.textContent = '★';
      if (label) {
        label.textContent = `The wheel says: ${item.title}`;
        label.classList.add('is-win');
      }
      this.actions.onSfx?.('sparkle');
      this.drawSpinTimer = window.setTimeout(() => {
        this.drawSpinTimer = null;
        if (this.kind === 'draw' && this.drawItem?.id === item.id) this.paintDrawCard(item, onCollect);
      }, 1000);
    };
    const frame = (now: number): void => {
      const t = Math.min(1, (now - start) / duration);
      const theta = total * spinProgress(t);
      rotor.style.transform = `rotate(${theta.toFixed(2)}deg)`;
      // v1.13 near-miss: when the wedge just before the winner passes the pointer, wobble and tease.
      if (!nearMissed && !reduced && t >= 0.8 && theta >= total - stepDeg * 1.15) {
        nearMissed = true;
        if (pointer) {
          pointer.classList.remove('flap');
          void pointer.offsetWidth;
          pointer.classList.add('near-miss');
        }
        if (label) label.textContent = 'Ooh… so close!';
      }
      const cross = Math.floor(theta / stepDeg);
      if (cross > crossed) {
        crossed = cross;
        if (now - lastTickAt >= 48) {
          lastTickAt = now;
          // Ticks climb in pitch as the wheel slows, and each peg sparks at the pointer.
          this.actions.onSfx?.('wheelTick', 0.2 + t * 0.9);
          if (pointer) {
            pointer.classList.remove('flap');
            void pointer.offsetWidth;
            pointer.classList.add('flap');
          }
          if (spark) {
            spark.classList.remove('pop');
            void spark.offsetWidth;
            spark.classList.add('pop');
          }
        }
      }
      if (t >= 1) { this.drawSpinRaf = null; finish(); return; }
      this.drawSpinRaf = window.requestAnimationFrame(frame);
    };
    this.drawSpinRaf = window.requestAnimationFrame(frame);
  }

  private clearDrawSpin(): void {
    if (this.drawSpinTimer !== null) { window.clearTimeout(this.drawSpinTimer); this.drawSpinTimer = null; }
    if (this.drawSpinRaf !== null) { window.cancelAnimationFrame(this.drawSpinRaf); this.drawSpinRaf = null; }
  }

  /** Show the reward card for a draw (item, duplicate choice, collect button). */
  private paintDrawCard(item: DrawQueueItem, onCollect: () => void): void {
    const legendary = item.pool === 'legendary';
    const isEpic = item.source === 'Epic Spin';
    const tier: ItemTier = item.tier ?? 'green';
    const dupChoice = item.duplicate && item.duplicateChoiceOpen;
    const dupCrate = dupChoice && item.duplicateKind === 'crate';
    const html = `
      <div class="draw-card ${legendary ? 'draw-legendary' : 'draw-enrichment'} draw-tier-${tier}" data-tier="${tier}">
        <div class="draw-rays" aria-hidden="true"></div>
        <div class="draw-kicker">${isEpic ? '✨ Epic Spin' : legendary ? '🌟 Legendary Gacha' : '🎁 Enrichment Draw'}</div>
        <div class="draw-rank">${tierBadge(tier)}</div>
        <div class="draw-icon">${esc(item.icon || '🎁')}</div>
        <h2>${esc(item.title)}</h2>
        <p class="draw-sub">${esc(item.subtitle)}</p>
        ${item.source ? `<div class="draw-source">${esc(item.source)}</div>` : ''}
        ${item.tokensAwarded && !dupChoice ? `<div class="draw-tokens">🪙 +${item.tokensAwarded} Golden Tokens</div>` : ''}
        ${dupChoice ? `
          <div class="draw-dup">
            <p>${dupCrate
              ? `<strong>Another fancy rescue!</strong> Keep the new bird as a second sanctuary resident, or exchange the crate for <strong>+${item.tokensAwarded} Golden Tokens</strong>.`
              : `<strong>Duplicate!</strong> Keep a spare copy in the Toy Bin, or trade it for <strong>+${item.tokensAwarded} Golden Tokens</strong>.`}</p>
            <div class="card-action-row draw-actions">
              <button type="button" class="btn btn-secondary" data-draw-keep>${dupCrate ? 'Keep the new bird' : 'Keep a copy'}</button>
              <button type="button" class="btn btn-primary" data-draw-token>${dupCrate ? `Exchange crate for +${item.tokensAwarded} 🪙` : `Trade for +${item.tokensAwarded} 🪙`}</button>
            </div>
          </div>` : `<button type="button" class="btn btn-primary btn-big btn-full" data-draw-collect>Collect ${legendary ? '🌟' : '🎁'}</button>`}
      </div>`;
    this.paint(html, 'modal-draw', false);
    if (dupChoice) {
      this.bind('[data-draw-keep]', () => {
        if (dupCrate) {
          const res = this.store.resolveCrateDuplicate(item.id, true);
          if (!res.ok && res.error) showToast(res.error, 'warn', '🎁');
        } else {
          this.store.resolveEnrichmentDuplicate(item.id, true);
        }
        this.store.dismissDraw(item.id);
        this.close();
        onCollect();
      });
      this.bind('[data-draw-token]', () => {
        if (dupCrate) {
          const res = this.store.resolveCrateDuplicate(item.id, false);
          if (!res.ok) {
            showToast(res.error ?? 'Open the crate or try again.', 'warn', '🪙');
            return;
          }
        } else {
          this.store.resolveEnrichmentDuplicate(item.id, false);
        }
        this.store.dismissDraw(item.id);
        this.close();
        onCollect();
      });
    } else {
      this.bind('[data-draw-collect]', () => {
        this.store.dismissDraw(item.id);
        this.close();
        onCollect();
      });
    }
  }

  showBreadTip(onClose?: () => void): void {
    if (this.kind !== 'none') return;
    this.kind = 'breadTip';
    const html = `
      <div class="bread-tip">
        <div class="bread-emoji">🍞</div>
        <div class="modal-kicker">Park Plaza tip</div>
        <h2>${esc(BREAD_HAZARD.tipTitle)}</h2>
        <p>${esc(BREAD_HAZARD.tipBody)}</p>
        <div class="guide-safety">💡 ${esc(BREAD_HAZARD.tipExtra)}</div>
        <button type="button" class="btn btn-primary btn-big btn-full" data-bread-ok>Got it — choose better bait 🌾</button>
      </div>`;
    this.paint(html, 'modal-bread', false);
    this.bind('[data-bread-ok]', () => {
      this.close();
      onClose?.();
    });
  }

  get isDraw(): boolean {
    return this.kind === 'draw';
  }
}

function iDName(id: RoomZoneId): string | null {
  if (id === 'room_1') return 'Sunny Loft · Room 1';
  if (id === 'room_2') return 'Garden Nook · Room 2';
  return 'Outdoor Aviary';
}

// Re-export helpers that main may use with the same import site.
export { esc as escapeHtml };
