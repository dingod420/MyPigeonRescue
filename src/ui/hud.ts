import { xpForNextLevel } from '../data/balance';
import { AILMENTS } from '../data/ailments';
import { FOODS } from '../data/foods';
import { getCatalogItem } from '../data/catalog';
import { FIRST_PLAY_GUIDE_DONE, clampGuideStep } from '../data/firstPlayGuide';
import { cityZoneDef } from '../data/cityZones';
import { WEATHER_LOOKS } from '../engine/weatherSystem';
import { dayKey, formatDuration } from '../state/clock';
import { isHealthFull, isParentRaisingYoung, needsFinalCheck } from '../systems/genetics';
import { ACHIEVEMENT_DEFS, freeSpinBadgeLabel, freeSpinCount, freeSpinHint } from '../systems/draws';
import type { RoomEventChip } from '../state/types';
import type { Store } from '../state/store';
import { esc } from './helpers';

export interface HudLabel {
  id: string;
  text: string;
  sub?: string;
  world: { x: number; y: number; z: number };
  tone?: 'info' | 'good' | 'warn' | 'bad';
  kind?: string;
  dataset?: Record<string, string>;
}

export type DecorRotation = 0 | 90 | 180 | 270;

export interface HudContext {
  view: 'room' | 'city';
  roomTool: 'play' | 'decorate';
  cityTool: 'scatter' | 'orbit';
  decor: { binItemId: string | null; selectedUid: string | null; rotation: DecorRotation; trophyId: string | null };
  tutorialHidden: boolean;
}

export interface HudActions {
  openRoomPicker(): void;
  openWeather(): void;
  openStore(tab?: 'shop' | 'bin' | 'pantry'): void;
  openGuide(): void;
  openFirstGuide(): void;
  openRoster(): void;
  openTrophies(): void;
  pickTrophy(id: string): void;
  openCooBird(): void;
  openSettings(): void;
  openScout(): void;
  toggleDecorate(): void;
  exitDecorate(): void;
  rotateDecor(): void;
  storeSelectedFurniture(): void;
  setCityTool(tool: 'scatter' | 'orbit'): void;
  zoomIn(): void;
  zoomOut(): void;
  headHome(): void;
  openBaitPicker(): void;
  openDaily(): void;
  onRoomEvent(chip: RoomEventChip): void;
  onLabel(label: HudLabel): void;
  dismissTutorial(): void;
}

const EVENT_ICON: Record<string, string> = { outbreak: '🦠', crate: '🎁', egg: '🥚', checkin: '🩺' };

/**
 * v1.54 (phone play test): where one world label should sit. The label stays on-screen and slides left
 * of the zoom button column when its box would touch it, so "+" never covers a label or takes its taps.
 */
export function placeLabel(
  p: { x: number; y: number },
  size: { w: number; h: number },
  vw: number,
  vh: number,
  topClamp: number,
  zoom: { left: number; top: number; bottom: number } | null,
): { x: number; y: number } {
  const halfW = Math.min(size.w / 2, vw / 2 - 8);
  let x = Math.max(halfW + 6, Math.min(vw - halfW - 6, p.x));
  const y = Math.max(topClamp + size.h, Math.min(vh - 150, p.y));
  if (zoom && x + halfW > zoom.left - 6 && y > zoom.top - 6 && y - size.h < zoom.bottom + 6) {
    x = Math.max(halfW + 6, zoom.left - 6 - halfW);
  }
  return { x, y };
}

export type LabelBox = { left: number; top: number; right: number; bottom: number };

/**
 * v1.57: the hidden golden feather sits on a random floor tile, so its small "✨ Golden feather!" chip often lands on
 * another world label (Care Bench, a bowl, a bird...). Its bubble hangs above the tile: bottom edge at y.
 * If its box overlaps another label box, lift the bubble just above that label; when the top clamp (HUD rows, hint
 * bar) leaves no room up there, drop it just below instead. Returns the new bottom edge (the anchor y).
 */
export function clearLabelOverlap(box: LabelBox, others: LabelBox[], topClamp: number, vh: number, gap = 4): number {
  const h = box.bottom - box.top;
  let top = box.top;
  let bottom = box.bottom;
  const hitsAt = (): LabelBox[] => others.filter((o) => box.left < o.right - 1 && box.right > o.left + 1 && top < o.bottom - 1 && bottom > o.top + 1);
  for (let pass = 0; pass < 4; pass++) {
    const hits = hitsAt();
    if (hits.length === 0) break;
    const upTop = Math.min(...hits.map((o) => o.top)) - gap - h;
    if (upTop >= topClamp) {
      top = upTop;
      bottom = upTop + h;
      continue;
    }
    const downBottom = Math.max(...hits.map((o) => o.bottom)) + gap + h;
    if (downBottom <= vh - 150) {
      bottom = downBottom;
      top = downBottom - h;
      continue;
    }
    break;
  }
  return bottom;
}

export class Hud {
  private hudEl: HTMLElement;
  private labelEl: HTMLElement;
  private store: Store;
  private actions: HudActions;
  private ctx: HudContext = {
    view: 'room',
    roomTool: 'play',
    cityTool: 'scatter',
    decor: { binItemId: null, selectedUid: null, rotation: 0, trophyId: null },
    tutorialHidden: false,
  };
  private sig = '';
  private chips: RoomEventChip[] = [];
  private labels: HudLabel[] = [];
  private labelEls = new Map<string, HTMLElement[]>();
  private labelSizes = new Map<HTMLElement, { w: number; h: number }>();
  private labelSig = '';
  // v1.54 (phone play test): cached zoom button column, so world labels can slide left of it.
  private zoomFabEl: HTMLElement | null = null;
  private zoomRect: { left: number; top: number; bottom: number; vw: number; vh: number } | null = null;
  private zoomRetryAt = 0;
  private topClamp = 92;
  // v1.9: count-up numbers for the RP and token pills.
  private shownRp = -1;
  private shownTokens = -1;
  private countRaf = 0;

  constructor(hudEl: HTMLElement, labelEl: HTMLElement, store: Store, actions: HudActions) {
    this.hudEl = hudEl;
    this.labelEl = labelEl;
    this.store = store;
    this.actions = actions;
    this.hudEl.addEventListener('click', (e) => this.onClick(e));
    this.labelEl.addEventListener('click', (e) => this.onLabelClick(e));
    // v1.56: keep bottom toasts and the sound chip above the bottom bar when the window or viewport changes size.
    window.addEventListener('resize', () => this.syncBottomBarLift());
    window.addEventListener('orientationchange', () => this.syncBottomBarLift());
  }

  setContext(patch: Partial<HudContext>): void {
    this.ctx = { ...this.ctx, ...patch, decor: patch.decor ? { ...patch.decor } : this.ctx.decor };
    this.render();
  }

  get context(): HudContext {
    return this.ctx;
  }

  private onClick(e: Event): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act], [data-event-idx]');
    if (!target) return;
    e.preventDefault();
    const idx = target.dataset.eventIdx;
    if (idx != null) {
      const chip = this.chips[Number(idx)];
      if (chip) this.actions.onRoomEvent(chip);
      return;
    }
    switch (target.dataset.act) {
      case 'roomPicker': this.actions.openRoomPicker(); break;
      case 'weather': this.actions.openWeather(); break;
      case 'store': this.actions.openStore('shop'); break;
      case 'guide': this.actions.openGuide(); break;
      case 'firstGuide': this.actions.openFirstGuide(); break;
      case 'roster': this.actions.openRoster(); break;
      case 'openTrophies': this.actions.openTrophies(); break;
      case 'pickTrophy': this.actions.pickTrophy(target.dataset.trophyId ?? ''); break;
      case 'coo': this.actions.openCooBird(); break;
      case 'settings': this.actions.openSettings(); break;
      case 'daily': this.actions.openDaily(); break;
      case 'scout': this.actions.openScout(); break;
      case 'decorate': this.actions.toggleDecorate(); break;
      case 'exitDecor': this.actions.exitDecorate(); break;
      case 'rotateDecor': this.actions.rotateDecor(); break;
      case 'storeFurn': this.actions.storeSelectedFurniture(); break;
      case 'cityTool': this.actions.setCityTool(target.dataset.tool === 'orbit' ? 'orbit' : 'scatter'); break;
      case 'zoomIn': this.actions.zoomIn(); break;
      case 'zoomOut': this.actions.zoomOut(); break;
      case 'home': this.actions.headHome(); break;
      case 'bait': this.actions.openBaitPicker(); break;
      case 'openBin': this.actions.openStore('bin'); break;
      case 'dismissTutorial': this.actions.dismissTutorial(); break;
    }
  }

  private onLabelClick(e: Event): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-label-id]');
    if (!target) return;
    e.preventDefault();
    const id = target.dataset.labelId;
    const label = this.labels.find((l) => l.id === id);
    if (label) this.actions.onLabel(label);
  }

  private tutorialHint(): string | null {
    if (this.ctx.tutorialHidden) return null;
    const st = this.store.state;
    const now = this.store.now();
    // v1.39: while the First Play Guide runs (onboardingStep 0..9), the tutorial coach
    // (src/ui/tutorialCoach.ts) shows each step and blocks other taps, so the HUD hint bar stays hidden.
    if (clampGuideStep(st.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) < FIRST_PLAY_GUIDE_DONE) return null;
    if (!(this.ctx.view === 'city' && st.city) && st.pendingVetReturns.length > 0) {
      const v = st.pendingVetReturns[0];
      const left = Math.max(0, (v.healCompleteAtMs ?? now) - now);
      return `🚑 ${v.name} is at the avian vet — the van returns with a healthy bird in ${formatDuration(left)}. It travels even while the game is closed.`;
    }
    if (this.ctx.view === 'city' && st.city) {
      if (!st.firstTripDone) {
        return 'Drag on the plaza to scatter seed — short drag for a tight pile, long for a wide spread. Tap a bird to look closer. Scan 3 healthy birds for an Observation Walk bonus!';
      }
      return null;
    }
    const room = this.store.activeRoom;
    const pending = st.birds.find((b) => b.pendingTriage && (b.roomId === room.id || b.homeRoomId === room.id || (b.qRoomId ?? b.homeRoomId) === room.id));
    if (pending) return `🏥 ${pending.name} is waiting at the Care Bench. Tap the bench or ${pending.name} to start triage!`;
    const ready = st.birds.find((b) => needsFinalCheck(b, now) || (b.ailment === 'canker' && b.treatmentStage > 0 && b.healCompleteAtMs != null && b.healCompleteAtMs <= now));
    if (ready) return `✅ ${ready.name} is ready for a Care Bench check-in${ready.wrapStyleId ? ' (unwrap day!)' : ''}. Tap ${ready.name} or the Care Bench.`;
    if (!st.firstTripDone) {
      return 'Start here: open the Front Door (or Go Scouting), choose a bait, and meet the Park Plaza flock.';
    }
    const releasable = st.birds.find(
      (b) =>
        (b.roomId === 'room_1' || b.roomId === 'room_2') &&
        isHealthFull(b.health) &&
        b.ailment === 'none' &&
        b.treatmentStage === 0 &&
        b.lifeStage === 'adult' &&
        (b.origin === 'wild' || b.origin === 'hatched_wild') &&
        !b.hasPermanentDisability &&
        !b.isContagious &&
        !b.pendingTriage &&
        !b.wrapStyleId &&
        !b.hasRescueLegBand &&
        !isParentRaisingYoung(st, b.id),
    );
    if (releasable) return `🕊️ ${releasable.name} is healthy and wild — open ${releasable.name}’s card to release them to the sky for rewards!`;
    if (room.messes.length > 0) return 'Messy spot! Tap a mess to clean it with diluted white vinegar. Never use bleach near birds.';
    const hungry = room.bowls.find((b) => !b.isBath && b.fill < 0.35 && !b.flagged);
    if (hungry) return 'A seed bowl is getting low. Tap the bowl to top it up from the pantry.';
    const anyAilment = st.birds.find((b) => b.roomId === room.id && b.ailment !== 'none' && b.treatmentStage === 0 && !b.pendingTriage && !b.careRewarded);
    if (anyAilment) return `${anyAilment.name} shows signs of ${AILMENTS[anyAilment.ailment].name}. Tap ${anyAilment.name}, then start Care Bench intake.`;
    // v1.6: remind the player about unused free spins (Epic + Legendary) while any are left.
    const spinHint = freeSpinHint(st);
    if (spinHint) return spinHint;
    return null;
  }

  render(): void {
    const st = this.store.state;
    const room = this.store.activeRoom;
    const ctx = this.ctx;
    const now = this.store.now();
    this.chips = ctx.view === 'room' ? this.store.getRoomEvents(room.id, now) : [];
    const hint = this.tutorialHint();
    const inCity = ctx.view === 'city' && !!st.city;
    // v1.9: daily Coo of the Day star + pet/treat combo chain.
    const cooId = inCity ? null : this.store.getCooBirdId();
    const cooBird = cooId ? st.birds.find((b) => b.id === cooId) : null;
    const combo = this.store.comboInfo(now);
    const freeSpins = freeSpinCount(st);
    const freeSpinBadge = freeSpinBadgeLabel(st);
    const occupancy = this.store.getRoomMood(room.id);
    const decor = ctx.decor;
    const inAviary = st.activeRoomId === 'aviary_1';
    const decorItem = decor.binItemId ? getCatalogItem(decor.binItemId) : null;
    const decorFurn = decor.selectedUid ? room.furniture.find((f) => f.uid === decor.selectedUid) : null;
    const selectedFood = inCity ? st.city!.selectedFood : st.loadoutFood;
    const carrierNames = inCity ? st.city!.carrier.map((id) => st.birds.find((b) => b.id === id)?.name).filter(Boolean).join(', ') : '';
    // v1.10: the daily check-in gift box wiggles while today's reward is still waiting.
    // v1.40: the 🎁 button claims claimDailyCheckIn(), so it reads lastCheckInDate (not lastDailyCareDay).
    const giftReady = !inCity && st.lastCheckInDate !== dayKey(now);
    // v1.13: daily goals + feather bag (the Daily dock button flags a ready reward).
    const goals = this.store.getDailyGoals();
    const goalsReady = goals.allDone && !goals.claimed;
    const bagReady = (st.featherBagReadyAtMs ?? 0) <= now;
    const dailyReady = goalsReady || bagReady;
    // v1.11: earned awards for the Decorate trophy shelf.
    const earnedAwards = ACHIEVEMENT_DEFS.filter((d) => st.achievements[d.id]?.claimed);
    const hungAwardKey = (['room_1', 'room_2', 'aviary_1'] as const)
      .flatMap((rid) => (st.rooms[rid]?.wallTrophies ?? []).map((t) => t.achievementId))
      .join(',');
    const sig = JSON.stringify([
      ctx.view, ctx.roomTool, ctx.cityTool, decor, hint, this.chips.map((c) => [c.id, c.label, c.sublabel]),
      st.level, st.xp, st.rescuePoints, st.goldenTokens, st.activeRoomId, room.name, occupancy.count, occupancy.cap, st.room2Unlocked,
      inCity, selectedFood, st.pantry[selectedFood], inCity ? st.city!.selectedFood : '', inCity ? st.city!.carrier.length : 0, carrierNames,
      decorItem?.name ?? '', decorFurn?.itemId ?? '', st.onboardingStep ?? 10, ctx.tutorialHidden ? 1 : 0, st.pendingVetReturns.length, inCity ? st.city!.zoneId : '',
      st.epicSpins ?? 0, st.legendarySpins ?? 0, st.aviaryUnlocked ?? false,
      st.settings.weatherEnabled ? 1 : 0, st.settings.weatherPreset,
      cooId ?? '', cooBird?.name ?? '', combo ? combo.count : 0, combo ? combo.label : '',
      giftReady ? 1 : 0, st.goldenFeatherTakenDay === dayKey(now) ? 1 : 0,
      goals.doneCount, goals.claimed ? 1 : 0, goalsReady ? 1 : 0, bagReady ? 1 : 0,
      earnedAwards.length, hungAwardKey,
    ]);
    if (sig === this.sig) return;
    this.sig = sig;

    // v1.9: remember the last shown totals so changes can roll up and bounce.
    const prevRp = this.shownRp;
    const prevTok = this.shownTokens;
    const bumpRp = prevRp >= 0 && st.rescuePoints > prevRp;
    const bumpTok = prevTok >= 0 && st.goldenTokens > prevTok;
    const rpFrom = prevRp >= 0 ? prevRp : st.rescuePoints;
    const tokFrom = prevTok >= 0 ? prevTok : st.goldenTokens;

    const xpNeed = xpForNextLevel(st.level);
    const eggNests = inCity ? [] : room.nests.filter((n) => n.eggState === 'incubating' || n.eggState === 'squab' || n.eggState === 'fledgling');
    const eggLabel = eggNests.some((n) => n.eggState === 'squab') ? '🐣 Squab growing' : eggNests.some((n) => n.eggState === 'fledgling') ? '🐦 Fledgling growing' : '🥚 Egg on nest';
    const eggBadgeHtml = eggNests.length > 0 ? `<button type="button" class="hud-egg-badge" data-act="eggJump">${eggLabel} — tap to look</button>` : '';
    const weatherOn = st.settings.weatherEnabled;
    const weatherLook = WEATHER_LOOKS[st.settings.weatherPreset] ?? WEATHER_LOOKS.morning;
    const weatherChipHtml = !inCity && st.activeRoomId === 'aviary_1'
      ? `<button type="button" class="hud-weather-chip ${weatherOn ? 'on' : ''}" data-act="weather" aria-label="Aviary weather">${weatherOn ? `${weatherLook.emoji} ${esc(weatherLook.label)}` : '🌤️ Weather'}<span class="chev">▾</span></button>`
      : '';
    const topHtml = `
      <div class="hud-top">
        <div class="hud-top-left">
          <button type="button" class="hud-room-chip" data-act="roomPicker" aria-label="Switch room">
            <span class="room-dot"></span>
            <span class="room-chip-text">${esc(inCity ? cityZoneDef(st.city!.zoneId).name : room.name)}<small>${inCity ? `${cityZoneDef(st.city!.zoneId).emoji} scouting` : `${occupancy.count}/${occupancy.cap} birds`}</small></span>
            ${inCity ? '' : '<span class="chev">▾</span>'}
          </button>
          ${weatherChipHtml}
          <div class="hud-level" aria-label="Level ${st.level}">
            <span class="lvl-badge">Lv ${st.level}</span>
            <div class="xpbar"><div class="xpbar-fill" style="width:${Math.min(100, Math.round((st.xp / Math.max(1, xpNeed)) * 100))}%"></div></div>
            <span class="pill pill-streak" title="Rescues to next Enrichment Draw">🎟️ <strong>${st.rescueStreak}</strong><small>/3</small></span>
          </div>
        </div>
        <div class="hud-top-right">
          <span class="pill pill-rp ${bumpRp ? 'bump' : ''}" title="Rescue Points">⭐ <strong data-count="rp">${rpFrom}</strong><small> RP</small></span>
          <span class="pill pill-token ${bumpTok ? 'bump' : ''}" title="Golden Tokens">🪙 <strong data-count="tok">${tokFrom}</strong></span>
          <button type="button" class="icon-btn ${giftReady ? 'gift-ready' : ''}" data-act="checkIn" aria-label="Daily care check-in" title="Daily care check-in — Day ${Math.max(1, st.dailyStreakCount)}">🎁</button>
          <button type="button" class="icon-btn" data-act="settings" aria-label="Settings">⚙️</button>
        </div>
      </div>`;

    const cooHtml = cooBird
      ? `<button type="button" class="coo-chip" data-act="coo" title="Coo of the Day: pet this bird today for double Happiness and bonus RP"><span class="coo-chip-star">⭐</span><span class="coo-chip-text">Coo of the Day: <strong>${esc(cooBird.name)}</strong></span></button>`
      : '';
    const comboHtml = combo
      ? `<div class="combo-chip" role="status"><span class="combo-chip-ic">${esc(combo.icon)}</span><span class="combo-chip-text">Combo ×${combo.count} <strong>${esc(combo.label)}</strong></span></div>`
      : '';

    const eventsHtml = ctx.view === 'room' && this.chips.length > 0
      ? `<div class="hud-events" role="list">${this.chips.map((c, i) => `<button type="button" class="event-chip event-${c.kind}" data-event-idx="${i}" role="listitem"><span class="event-ic">${EVENT_ICON[c.kind] ?? '🔔'}</span><span class="event-text"><strong>${esc(c.label)}</strong>${c.sublabel ? `<small>${esc(c.sublabel)}</small>` : ''}</span><span class="event-go">${esc(c.actionLabel)} ›</span></button>`).join('')}</div>`
      : '';

    const hintHtml = hint
      ? `<div class="hud-hint" role="status"><span class="hint-text">${esc(hint)}</span><button type="button" class="hint-close" data-act="dismissTutorial" aria-label="Hide tips">✕</button></div>`
      : '';

    let bottomHtml = '';
    if (inCity) {
      const city = st.city!;
      const food = FOODS[city.selectedFood];
      const cap = this.store.getCarrierCapacity();
      bottomHtml = `
        <div class="hud-city-bottom">
          <div class="city-tool-row">
            <div class="seg-toggle" role="group" aria-label="City control mode">
              <button type="button" class="seg-btn ${ctx.cityTool === 'scatter' ? 'on' : ''}" data-act="cityTool" data-tool="scatter">🌾 Scatter</button>
              <button type="button" class="seg-btn ${ctx.cityTool === 'orbit' ? 'on' : ''}" data-act="cityTool" data-tool="orbit">🔄 Orbit</button>
            </div>
            <button type="button" class="btn btn-home" data-act="home">🏠 Head Home${city.carrier.length ? ` (${city.carrier.length})` : ''}</button>
          </div>
          <button type="button" class="btn btn-bait" data-act="bait"><span>${esc(food?.emoji ?? '🌾')} Bait: ${esc(food?.shortName ?? 'Bait')}</span> <strong>×${st.pantry[city.selectedFood] ?? 0}</strong></button>
          <div class="city-hint">${ctx.cityTool === 'scatter' ? 'Drag to scatter. Pinch or scroll, or use ＋ / －, to zoom. Tap 🔄 Orbit to spin the plaza. Tap a bird to inspect.' : 'Drag to orbit, pinch or scroll to zoom. Tap a bird to inspect.'}</div>
          ${city.carrier.length ? `<div class="carrier-strip"><span class="carrier-peek" data-carrier-peek aria-hidden="true"><span class="peek-body"><i class="peek-eye"></i><i class="peek-eye"></i><b class="peek-beak"></b></span><span class="peek-wing"></span></span>🧺 Carrier ${city.carrier.length}/${cap}: <strong>${esc(carrierNames)}</strong>${city.carrier.length >= cap ? ' · full — tap a bird to swap' : ''}</div>` : ''}
        </div>`;
    } else if (ctx.roomTool === 'decorate') {
      const selectedTrophy = decor.trophyId ? ACHIEVEMENT_DEFS.find((d) => d.id === decor.trophyId) ?? null : null;
      const hungIds = new Set(hungAwardKey ? hungAwardKey.split(',') : []);
      const trophyStrip = !inAviary && earnedAwards.length && !decorItem
        ? `<div class="trophy-strip" role="group" aria-label="Earned awards">
            ${earnedAwards.map((d) => {
              const hung = hungIds.has(d.id);
              const sel = decor.trophyId === d.id;
              return `<button type="button" class="trophy-chip ${d.kind === 'trophy' ? 'kind-trophy' : 'kind-badge'} ${sel ? 'selected' : ''}" data-act="pickTrophy" data-trophy-id="${esc(d.id)}"${hung && !sel ? ' disabled' : ''} title="${esc(d.name)} — ${esc(d.desc)}">${d.emoji} ${esc(d.name)}${hung ? ' 📌' : ''}</button>`;
            }).join('')}
          </div>`
        : '';
      let info = '';
      if (decorItem) {
        info = `<span class="decor-title">Placing <strong>${esc(decorItem.emoji)} ${esc(decorItem.name)}</strong> · rotation ${decor.rotation}°</span><span class="decor-sub">Tap a green floor tile to place it.${inAviary ? '' : ' Tap the wall grid to add or remove a screened window.'}</span>`;
      } else if (decorFurn) {
        info = `<span class="decor-title">Moving <strong>${esc(getCatalogItem(decorFurn.itemId)?.emoji ?? '📦')} ${esc(getCatalogItem(decorFurn.itemId)?.name ?? 'Furniture')}</strong> · rotation ${decorFurn.rotation}°</span><span class="decor-sub">Drag it to a green floor tile, or tap a green floor tile. Tap another piece to switch.</span>`;
      } else if (selectedTrophy) {
        info = `<span class="decor-title">Hanging <strong>${esc(selectedTrophy.emoji)} ${esc(selectedTrophy.name)}</strong> · ${selectedTrophy.kind === 'trophy' ? 'Trophy' : 'Badge'} plaque</span><span class="decor-sub">Tap an empty wall tile to hang it. Tap the award again to cancel.</span>`;
      } else {
        const awardHint = inAviary
          ? 'Trophies hang on Rescue Room walls, not in the aviary.'
          : earnedAwards.length
            ? 'Tap an award to hang it on a wall tile. Tap a hung award on the wall to take it down.'
            : 'Earn achievements to get badges and trophies for your walls.';
        info = `<span class="decor-title">${inAviary ? 'Aviary decorating' : 'Decorate mode'}</span><span class="decor-sub">Drag any piece to move it, or tap it then tap a green floor tile. Open the Toy Bin to place toys.${inAviary ? '' : ' Tap wall tiles to toggle screened windows.'} ${awardHint}</span>`;
      }
      bottomHtml = `
        <div class="hud-decor-bottom">
          ${trophyStrip}
          <div class="decor-info">${info}</div>
          <div class="decor-actions">
            ${decorFurn
              ? `<button type="button" class="btn btn-secondary" data-act="rotateDecor">↻ Rotate</button><button type="button" class="btn btn-secondary" data-act="storeFurn">📦 Store</button>`
              : decorItem
                ? `<button type="button" class="btn btn-secondary" data-act="rotateDecor">↻ Rotate</button>`
                : `<button type="button" class="btn btn-secondary" data-act="openBin">🧸 Toy Bin</button><button type="button" class="btn btn-secondary" data-act="openTrophies">🏆 Awards</button>`}
            <button type="button" class="btn btn-primary" data-act="exitDecor">Done</button>
          </div>
        </div>`;
    } else {
      bottomHtml = `
        <div class="hud-dock">
          <button type="button" class="dock-btn" data-act="roster"><span class="dock-ic">🐦</span><span>Birds</span></button>
          <button type="button" class="dock-btn ${freeSpinBadge ? 'has-free-spin' : ''}" data-act="store"${freeSpinBadge ? ` aria-label="Store — ${freeSpins} free spin${freeSpins === 1 ? '' : 's'} ready"` : ''}><span class="dock-ic">🛍️</span><span>Store</span>${freeSpinBadge ? `<span class="dock-free-badge" aria-hidden="true">🎰 ${esc(freeSpinBadge)}</span>` : ''}</button>
          <button type="button" class="dock-btn" data-act="guide"><span class="dock-ic">📖</span><span>Guide</span></button>
          <button type="button" class="dock-btn ${dailyReady ? 'has-daily-ready' : ''}" data-act="daily"${dailyReady ? ' aria-label="Daily — reward ready"' : ''}><span class="dock-ic">🎯</span><span>Daily</span>${dailyReady ? '<span class="dock-daily-badge" aria-hidden="true">!</span>' : ''}</button>
          <button type="button" class="dock-btn" data-act="decorate"><span class="dock-ic">🎨</span><span>Decorate</span></button>
          <button type="button" class="dock-btn dock-primary" data-act="scout"><span class="dock-ic">🚪</span><span>Go Scouting</span></button>
        </div>`;
    }

    const zoomHtml = !inCity && ctx.roomTool === 'decorate'
      ? ''
      : `<div class="zoom-fabs" role="group" aria-label="Camera zoom"><button type="button" class="zoom-fab" data-act="zoomIn" aria-label="Zoom in" title="Zoom in">＋</button><button type="button" class="zoom-fab" data-act="zoomOut" aria-label="Zoom out" title="Zoom out">－</button></div>`;
    this.hudEl.innerHTML = `${topHtml}<div class="hud-substack">${eggBadgeHtml}${cooHtml}${eventsHtml}${comboHtml}${hintHtml}</div>${zoomHtml}${bottomHtml}`;
    this.syncBottomBarLift();
    this.animateCounts(rpFrom, st.rescuePoints, tokFrom, st.goldenTokens);
  }

  /** v1.9: roll RP and Golden Token numbers up in under half a second; reduced motion jumps straight there. */
  private animateCounts(fromRp: number, toRp: number, fromTok: number, toTok: number): void {
    if (this.countRaf) cancelAnimationFrame(this.countRaf);
    this.countRaf = 0;
    const rpEl = this.hudEl.querySelector<HTMLElement>('[data-count="rp"]');
    const tokEl = this.hudEl.querySelector<HTMLElement>('[data-count="tok"]');
    const setText = (rp: number, tok: number): void => {
      if (rpEl) rpEl.textContent = String(rp);
      if (tokEl) tokEl.textContent = String(tok);
    };
    this.shownRp = toRp;
    this.shownTokens = toTok;
    if ((fromRp === toRp && fromTok === toTok) || this.store.state.settings.reducedMotion) {
      setText(toRp, toTok);
      return;
    }
    const start = performance.now();
    const dur = 420;
    const step = (ts: number): void => {
      const t = Math.min(1, (ts - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      setText(Math.round(fromRp + (toRp - fromRp) * e), Math.round(fromTok + (toTok - fromTok) * e));
      if (t < 1) this.countRaf = requestAnimationFrame(step);
      else { this.countRaf = 0; setText(toRp, toTok); }
    };
    this.countRaf = requestAnimationFrame(step);
  }

  /** v1.56: publish how far the bottom bar (dock, city bar or decor bar) reaches up from the viewport bottom.
   *  CSS uses --bottom-bar-lift so bottom toasts and the sound chip sit above the bar, never over its buttons.
   *  The city bar is about 160 px tall (more with a carrier strip), so a fixed offset covered its Scatter / Orbit / Head Home row. */
  private syncBottomBarLift(): void {
    const bar = this.hudEl.querySelector<HTMLElement>('.hud-dock, .hud-city-bottom, .hud-decor-bottom');
    if (!bar) return;
    const r = bar.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return; // bar hidden right now (bench, city close-up): keep the last value
    document.documentElement.style.setProperty('--bottom-bar-lift', `${Math.max(0, Math.round(window.innerHeight - r.top))}px`);
  }

  setLabels(labels: HudLabel[]): void {
    this.labels = labels;
    if (labels.length === 0) {
      if (this.labelSig !== '') {
        this.labelEl.innerHTML = '';
        this.labelEls.clear();
        this.labelSig = '';
      }
      return;
    }
    // Patch text in place when the same set of labels stays on screen, so countdown labels
    // never replace the button under the player's finger mid-tap.
    const structure = labels
      .map((l) => `${l.id}|${l.tone ?? 'info'}|${l.kind ?? 'info'}|${Object.entries(l.dataset ?? {}).map(([k, v]) => `${k}=${v}`).join(',')}`)
      .join(';');
    if (structure === this.labelSig && this.labelEls.size > 0) {
      for (const l of labels) {
        const el = this.labelEls.get(l.id)?.[0];
        if (!el) continue;
        const strong = el.querySelector('strong');
        if (strong && strong.textContent !== l.text) { strong.textContent = l.text; this.labelSizes.delete(el); }
        const small = el.querySelector('small');
        if (l.sub) {
          if (!small) { const s = document.createElement('small'); s.textContent = l.sub; el.appendChild(s); this.labelSizes.delete(el); }
          else if (small.textContent !== l.sub) { small.textContent = l.sub; this.labelSizes.delete(el); }
        } else if (small) { small.remove(); this.labelSizes.delete(el); }
      }
      return;
    }
    this.labelSig = structure;
    const html = labels
      .map((l) => {
        // v1.39: dataset keys become kebab-case attributes (data-bird-id, data-label-kind) so CSS and
        // querySelector can find a label by bird or kind.
        const attrs = Object.entries(l.dataset ?? {}).map(([k, v]) => ` data-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${esc(v)}"`).join('');
        return `<button type="button" class="world-label tone-${l.tone ?? 'info'} kind-${l.kind ?? 'info'}" data-label-id="${esc(l.id)}"${attrs}><strong>${esc(l.text)}</strong>${l.sub ? `<small>${esc(l.sub)}</small>` : ''}</button>`;
      })
      .join('');
    const sub = this.hudEl.querySelector<HTMLElement>('.hud-substack');
    const subBottom = sub ? sub.getBoundingClientRect().bottom : 82;
    this.topClamp = Math.max(84, Math.round(subBottom) + 30);
    this.labelEl.innerHTML = html;
    this.labelEls.clear();
    this.labelSizes.clear();
    this.labelEl.querySelectorAll<HTMLElement>('[data-label-id]').forEach((el) => {
      const id = el.dataset.labelId ?? '';
      const arr = this.labelEls.get(id) ?? [];
      arr.push(el);
      this.labelEls.set(id, arr);
    });
  }

  positionLabels(project: (w: { x: number; y: number; z: number }) => { x: number; y: number; visible: boolean }): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // v1.54 (phone play test): the zoom buttons sit on the right edge (44% down). Measure their column
    // once per HUD render and viewport size, so labels can slide left of it instead of sitting under "+".
    if (!this.zoomFabEl || !this.zoomFabEl.isConnected) {
      this.zoomFabEl = this.hudEl.querySelector<HTMLElement>('.zoom-fabs');
      this.zoomRect = null;
      this.zoomRetryAt = 0;
    }
    if (this.zoomFabEl && (!this.zoomRect || this.zoomRect.vw !== vw || this.zoomRect.vh !== vh)) {
      const now = performance.now();
      if (now >= this.zoomRetryAt) {
        const zr = this.zoomFabEl.getBoundingClientRect();
        if (zr.width > 0 && zr.height > 0) this.zoomRect = { left: zr.left, top: zr.top, bottom: zr.bottom, vw, vh };
        else this.zoomRetryAt = now + 400;
      }
    }
    const zr = this.zoomRect && this.zoomRect.vw === vw && this.zoomRect.vh === vh ? this.zoomRect : null;
    // v1.57: lay all labels out first (sizes are cached, so no DOM reads), lift the golden feather chip clear of the
    // other labels, then write the styles. The two passes keep the feather visible and tappable on any random tile.
    const placed: Array<{ id: string; el: HTMLElement; x: number; y: number; w: number; h: number; shown: boolean }> = [];
    for (const l of this.labels) {
      const els = this.labelEls.get(l.id);
      if (!els) continue;
      const p = project(l.world);
      for (const el of els) {
        if (!p.visible || p.y < -30 || p.y > vh + 30) {
          placed.push({ id: l.id, el, x: 0, y: 0, w: 0, h: 0, shown: false });
          continue;
        }
        // v1.8: sizes are measured once per label rebuild, so the per-frame update never forces layout.
        let size = this.labelSizes.get(el);
        if (!size) {
          size = { w: el.offsetWidth || 120, h: el.offsetHeight || 44 };
          this.labelSizes.set(el, size);
        }
        // Pin labels for off-screen points (like the Care Bench or Front Door) to the portrait screen edges.
        const { x, y } = placeLabel(p, size, vw, vh, this.topClamp, zr);
        placed.push({ id: l.id, el, x, y, w: size.w, h: size.h, shown: true });
      }
    }
    for (const f of placed) {
      if (f.id !== 'golden_feather' || !f.shown) continue;
      const others: LabelBox[] = placed
        .filter((o) => o !== f && o.shown)
        .map((o) => ({ left: o.x - o.w / 2, top: o.y - o.h, right: o.x + o.w / 2, bottom: o.y }));
      f.y = clearLabelOverlap({ left: f.x - f.w / 2, top: f.y - f.h, right: f.x + f.w / 2, bottom: f.y }, others, this.topClamp, vh);
      // Lifting the chip can bring it level with the zoom column; slide it left of "+" again if so.
      if (zr && f.x + f.w / 2 > zr.left - 6 && f.y > zr.top - 6 && f.y - f.h < zr.bottom + 6) {
        const halfW = Math.min(f.w / 2, vw / 2 - 8);
        f.x = Math.max(halfW + 6, zr.left - 6 - halfW);
      }
    }
    for (const it of placed) {
      if (!it.shown) {
        if (it.el.style.opacity !== '0') {
          it.el.style.opacity = '0';
          it.el.style.pointerEvents = 'none';
        }
        continue;
      }
      const tf = `translate(-50%, -100%) translate(${Math.round(it.x)}px, ${Math.round(it.y)}px)`;
      if (it.el.style.transform !== tf) it.el.style.transform = tf;
      if (it.el.style.opacity !== '1') {
        it.el.style.opacity = '1';
        it.el.style.pointerEvents = 'auto';
      }
    }
  }
}
