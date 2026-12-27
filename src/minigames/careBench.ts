import { AILMENTS, DIAGNOSIS_CARDS } from '../data/ailments';
import { BALANCE, healDurationMs } from '../data/balance';
import { FIRST_PLAY_GUIDE_DONE, clampGuideStep, recoveryDurationMs } from '../data/firstPlayGuide';
import { MEDS, MED_DISCLAIMER, MED_IDS, isMedId, mainMedPickAfter, medForAilment, requiredMedFor, isWaterCourseAilment, waterCourseStages, wildMiteNote, type MedId } from '../data/meds';
import { DROPPINGS, dropMatchHint, suspectedAilmentsForDropping } from '../data/droppings';
import { droppingCardHtml, trayPickButtonHtml } from '../ui/droppingInspector';
import { esc } from '../ui/helpers';
import { medShelfHtml } from '../ui/medCabinet';
import { formatDuration } from '../state/clock';
import type { AilmentId, DroppingTypeId, Pigeon, RoomZoneId } from '../state/types';
import type { Store } from '../state/store';
import type { AudioManager } from '../engine/audio';
import { BENCH_ANCHOR, type RoomScene } from '../engine/roomScene';
import { AimAndSnipGame } from './aimAndSnip';
import { AlignAndTraceGame } from './alignAndTrace';
import { PrecisionPulseGame } from './precisionPulse';
import { bindTapButton } from './calm';
import { RotateInspectGame } from './rotateAndInspect';
import { EyeFollowGame } from './eyeFollow';
import { SoundTrailGame } from './soundTrail';
import { CropMassageGame } from './cropMassage';
import { RoadRescueGame } from './roadRescue';
import { ShockSettleGame } from './shockSettle';
import { GentleDabsGame } from './gentleDabs';
import type { MistakeKind } from './calm';

export interface CareBenchDeps {
  store: Store;
  scene: RoomScene;
  audio: AudioManager;
  reducedMotion?: boolean;
  onClose: (reason: string) => void;
}

interface GameHandle {
  destroy(): void;
}

/**
 * Shared 5-stage Care Bench controller:
 * 1 Tare & weigh -> 2 Rotate & inspect / diagnose -> 3 Ailment mini-game -> 4 Recovery support & placement
 * -> 5 Check-in, unwrap & outcome (final check-in path when the recovery timer is complete).
 */
export class CareBenchFlow {
  private root: HTMLElement;
  private deps: CareBenchDeps;
  private birdId: string;
  private game: GameHandle | null = null;
  private timers = new Set<number>();
  private destroyed = false;
  /** Last rendered step, so a same-step re-render keeps the sheet's scroll position. */
  private currentStep = 0;

  // Stage 1
  private weighState: 'tare' | 'place' | 'weighing' | 'weighed' = 'tare';
  // Stage 4
  private wrapStyle: string | null = null;
  private sip = true;
  private medPick: MedId | null = null;
  private ointmentDone = false;
  private dest: 'quarantine' | 'floor' = 'floor';
  private floorConfirmed = false;
  // Stage 5
  private checkinFeedback = '';
  // v1.12: Step 2.5 Tray Magnifier (optional bonus match)
  private trayOpen = false;
  private trayWrong: DroppingTypeId[] = [];
  private trayMatched = false;
  private traySkipped = false;
  private trayMessage = '';
  private trayOptions: DroppingTypeId[] = [];
  private trayOptionsBirdId: string | null = null;

  constructor(root: HTMLElement, deps: CareBenchDeps, birdId: string) {
    this.root = root;
    this.deps = deps;
    this.birdId = birdId;
    const bird = this.bird;
    if (!bird) {
      deps.onClose('missing');
      return;
    }
    this.deps.scene.setBenchBird(bird);
    this.wrapStyle = deps.store.state.ownedWrapStyles[0] ?? 'teal_stars';
    this.dest = AILMENTS[bird.ailment]?.contagious ? 'quarantine' : 'floor';
    if (bird.treatmentStage > 0 || (!bird.pendingTriage && bird.ailment !== 'none' && bird.careRewarded)) {
      // Recovery / check-in flow
      this.startCheckIn();
    } else if (bird.ailment === 'none') {
      this.renderMessage('Healthy visitor', `${bird.name} has bright eyes and even feathers. No treatment needed!`, () => this.close('healthy'));
    } else {
      this.renderWeigh();
    }
  }

  /** v1.41: the bird this bench session is about (the First Play Guide reads its case). */
  get patientId(): string {
    return this.birdId;
  }

  private get bird(): Pigeon | undefined {
    return this.deps.store.state.birds.find((b) => b.id === this.birdId);
  }

  private get store(): Store {
    return this.deps.store;
  }

  private sound(name: string): void {
    this.deps.audio.play(name);
  }

  private after(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) fn();
    }, ms);
    this.timers.add(id);
  }

  private clearTimers(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
  }

  private destroyGame(): void {
    if (this.game) {
      this.game.destroy();
      this.game = null;
    }
  }

  private frame(step: number, title: string, body: string, extraClass = ''): void {
    // v1.6 fix: tapping a step-4 option rebuilds the sheet. Keep the scroll position on the same step
    // so the sheet no longer jumps to the top and hides the feedback message above the Start button.
    const sameStep = this.currentStep === step;
    const prevScroll = sameStep ? (this.root.querySelector<HTMLElement>('.bench-sheet')?.scrollTop ?? 0) : 0;
    this.currentStep = step;
    const bars = [1, 2, 3, 4, 5]
      .map((n) => `<span class="bench-step-dot ${n < step ? 'done' : n === step ? 'active' : ''}"></span>`)
      .join('');
    this.root.innerHTML = `
      <div class="bench-sheet ${extraClass}${sameStep ? ' bench-no-anim' : ''}">
        <div class="bench-top">
          <div>
            <div class="bench-kicker">Care Bench · Step ${step} of 5</div>
            <h2 class="bench-title">${title}</h2>
          </div>
          <button type="button" class="icon-btn" data-bench-close aria-label="Close Care Bench">✕</button>
        </div>
        <div class="bench-step-dots" aria-hidden="true">${bars}</div>
        <div class="bench-body">${body}</div>
      </div>`;
    const sheet = this.root.querySelector<HTMLElement>('.bench-sheet');
    if (sheet && prevScroll > 0) sheet.scrollTop = prevScroll;
    this.root.querySelector('[data-bench-close]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.close('closed');
    });
  }

  private bind(selector: string, fn: (el: HTMLElement, e: Event) => void): void {
    this.root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        fn(el, e);
      });
    });
  }

  private renderMessage(title: string, message: string, onDone: () => void, emoji = '🩺'): void {
    this.frame(5, title, `
      <div class="bench-outcome">
        <div class="outcome-emoji">${emoji}</div>
        <p class="outcome-message">${message}</p>
        <button type="button" class="btn btn-primary btn-big" data-bench-done>Back to the room</button>
      </div>`);
    this.bind('[data-bench-done]', () => onDone());
  }

  // ---- Stage 1: Tare & weigh ------------------------------------------------------------

  private renderWeigh(): void {
    const bird = this.bird;
    if (!bird) return this.close('missing');
    let body = '';
    if (this.weighState === 'tare') {
      body = `
        <p class="bench-copy"><strong>1. TARE</strong> the empty bowl so the scale reads <strong>0 g</strong>. Then place ${bird.name} in the bowl.</p>
        <div class="bench-scale-box">
          <div class="bench-scale-face"><span class="bench-scale-digits">${this.weighState === 'tare' ? '- - -' : '0'}</span><span class="bench-scale-unit">grams</span></div>
          <div class="bench-scale-hint">Always tare first — just like real bird care.</div>
        </div>
        <button type="button" class="btn btn-primary btn-big" data-weigh-action>TARE → 0 g</button>`;
    } else if (this.weighState === 'place') {
      body = `
        <p class="bench-copy">The scale reads <strong>0 g</strong> and the bowl is ready. Place ${bird.name} in the bowl with a soft towel under your hands.</p>
        <div class="bench-scale-box">
          <div class="bench-scale-face lit"><span class="bench-scale-digits">0 g</span><span class="bench-scale-unit">tared</span></div>
          <div class="bench-scale-hint">Watch the 3D scale at the bench!</div>
        </div>
        <button type="button" class="btn btn-primary btn-big" data-weigh-action>Place ${bird.name} in the bowl</button>`;
    } else if (this.weighState === 'weighing') {
      body = `
        <p class="bench-copy">Weighing… settling gently. The green fill target on every dropper is set by this number.</p>
        <div class="bench-scale-box">
          <div class="bench-scale-face lit"><span class="bench-scale-digits pulsing">… g</span><span class="bench-scale-unit">measuring</span></div>
          <div class="bench-scale-hint">A healthy adult pigeon weighs 280–420 g in this game.</div>
        </div>
        <button type="button" class="btn btn-primary btn-big" disabled>Weighing…</button>`;
    } else {
      body = `
        <p class="bench-copy">${bird.name} weighs <strong>${bird.weightGrams} g</strong>. Scale reading recorded!</p>
        <div class="bench-scale-box">
          <div class="bench-scale-face lit"><span class="bench-scale-digits">${bird.weightGrams} g</span><span class="bench-scale-unit">recorded</span></div>
          <div class="bench-scale-hint">Next: orbit and inspect eyes, beak, wings, legs and toes.</div>
        </div>
        <button type="button" class="btn btn-primary btn-big" data-weigh-action>Continue to inspect</button>`;
    }
    this.frame(1, 'Tare & weigh', body);
    this.bind('[data-weigh-action]', () => {
      if (this.weighState === 'tare') {
        this.store.advanceOnboarding('tare');
        this.weighState = 'place';
        this.deps.scene.setScaleDisplay(0, 'TARE');
        this.sound('tickGood');
        this.renderWeigh();
      } else if (this.weighState === 'place') {
        this.weighState = 'weighing';
        this.sound('click');
        this.renderWeigh();
        this.after(1500, () => {
          const b = this.bird;
          if (!b) return;
          this.weighState = 'weighed';
          this.deps.scene.setScaleDisplay(b.weightGrams, 'WEIGHED');
          this.sound('tickGood');
          this.renderWeigh();
          this.after(750, () => this.startInspect());
        });
      } else if (this.weighState === 'weighed') {
        this.startInspect();
      }
    });
  }

  // ---- Stage 2: Rotate & inspect --------------------------------------------------------

  private startInspect(): void {
    this.destroyGame();
    this.deps.scene.setScaleDisplay(this.bird?.weightGrams ?? null, 'WEIGHED');
    this.renderInspect('');
  }

  // ---- v1.12 Step 2.5: Tray Magnifier (optional bonus match) ---------------------------------

  private traySampleType(bird: Pigeon): DroppingTypeId {
    return this.store.traySampleTypeForBird(bird.id);
  }

  private trayOptionsFor(bird: Pigeon): DroppingTypeId[] {
    if (this.trayOptionsBirdId !== bird.id) {
      this.trayOptionsBirdId = bird.id;
      this.trayOptions = this.store.getTrayCompareOptions(bird.id);
      this.trayOpen = false;
      this.trayWrong = [];
      this.trayMessage = '';
      this.traySkipped = false;
      this.trayMatched = false;
    }
    return this.trayOptions;
  }

  private traySectionHtml(bird: Pigeon): string {
    const trueType = this.traySampleType(bird);
    const matched = this.trayMatched || bird.droppingMatchedOnBench;
    const options = this.trayOptionsFor(bird);
    const suspected = suspectedAilmentsForDropping(trueType);
    let compare = '';
    if (matched) {
      compare = `<div class="tray-ok" role="status">✔ Matched! <strong>${esc(DROPPINGS[trueType].label)}</strong> is unlocked in the Field Guide. +${BALANCE.DROPPINGS.matchXp} XP Diagnostic Bonus earned.${suspected.length ? ' Suspected ailments are highlighted below.' : ''}</div>`;
    } else if (this.traySkipped) {
      compare = `<div class="tray-skip-note">Skipped — pick the diagnosis below when you are ready. Wrong tray picks never cost Health, Happiness or RP.</div>`;
    } else if (!this.trayOpen) {
      compare = `<button type="button" class="btn btn-secondary tray-open-btn" data-tray-open>🔍 Tray Magnifier · match the sample (+${BALANCE.DROPPINGS.matchXp} XP)</button>`;
    } else {
      compare = `<div class="tray-compare" role="group" aria-label="Choose the matching dropping card">
          <div class="tray-compare-title">Pick the card that matches the tray sample:</div>
          <div class="tray-compare-strip">${options.map((id) => trayPickButtonHtml(id, { disabled: this.trayWrong.includes(id), wrong: this.trayWrong.includes(id), showMeaning: false })).join('')}</div>
          ${this.trayMessage ? `<div class="bench-feedback warn" role="status">${esc(this.trayMessage)}</div>` : ''}
          <button type="button" class="btn btn-ghost tray-skip-btn" data-tray-skip>Skip</button>
        </div>`;
    }
    return `<section class="bench-tray" aria-label="Tray sample clue">
        <div class="bench-tray-head"><strong>🔍 Care Bench Tray Sample</strong><small>Shape + icon + label — never color alone.</small></div>
        ${droppingCardHtml(trueType, { compact: true })}
        ${compare}
      </section>`;
  }

  private renderInspect(feedback: string): void {
    const bird = this.bird;
    if (!bird) return this.close('missing');
    const trueType = this.traySampleType(bird);
    const matched = this.trayMatched || bird.droppingMatchedOnBench;
    this.trayOptionsFor(bird);
    const suspected = new Set<AilmentId>();
    if (matched) {
      for (const id of suspectedAilmentsForDropping(trueType)) suspected.add(id === 'respiratory_fluffed' ? 'respiratory_infection' : id);
    }
    const cards = DIAGNOSIS_CARDS.map((id) => {
      const a = AILMENTS[id];
      const suspect = suspected.has(id);
      return `<button type="button" class="diagnosis-card${suspect ? ' diag-suspect' : ''}" data-diag="${id}">
        <span class="diag-emoji">${a.emoji}</span>
        <span class="diag-name">${esc(a.name)}${suspect ? ' <span class="diag-suspect-tag">🔍 Tray hint</span>' : ''}</span>
        <span class="diag-tell">${esc(suspect ? `Tray clue: ${DROPPINGS[trueType].label} — ${a.tells[0]}` : a.tells[0])}</span>
      </button>`;
    }).join('');
    const miteNote = wildMiteNote(bird);
    const eventNote = bird.ailment === 'event_painted'
      ? `<div class="diag-mite-note" role="note">🎨 Bright ${bird.paintColor === 'blue' ? 'blue' : 'pink'} paint blotches cover patches of the feathers. Tame and puzzled near people, feet a little scuffed. Not contagious — no quarantine needed. A gentle warm wash, never a hard scrub.</div>`
      : bird.ailment === 'event_release_domestic'
      ? `<div class="diag-mite-note" role="note">🤲 Calm, tame response to hands. ${bird.isBandPresent ? 'Plain leg band present.' : 'No leg band — not every lost domestic wears one.'} Slightly scuffed, thirsty and unsure about food.</div>`
      : bird.ailment === 'internal_worms'
        ? `<div class="diag-mite-note" role="note">🌀 Light weight (${bird.weightGrams} g) but constantly pecking bowls. Contagious — quarantine is required, and scrub the tray.</div>`
        : bird.ailment === 'blow_dart'
          ? `<div class="diag-mite-note" role="note">📌 A thin shaft with a bright flight sticks out of the feathers. Not contagious — no quarantine needed. Handle gently.</div>`
          : bird.ailment === 'partial_blind'
            ? `<div class="diag-mite-note" role="note">👁️ One eye looks cloudy and pale gray. The bird turns its head only one way to follow food. Not contagious — no quarantine needed.</div>`
            : bird.ailment === 'blind'
              ? `<div class="diag-mite-note" role="note">🌑 Both eyes look clouded. The bird stays still and tilts its head toward sounds. Not contagious — no quarantine needed.</div>`
              : bird.ailment === 'crop_blockage'
                ? `<div class="diag-mite-note" role="note">🍞 The chest pouch (crop) looks hard and swollen, and the bird is sleepy. Bread crumbs nearby? Never squeeze the crop.</div>`
                : bird.ailment === 'hit_by_car'
                  ? `<div class="diag-mite-note" role="note">🚗 Dusty, rumpled feathers and a dazed bird that will not stand. Road accident — urgent vet transport needed. Do not feed or water.</div>`
                  : bird.ailment === 'hawk_attack'
                    ? `<div class="diag-mite-note" role="note">🦅 Torn feathers, trembling and wide eyes after a hawk near miss. Shallow scratches only — a deep puncture would need the vet.</div>`
                    : bird.ailment === 'bullied_scalp'
                      ? `<div class="diag-mite-note" role="note">🪶 Bald, sore patch on the head and neck (pecked scalp). The bird hides from the flock. Not contagious — no quarantine needed.</div>`
                      : '';
    const body = `
      <p class="bench-copy">Drag the 3D bird to orbit around it. Check the <strong>eyes, beak, feathers, wings, legs and toes</strong>, then pick the diagnosis below.</p>
      ${miteNote ? `<div class="diag-mite-note" role="note">${miteNote}</div>` : ''}
      ${eventNote}
      ${this.traySectionHtml(bird)}
      <div class="inspect-tips">Look for the clearest tell. A wrong diagnosis costs −5 Health and −8 Happiness.</div>
      ${feedback ? `<div class="bench-feedback warn" role="status">${feedback}</div>` : ''}
      <div class="diagnosis-grid">${cards}</div>`;
    this.frame(2, 'Rotate & inspect', body, 'bench-inspect');
    this.bind('[data-tray-open]', () => {
      this.trayOpen = true;
      this.sound('click');
      this.renderInspect('');
    });
    this.bind('[data-tray-skip]', () => {
      this.traySkipped = true;
      this.trayOpen = false;
      this.trayMessage = '';
      this.sound('close');
      this.renderInspect('');
    });
    this.root.querySelectorAll<HTMLElement>('[data-tray-pick]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const b = this.bird;
        if (!b) return;
        const pick = el.dataset.trayPick as DroppingTypeId;
        const res = this.store.matchDroppingOnBench(b.id, pick);
        if (res.correct) {
          this.trayMatched = true;
          this.trayOpen = false;
          this.trayMessage = '';
          this.sound('success');
          this.renderInspect('');
          return;
        }
        // Wrong guess: 0 Health, 0 Happiness, 0 RP. Gentle hint points to the shape/icon.
        if (!this.trayWrong.includes(pick)) this.trayWrong.push(pick);
        this.trayMessage = res.hint ?? dropMatchHint(trueType);
        this.sound('penalty');
        this.renderInspect('');
      });
    });
    this.bind('[data-diag]', (el) => {
      const id = el.dataset.diag as Pigeon['ailment'];
      const b = this.bird;
      if (!b) return;
      // Legacy saves can still carry the respiratory_fluffed alias; its diagnosis card is respiratory_infection.
      const matches = id === b.ailment || (id === 'respiratory_infection' && b.ailment === 'respiratory_fluffed');
      if (matches) {
        this.store.awardDiagnosisXp(b.id);
        this.sound('success');
        this.deps.scene.burst('sparkle', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 10);
        this.game?.destroy();
        this.game = null;
        this.startTreat();
      } else {
        this.store.wrongDiagnosis(b.id);
        this.sound('penalty');
        this.deps.scene.wiggleBench();
        const tells = AILMENTS[b.ailment].tells;
        const n = b.wrongDiagnosisGuesses ?? 1;
        const tell = tells[(n - 1) % tells.length];
        this.renderInspect(`Not quite — ${b.name} gives a startled wiggle. Look closely: <strong>${tell}</strong>`);
      }
    });
  }

  // ---- Stage 3: Ailment mini-game -------------------------------------------------------

  private startTreat(): void {
    const bird = this.bird;
    if (!bird) return this.close('missing');
    this.destroyGame();
    // v1.20 Care Bench acting: a small, gentle flinch just before the treatment step starts.
    this.deps.scene.benchFlinch();
    const a = AILMENTS[bird.ailment];
    const body = `
      <div class="bench-minigame" data-bench-game></div>
      <div class="bench-feedback" data-bench-consequence></div>
      <p class="bench-footnote">Mistakes never cause death. Pinch slips, tight wraps or rushed doses cause small, gentle dips.</p>`;
    this.frame(3, a.name, body, 'bench-treat');
    const mount = this.root.querySelector<HTMLElement>('[data-bench-game]')!;
    const consequence = this.root.querySelector<HTMLElement>('[data-bench-consequence]')!;
    const tools = this.store.state.ownedTools;
    const common = {
      bolster: tools.includes('plush_bolster'),
      reducedMotion: this.deps.reducedMotion,
      onSound: (name: string) => this.sound(name),
      onMistake: (kind: MistakeKind) => {
        const b = this.bird;
        if (!b) return;
        const res = this.store.applyMiniGamePenalty(b.id, kind);
        const parts: string[] = [];
        if (res.healthDelta) parts.push(`${res.healthDelta} Health`);
        if (res.happinessDelta) parts.push(`${res.happinessDelta} Happiness`);
        consequence.textContent = parts.length ? `Gentle consequence: ${parts.join(', ')}. No lasting harm — take a breath and try again.` : 'Take a breath and try again.';
        consequence.className = 'bench-feedback warn';
      },
      onComplete: () => {
        this.sound('success');
        this.deps.scene.burst('sparkle', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 12);
        this.startSupport();
      },
    };
    if (bird.ailment === 'open_wound' && !this.ointmentDone) {
      this.renderOintmentSwipe(mount);
      return;
    }
    if (bird.ailment === 'stringfoot') {
      this.game = new AimAndSnipGame(mount, {
        variant: 'stringfoot',
        gapBonus: tools.includes('precision_scissors') ? 0.4 : 0,
        loupe: tools.includes('illuminated_loupe'),
        ...common,
      });
    } else if (bird.ailment === 'wing_injury' || bird.ailment === 'leg_injury' || bird.ailment === 'open_wound') {
      this.game = new AlignAndTraceGame(mount, { variant: bird.ailment === 'wing_injury' ? 'wing' : 'leg', ...common });
    } else if (bird.ailment === 'canker') {
      this.game = new PrecisionPulseGame(mount, { weightGrams: bird.weightGrams, ...common });
    } else if (bird.ailment === 'respiratory_infection' || bird.ailment === 'respiratory_fluffed') {
      // Wave 2: padded tote warmth dial + calm breathing pulses (same PrecisionPulse template).
      this.game = new PrecisionPulseGame(mount, { weightGrams: bird.weightGrams, variant: 'fluffed', ...common });
    } else if (bird.ailment === 'coccidiosis' || bird.ailment === 'sour_crop' || bird.ailment === 'feather_mites' || bird.ailment === 'internal_worms') {
      // Stylized Med Cabinet cases: same PrecisionPulse template, each with its own dose and finish text.
      this.game = new PrecisionPulseGame(mount, { weightGrams: bird.weightGrams, variant: bird.ailment === 'internal_worms' ? 'worms' : bird.ailment, ...common });
    } else if (bird.ailment === 'event_release_domestic') {
      // v1.12: gentle towel snuggle + calm handling before the hydration sip and quiet-corner settle.
      this.startEventReleaseSnuggle(mount);
      return;
    } else if (bird.ailment === 'pmv_wobble') {
      // Wave 2: rolled towel bumpers + slow hand-feeding rhythm (same PrecisionPulse template).
      this.game = new PrecisionPulseGame(mount, { weightGrams: bird.weightGrams, variant: 'wobble', ...common });
    } else if (bird.ailment === 'puncture_vet') {
      // Wave 2 teaching event: gentle gauze pressure -> urgent vet transport banner.
      this.startVetGauze(mount);
      return;
    } else if (bird.ailment === 'blow_dart') {
      // v1.27: drape towel -> steady -> one smooth straight pull -> Care Ointment clean.
      this.startDartPull(mount, common);
      return;
    } else if (bird.ailment === 'event_painted') {
      // v1.30: warm water soak -> slow soft circles over each dyed patch -> rinse and pat dry.
      this.startPaintWash(mount, common);
      return;
    } else if (bird.ailment === 'partial_blind') {
      // v1.38: towel cuddle -> treat-follow eye test -> pick the cloudy eye.
      this.game = new EyeFollowGame(mount, common);
    } else if (bird.ailment === 'blind') {
      // v1.38: towel under feet -> 4 soft chimes in a line -> shallow bowl by feel.
      this.game = new SoundTrailGame(mount, common);
    } else if (bird.ailment === 'crop_blockage') {
      // v1.38: warm compress -> slow clockwise crop circles -> tiny water drops.
      this.game = new CropMassageGame(mount, common);
    } else if (bird.ailment === 'hit_by_car') {
      // v1.38: slide towel under the bird -> cover eyes + padded carrier -> urgent vet van.
      this.game = new RoadRescueGame(mount, {
        ...common,
        onVet: () => {
          const b = this.bird;
          if (!b) return;
          const res = this.store.sendBirdToVetTransport(b.id);
          if (!res.ok) return;
          this.destroyGame();
          this.sound('tada');
          this.deps.scene.burst('hearts', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 12);
          this.renderMessage(
            'On the way to the avian vet',
            `The Urgent Avian Vet / Licensed Rehabber van took ${b.name} after the road accident. The bird returns healthy after an overnight stay (about ${formatDuration(BALANCE.HEAL.vetTransportMs)}), even while the game is closed, with a Field Guide badge.`,
            () => this.close('vet'),
            '🚑',
          );
        },
      });
    } else if (bird.ailment === 'hawk_attack') {
      // v1.38: dim lamp into the green band -> 4 slow breaths -> dab Care Ointment on shallow scratches.
      this.game = new ShockSettleGame(mount, common);
    } else if (bird.ailment === 'bullied_scalp') {
      // v1.38: 6 saline dabs -> 6 salve dabs -> quiet corner bowl.
      this.game = new GentleDabsGame(mount, common);
    } else if (bird.ailment === 'banded_lost') {
      this.game = new RotateInspectGame(mount, { variant: 'bandScan', bandCode: bird.bandCode ?? undefined, ...common });
    } else {
      mount.innerHTML = `<div class="bench-outcome"><div class="outcome-emoji">🩹</div><p>Apply the gentle care steps for this case.</p><button type="button" class="btn btn-primary btn-big" data-bench-basic-done>Care complete</button></div>`;
      mount.querySelector('[data-bench-basic-done]')?.addEventListener('click', () => common.onComplete());
    }
  }

  /** Wave 2: Cat-Bite / Puncture teaching event. Tap gentle gauze pressure, then call the vet van. */
  private startVetGauze(mount: HTMLElement): void {
    mount.innerHTML = `
      <div class="bench-outcome vet-gauze">
        <div class="outcome-emoji">🩹</div>
        <p class="bench-copy">Tap for <strong>gentle gauze pressure</strong> on the small puncture pad a few calm times. Keep the bird quiet and warm.</p>
        <div class="vet-hold-bar" aria-hidden="true"><i data-vet-fill></i></div>
        <button type="button" class="btn btn-primary btn-big" data-vet-hold>Gentle gauze pressure<small>tap 5 times</small></button>
        <div class="vet-urgent" data-vet-urgent hidden>
          <strong>🚑 Urgent Avian Vet / Licensed Rehabber Needed</strong>
          <span>Cat saliva is dangerously toxic to birds. Cat-bite punctures need emergency veterinary antibiotics — never home DIY care.</span>
        </div>
        <button type="button" class="btn btn-danger btn-big" data-vet-call hidden>🚑 Call the avian vet van</button>
      </div>`;
    const btn = mount.querySelector<HTMLButtonElement>('[data-vet-hold]')!;
    const fillEl = mount.querySelector<HTMLElement>('[data-vet-fill]')!;
    const urgentEl = mount.querySelector<HTMLElement>('[data-vet-urgent]')!;
    const callBtn = mount.querySelector<HTMLButtonElement>('[data-vet-call]')!;
    let hold = 0;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      fillEl.style.width = '100%';
      btn.disabled = true;
      this.sound('tickGood');
      urgentEl.hidden = false;
      callBtn.hidden = false;
      this.deps.scene.burst('sparkle', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 8);
    };
    // v1.6: tap-to-fill, so touch screens never need a press-and-hold. Five taps = full pad.
    bindTapButton(btn, () => {
      if (done) return;
      hold = Math.min(1, hold + 0.2);
      fillEl.style.width = `${Math.round(hold * 100)}%`;
      this.sound('click');
      if (hold >= 1) finish();
    });
    callBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const b = this.bird;
      if (!b) return;
      const res = this.store.sendBirdToVetTransport(b.id);
      if (!res.ok) return;
      this.destroyGame();
      this.sound('tada');
      this.deps.scene.burst('hearts', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 12);
      this.renderMessage(
        'On the way to the avian vet',
        `The Urgent Avian Vet / Licensed Rehabber van took ${b.name}. The bird returns healthy after an overnight stay (about ${formatDuration(BALANCE.HEAL.vetTransportMs)}), even while the game is closed, with a Field Guide badge.`,
        () => this.close('vet'),
        '🚑',
      );
    });
  }

  /** v1.27: Blow-Dart Injury mini-game: drape towel, steady the bird, one smooth straight pull, then Care Ointment. */
  private startDartPull(
    mount: HTMLElement,
    common: { onMistake: (kind: 'dartPush' | 'dartJerk') => void; onComplete: () => void; onSound: (name: string) => void },
  ): void {
    const name = esc(this.bird?.name ?? 'this bird');
    type DartStep = 'towel' | 'steady' | 'pull' | 'clean';
    let step: DartStep = 'towel';
    let towel = 0;
    let steady = 0;
    const stepsLine = (active: DartStep): string => {
      const order: Array<[DartStep, string]> = [['towel', '1 Towel'], ['steady', '2 Steady'], ['pull', '3 Pull'], ['clean', '4 Ointment']];
      return `<div class="dart-steps">${order.map(([id, label]) => `<span class="dart-step ${id === active ? 'active' : ''}">${label}</span>`).join('')}</div>`;
    };

    const renderTowel = (): void => {
      mount.innerHTML = `
        <div class="bench-outcome dart-pull">
          ${stepsLine('towel')}
          <div class="outcome-emoji">🧺</div>
          <p class="bench-copy">First, drape a soft towel over <strong>${name}</strong>’s wings and eyes. Tap gently 3 times. A covered bird feels safe and sits still.</p>
          <div class="vet-hold-bar" aria-hidden="true"><i data-dart-fill></i></div>
          <button type="button" class="btn btn-primary btn-big" data-dart-towel>Drape the soft towel<small>tap 3 times</small></button>
        </div>`;
      const btn = mount.querySelector<HTMLButtonElement>('[data-dart-towel]')!;
      const fill = mount.querySelector<HTMLElement>('[data-dart-fill]')!;
      bindTapButton(btn, () => {
        if (step !== 'towel') return;
        towel = Math.min(1, towel + 1 / 3);
        fill.style.width = `${Math.round(towel * 100)}%`;
        common.onSound('click');
        if (towel >= 1) {
          common.onSound('tickGood');
          step = 'steady';
          this.after(320, () => renderSteady());
        }
      });
    };

    const renderSteady = (): void => {
      mount.innerHTML = `
        <div class="bench-outcome dart-pull">
          ${stepsLine('steady')}
          <div class="outcome-emoji">🤲</div>
          <p class="bench-copy">Rest one hand lightly over the towel to steady <strong>${name}</strong>. Tap slowly 3 times and breathe out. Keep the bird still and calm.</p>
          <div class="vet-hold-bar" aria-hidden="true"><i data-dart-fill></i></div>
          <button type="button" class="btn btn-primary btn-big" data-dart-steady>Steady the bird<small>tap 3 times</small></button>
        </div>`;
      const btn = mount.querySelector<HTMLButtonElement>('[data-dart-steady]')!;
      const fill = mount.querySelector<HTMLElement>('[data-dart-fill]')!;
      bindTapButton(btn, () => {
        if (step !== 'steady') return;
        steady = Math.min(1, steady + 1 / 3);
        fill.style.width = `${Math.round(steady * 100)}%`;
        common.onSound('click');
        if (steady >= 1) {
          common.onSound('tickGood');
          step = 'pull';
          this.after(320, () => renderPull());
        }
      });
    };

    const renderPull = (): void => {
      mount.innerHTML = `
        <div class="bench-outcome dart-pull">
          ${stepsLine('pull')}
          <p class="bench-copy"><strong>Grip the dart close to the skin.</strong> Slide it straight out in <strong>one smooth pull</strong> along the arrow. Never push it in.</p>
          <div class="dart-pull-stage" data-dart-stage>
            <div class="dart-pull-wing" aria-hidden="true">🪽</div>
            <div class="dart-pull-arrow" aria-hidden="true">→ → →</div>
            <div class="dart-pull-obj" data-dart-obj role="slider" tabindex="0" aria-label="Dart — drag straight to the right to slide it out" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <span class="dart-shaft"></span><span class="dart-flight"></span>
            </div>
          </div>
          <div class="vet-hold-bar" aria-hidden="true"><i data-dart-fill></i></div>
          <div class="dart-pull-hint" data-dart-hint>Drag the dart slowly to the right, straight out along the arrow.</div>
        </div>`;
      const stage = mount.querySelector<HTMLElement>('[data-dart-stage]')!;
      const obj = mount.querySelector<HTMLElement>('[data-dart-obj]')!;
      const fill = mount.querySelector<HTMLElement>('[data-dart-fill]')!;
      const hint = mount.querySelector<HTMLElement>('[data-dart-hint]')!;
      const width = stage.clientWidth || 300;
      const need = Math.max(90, width * 0.44);
      const startLeft = width * 0.24;
      obj.style.left = `${startLeft}px`;
      let done = false;
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let progress = 0;
      let mistakesThisGrip = 0;

      const finishPull = (): void => {
        if (done) return;
        done = true;
        dragging = false;
        progress = 1;
        obj.style.left = `${Math.round(startLeft + need)}px`;
        fill.style.width = '100%';
        obj.setAttribute('aria-valuenow', '100');
        hint.textContent = 'Smooth pull — the dart is out!';
        common.onSound('tickGood');
        this.deps.scene.burst('sparkle', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 8);
        this.after(480, () => { step = 'clean'; renderClean(); });
      };
      const draw = (p: number): void => {
        progress = Math.max(0, Math.min(1, p));
        obj.style.left = `${Math.round(startLeft + need * progress)}px`;
        fill.style.width = `${Math.round(progress * 100)}%`;
        obj.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
        if (progress >= 1) finishPull();
      };
      const resetGrip = (): void => {
        dragging = false;
        progress = 0;
        obj.style.left = `${Math.round(startLeft)}px`;
        fill.style.width = '0%';
        obj.setAttribute('aria-valuenow', '0');
      };
      const mistake = (kind: 'dartPush' | 'dartJerk', msg: string): void => {
        if (mistakesThisGrip < 2) {
          common.onSound('penalty');
          common.onMistake(kind);
        }
        mistakesThisGrip += 1;
        resetGrip();
        hint.textContent = msg;
      };
      obj.addEventListener('pointerdown', (e) => {
        if (done) return;
        e.preventDefault();
        dragging = true;
        mistakesThisGrip = 0;
        startX = e.clientX;
        startY = e.clientY;
        try { obj.setPointerCapture(e.pointerId); } catch { /* noop */ }
      });
      obj.addEventListener('pointermove', (e) => {
        if (!dragging || done) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (dx < -16) {
          mistake('dartPush', 'Never push the dart in! Slide it straight out to the right instead.');
          dragging = true;
          startX = e.clientX;
          startY = e.clientY;
          return;
        }
        if (Math.abs(dy) > 68) {
          mistake('dartJerk', 'Keep the pull straight, along the arrow. Slow and smooth.');
          dragging = true;
          startX = e.clientX;
          startY = e.clientY;
          return;
        }
        if (dx <= 0) { draw(0); return; }
        if (dx / need > 0.55) hint.textContent = 'Almost there — keep it straight and smooth…';
        draw(dx / need);
      });
      const endGrip = (): void => {
        if (!dragging || done) return;
        dragging = false;
        if (progress < 1) {
          resetGrip();
          hint.textContent = 'Keep pulling straight to the right until the dart slides free.';
        }
      };
      obj.addEventListener('pointerup', endGrip);
      obj.addEventListener('pointercancel', endGrip);
      // Keyboard and switch access: ArrowRight or Enter moves the dart one slow step out.
      obj.addEventListener('keydown', (e) => {
        if (done) return;
        if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          draw(progress + 0.25);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          mistake('dartPush', 'Never push the dart in! Slide it straight out to the right instead.');
        }
      });
    };

    const renderClean = (): void => {
      mount.innerHTML = `
        <div class="bench-outcome dart-pull">
          ${stepsLine('clean')}
          <div class="outcome-emoji">🧴</div>
          <p class="bench-copy">The dart is out. Now swipe <strong>Care Ointment</strong> over the tiny spot until every cell shimmers clean, then <strong>${name}</strong> rests.</p>
          <div class="ointment-patch" data-ointment-patch>${Array.from({ length: 8 }, (_, i) => `<span class="ointment-cell" data-ointment-cell="${i}"></span>`).join('')}</div>
          <div class="ointment-progress" data-ointment-progress>0% covered</div>
        </div>`;
      const cells = Array.from(mount.querySelectorAll<HTMLElement>('[data-ointment-cell]'));
      const covered = new Set<number>();
      let done = false;
      const paintAt = (x: number, y: number): void => {
        if (done) return;
        for (const c of cells) {
          const r = c.getBoundingClientRect();
          if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) covered.add(Number(c.dataset.ointmentCell));
        }
        cells.forEach((c) => { if (covered.has(Number(c.dataset.ointmentCell))) c.classList.add('done'); });
        const pct = Math.round((covered.size / cells.length) * 100);
        const prog = mount.querySelector<HTMLElement>('[data-ointment-progress]');
        if (prog) prog.textContent = `${pct}% covered${pct >= 100 ? ' · shimmering clean!' : ''}`;
        if (covered.size >= cells.length) {
          done = true;
          common.onSound('tickGood');
          const b = this.bird;
          if (b) b.ointmentApplied = true;
          this.after(520, () => common.onComplete());
        }
      };
      const patch = mount.querySelector<HTMLElement>('[data-ointment-patch]')!;
      let down = false;
      patch.addEventListener('pointerdown', (e) => { e.preventDefault(); down = true; try { patch.setPointerCapture(e.pointerId); } catch { /* noop */ } paintAt(e.clientX, e.clientY); });
      patch.addEventListener('pointermove', (e) => { if (down) { e.preventDefault(); paintAt(e.clientX, e.clientY); } });
      const stop = () => { down = false; };
      patch.addEventListener('pointerup', stop);
      patch.addEventListener('pointercancel', stop);
      patch.addEventListener('click', (e) => paintAt(e.clientX, e.clientY));
    };

    renderTowel();
  }

  /** v1.30: Painted Event-Release gentle wash: warm water soak, slow soft circles over each dyed patch (calm meter), rinse and pat dry. */
  private startPaintWash(
    mount: HTMLElement,
    common: { onMistake: (kind: 'paintScrub') => void; onComplete: () => void; onSound: (name: string) => void },
  ): void {
    const name = esc(this.bird?.name ?? 'this bird');
    const paint: 'pink' | 'blue' = this.bird?.paintColor === 'blue' ? 'blue' : 'pink';
    const paintWord = paint === 'blue' ? 'bright blue' : 'bright pink';
    type WashStep = 'soak' | 'wash' | 'dry';
    let step: WashStep = 'soak';
    let soak = 0;
    const consequenceEl = this.root.querySelector<HTMLElement>('[data-bench-consequence]');
    const clearConsequence = (): void => {
      if (!consequenceEl) return;
      consequenceEl.textContent = '';
      consequenceEl.className = 'bench-feedback';
    };
    const stepsLine = (active: WashStep): string => {
      const order: Array<[WashStep, string]> = [['soak', '1 Warm soak'], ['wash', '2 Gentle wash'], ['dry', '3 Rinse & pat dry']];
      return `<div class="paint-steps">${order.map(([id, label]) => `<span class="paint-step ${id === active ? 'active' : ''}">${label}</span>`).join('')}</div>`;
    };

    const renderSoak = (): void => {
      clearConsequence();
      mount.innerHTML = `
        <div class="bench-outcome paint-wash">
          ${stepsLine('soak')}
          <div class="outcome-emoji">🧺</div>
          <p class="bench-copy">Drape a soft towel over <strong>${name}</strong>’s wings and dip a soft cloth in <strong>warm water</strong>. Tap gently 3 times. Warm water loosens the ${paintWord} paint without rubbing.</p>
          <div class="vet-hold-bar" aria-hidden="true"><i data-paint-fill></i></div>
          <button type="button" class="btn btn-primary btn-big" data-paint-soak>Warm water soak<small>tap 3 times</small></button>
        </div>`;
      const btn = mount.querySelector<HTMLButtonElement>('[data-paint-soak]')!;
      const fill = mount.querySelector<HTMLElement>('[data-paint-fill]')!;
      bindTapButton(btn, () => {
        if (step !== 'soak') return;
        soak = Math.min(1, soak + 1 / 3);
        fill.style.width = `${Math.round(soak * 100)}%`;
        common.onSound('click');
        if (soak >= 1) {
          common.onSound('tickGood');
          step = 'wash';
          this.after(320, () => renderWash());
        }
      });
    };

    const renderWash = (): void => {
      clearConsequence();
      const cells = Array.from({ length: 6 }, (_, i) => `<button type="button" class="paint-patch" data-paint-patch="${i}" aria-label="Dyed patch ${i + 1} — ${paint} paint"><span class="paint-feather" aria-hidden="true">🪶</span><span class="paint-dye ${paint}" data-paint-dye></span></button>`).join('');
      mount.innerHTML = `
        <div class="bench-outcome paint-wash">
          ${stepsLine('wash')}
          <p class="bench-copy">Rub the soft cloth in <strong>slow, soft circles</strong> over each ${paint} patch. Never scrub hard — watch the calm meter and keep it green. The paint fades and ${name}’s real colors appear.</p>
          <div class="paint-stage" data-paint-stage>${cells}</div>
          <div class="paint-count" data-paint-count>0 / 6 patches clean</div>
          <div class="paint-calm"><span>Calm meter</span><span class="paint-calm-track" aria-hidden="true"><i data-paint-calm-fill></i></span><span data-paint-calm-label>Calm</span></div>
          <div class="paint-wash-hint" data-paint-hint>Press and move slowly in small circles over a dyed patch. A gentle tap also works.</div>
        </div>`;
      const stage = mount.querySelector<HTMLElement>('[data-paint-stage]')!;
      const patches = Array.from(mount.querySelectorAll<HTMLElement>('[data-paint-patch]'));
      const dyes = patches.map((p) => p.querySelector<HTMLElement>('[data-paint-dye]')!);
      const calmFill = mount.querySelector<HTMLElement>('[data-paint-calm-fill]')!;
      const calmLabel = mount.querySelector<HTMLElement>('[data-paint-calm-label]')!;
      const hint = mount.querySelector<HTMLElement>('[data-paint-hint]')!;
      const countEl = mount.querySelector<HTMLElement>('[data-paint-count]')!;
      const clean = patches.map(() => 0);
      let done = false;
      let down = false;
      let lastX = 0;
      let lastY = 0;
      let lastMoveAt = 0;
      let downX = 0;
      let downY = 0;
      let calm = 78;
      let lastScrubMistakeAt = 0;
      let scrubMistakes = 0;

      const refreshCalm = (): void => {
        // calm is a 0..100 scale: fill width and label both follow the same green / amber / red bands.
        // One fast scrub drops it into amber ("Slow down"); a second quick scrub drops it into red ("Too fast!").
        const pct = Math.round(Math.max(0, Math.min(100, calm)));
        const [color, label] = pct >= 65 ? ['#7cc7b2', 'Calm'] : pct >= 35 ? ['#ffd166', 'Slow down'] : ['#ff9b7a', 'Too fast!'];
        calmFill.style.width = `${pct}%`;
        calmFill.style.background = color;
        calmLabel.textContent = label;
      };
      const refreshPaintFade = (): void => {
        let doneCount = 0;
        for (let i = 0; i < patches.length; i++) {
          dyes[i].style.opacity = String(Math.max(0, 1 - clean[i]));
          const isDone = clean[i] >= 0.999;
          if (isDone) doneCount += 1;
          patches[i].classList.toggle('done', isDone);
        }
        countEl.textContent = doneCount >= patches.length ? 'All 6 patches clean!' : `${doneCount} / ${patches.length} patches clean`;
        const remaining = 1 - clean.reduce((s, c) => s + c, 0) / clean.length;
        this.deps.scene.setBenchPaintFade(remaining);
      };
      const finishWash = (): void => {
        if (done) return;
        done = true;
        down = false;
        clearConsequence();
        refreshPaintFade(); // every patch is clean, so this also fades the 3D paint to 0
        hint.textContent = `All the paint is gone — ${name}’s real feathers shine through!`;
        common.onSound('tickGood');
        this.deps.scene.burst('sparkle', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 8);
        this.after(560, () => { if (this.destroyed) return; step = 'dry'; renderDry(); });
      };
      const addClean = (idx: number, amount: number): void => {
        if (done) return;
        clean[idx] = Math.min(1, clean[idx] + amount);
        refreshPaintFade();
        if (clean.every((c) => c >= 1)) finishWash();
      };
      const patchJustFinished = (idx: number, wasClean: boolean): boolean => !wasClean && clean[idx] >= 1;
      // A gentle dab (a tap, or Enter / Space on a patch) also cleans a little, so tap-only play works.
      const dab = (idx: number): void => {
        common.onSound('click');
        const wasClean = clean[idx] >= 1;
        addClean(idx, 0.2);
        if (done) return;
        hint.textContent = patchJustFinished(idx, wasClean)
          ? 'Gentle dab — that patch is clean! Move to the next dyed patch.'
          : 'Gentle dab. For best results, use slow soft circles.';
      };
      const patchAt = (x: number, y: number): number => {
        for (let i = 0; i < patches.length; i++) {
          const r = patches[i].getBoundingClientRect();
          if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return i;
        }
        return -1;
      };
      const scrub = (): void => {
        calm = Math.max(0, calm - 40);
        refreshCalm();
        hint.textContent = 'Too fast! Ease off and use slow, soft circles — never scrub hard.';
        const now = performance.now();
        if (scrubMistakes < 3 && now - lastScrubMistakeAt > 1400) {
          lastScrubMistakeAt = now;
          scrubMistakes += 1;
          common.onSound('penalty');
          common.onMistake('paintScrub');
        }
      };
      const moveAt = (x: number, y: number): void => {
        const now = performance.now();
        const dt = Math.max(8, now - lastMoveAt);
        const dist = Math.hypot(x - lastX, y - lastY);
        const speed = dist / dt; // px per ms
        const idx = patchAt(x, y);
        if (speed > 1.15) {
          // Fast swipes scrub hard: the calm meter dips and no paint comes off.
          if (idx >= 0) scrub();
        } else if (idx >= 0 && dist > 0) {
          // Slow, soft circles lift the dye away.
          const wasClean = clean[idx] >= 1;
          addClean(idx, dist / 150);
          if (!done) {
            calm = Math.min(100, calm + 3);
            refreshCalm();
            hint.textContent = patchJustFinished(idx, wasClean)
              ? 'Lovely — that patch is clean! Move to the next dyed patch.'
              : 'Lovely soft circles. Keep the calm meter green and move to the next patch.';
          }
        } else if (idx < 0) {
          calm = Math.min(100, calm + 1.5);
          refreshCalm();
        }
        lastX = x;
        lastY = y;
        lastMoveAt = now;
      };

      stage.addEventListener('pointerdown', (e) => {
        if (done) return;
        e.preventDefault();
        down = true;
        downX = e.clientX;
        downY = e.clientY;
        lastX = e.clientX;
        lastY = e.clientY;
        lastMoveAt = performance.now();
        try { stage.setPointerCapture(e.pointerId); } catch { /* noop */ }
      });
      stage.addEventListener('pointermove', (e) => {
        if (!down || done) return;
        e.preventDefault();
        moveAt(e.clientX, e.clientY);
      });
      const endStroke = (e: PointerEvent): void => {
        if (!down || done) return;
        down = false;
        // A tap with no drag on one patch is a gentle dab.
        if (Math.hypot(e.clientX - downX, e.clientY - downY) < 9) {
          const idx = patchAt(e.clientX, e.clientY);
          if (idx >= 0) dab(idx);
        }
      };
      stage.addEventListener('pointerup', endStroke);
      stage.addEventListener('pointercancel', () => { down = false; });
      // Keyboard and switch access: Enter or Space on a patch gently dabs it (click with detail 0).
      patches.forEach((p, i) => {
        p.addEventListener('click', (e) => {
          if (!done && e.detail === 0) dab(i);
        });
      });
      refreshCalm();
      refreshPaintFade();
    };

    const renderDry = (): void => {
      clearConsequence();
      mount.innerHTML = `
        <div class="bench-outcome paint-wash">
          ${stepsLine('dry')}
          <div class="outcome-emoji">🧻</div>
          <p class="bench-copy">Rinse with warm water, then pat <strong>${name}</strong> dry with a fluffy towel. Tap gently 3 times. Soft, dry feathers keep the bird warm — never rub.</p>
          <div class="vet-hold-bar" aria-hidden="true"><i data-paint-fill></i></div>
          <button type="button" class="btn btn-primary btn-big" data-paint-dry>Rinse &amp; pat dry<small>tap 3 times</small></button>
        </div>`;
      const btn = mount.querySelector<HTMLButtonElement>('[data-paint-dry]')!;
      const fill = mount.querySelector<HTMLElement>('[data-paint-fill]')!;
      let pat = 0;
      let patDone = false;
      bindTapButton(btn, () => {
        if (patDone || step !== 'dry' || this.destroyed) return;
        pat = Math.min(1, pat + 1 / 3);
        fill.style.width = `${Math.round(pat * 100)}%`;
        common.onSound('click');
        if (pat >= 1) {
          patDone = true;
          common.onSound('tickGood');
          this.after(420, () => { if (this.destroyed) return; common.onComplete(); });
        }
      });
    };

    renderSoak();
  }

  /** v1.12: Event-Released Domestic mini-game: gentle towel snuggle (tap 4 soft tucks). */
  private startEventReleaseSnuggle(mount: HTMLElement): void {
    const name = esc(this.bird?.name ?? 'this bird');
    mount.innerHTML = `
      <div class="bench-outcome er-snuggle">
        <div class="outcome-emoji">🤲</div>
        <p class="bench-copy">Tuck the soft towel snugly around <strong>${name}</strong> a few gentle times. This captive-bred bird is calm in hands and leans into the warmth.</p>
        <div class="vet-hold-bar" aria-hidden="true"><i data-er-fill></i></div>
        <button type="button" class="btn btn-primary btn-big" data-er-hold>Gentle towel snuggle<small>tap 4 times</small></button>
        <p class="bench-copy small">No need to rush. A cozy towel wrap helps a tame bird feel safe.</p>
      </div>`;
    const btn = mount.querySelector<HTMLButtonElement>('[data-er-hold]');
    const fillEl = mount.querySelector<HTMLElement>('[data-er-fill]');
    if (!btn || !fillEl) return;
    let snug = 0;
    let done = false;
    bindTapButton(btn, () => {
      if (done) return;
      snug = Math.min(1, snug + 0.25);
      fillEl.style.width = `${Math.round(snug * 100)}%`;
      this.sound('click');
      if (snug >= 1) {
        done = true;
        btn.disabled = true;
        this.sound('tickGood');
        this.deps.scene.burst('hearts', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 8);
        this.after(480, () => { if (this.destroyed) return; this.startSupport(); });
      }
    });
  }

  /** open_wound Step A: swipe Care Ointment over the scrape patch until every cell shimmers (100%). */
  private renderOintmentSwipe(mount: HTMLElement): void {
    mount.innerHTML = `<div class="ointment-wrap">
      <div class="ointment-copy"><strong>Step A · Care Ointment swipe</strong><br>Swipe the ointment tube smoothly over the pink scrape until it shimmers all over.</div>
      <div class="ointment-patch" data-ointment-patch>${Array.from({ length: 12 }, (_, i) => `<span class="ointment-cell" data-ointment-cell="${i}"></span>`).join('')}</div>
      <div class="ointment-progress" data-ointment-progress>0% covered</div>
    </div>`;
    const cells = Array.from(mount.querySelectorAll<HTMLElement>('[data-ointment-cell]'));
    const covered = new Set<number>();
    let done = false;
    const paintAt = (x: number, y: number): void => {
      for (const c of cells) {
        const r = c.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) covered.add(Number(c.dataset.ointmentCell));
      }
      cells.forEach((c) => { if (covered.has(Number(c.dataset.ointmentCell))) c.classList.add('done'); });
      const pct = Math.round((covered.size / cells.length) * 100);
      const prog = mount.querySelector<HTMLElement>('[data-ointment-progress]');
      if (prog) prog.textContent = `${pct}% covered${pct >= 100 ? ' · shimmering clean!' : ''}`;
      if (!done && covered.size >= cells.length) {
        done = true;
        this.ointmentDone = true;
        this.sound('tickGood');
        const b = this.bird;
        if (b) b.ointmentApplied = true;
        this.after(520, () => { if (this.destroyed) return; this.startTreat(); });
      }
    };
    const patch = mount.querySelector<HTMLElement>('[data-ointment-patch]')!;
    let down = false;
    patch.addEventListener('pointerdown', (e) => { e.preventDefault(); down = true; try { patch.setPointerCapture(e.pointerId); } catch { /* noop */ } paintAt(e.clientX, e.clientY); });
    patch.addEventListener('pointermove', (e) => { if (down) { e.preventDefault(); paintAt(e.clientX, e.clientY); } });
    const stop = () => { down = false; };
    patch.addEventListener('pointerup', stop);
    patch.addEventListener('pointercancel', stop);
    // Tap/click also works: one tap coats the cell under the pointer.
    patch.addEventListener('click', (e) => paintAt(e.clientX, e.clientY));
    this.stageElOintment = patch;
  }
  private stageElOintment: HTMLElement | null = null;

  // ---- Stage 4: Recovery support & placement --------------------------------------------

  private startSupport(): void {
    this.destroyGame();
    // v1.20 Care Bench acting: after the treatment step, the bird settles with a relaxed chirp.
    this.deps.scene.benchRelax();
    this.sound('chirp');
    this.renderSupport('');
  }

  private renderSupport(feedback: string): void {
    const bird = this.bird;
    if (!bird) return this.close('missing');
    const a = AILMENTS[bird.ailment];
    const needsWrap = bird.ailment === 'wing_injury' || bird.ailment === 'leg_injury' || bird.ailment === 'open_wound';
    const wrapPicker = needsWrap ? `
      <div class="support-group">
        <div class="support-label">🎀 Pick a vet wrap style</div>
        <div class="wrap-row">
          ${this.store.state.ownedWrapStyles.map((id) => {
            const ws = BALANCE.WRAP_STYLES[id];
            return `<button type="button" class="wrap-pill ${this.wrapStyle === id ? 'selected' : ''}" data-wrap="${id}">${ws?.name ?? id}</button>`;
          }).join('')}
        </div>
      </div>` : '';
    // v1.2: illness cases must match the correct medicine on the shelf.
    const neededMed = requiredMedFor(bird.ailment);
    const neededMedDef = neededMed ? MEDS[neededMed] : null;
    // v1.4: wild rescues always carry feather mites, so Mite Mist is required alongside the main treatment.
    const needsMiteMed = bird.needsMiteTreatment === true && !bird.miteMedGiven;
    const miteAlreadyGiven = bird.needsMiteTreatment === true && bird.miteMedGiven === true;
    this.medPick = this.medPick ?? bird.activeMedId ?? null;
    const miteNote = needsMiteMed
      ? `<div class="med-note">🕷️ <strong>Wild rescue:</strong> every wild pigeon carries feather mites. Pick <strong>${MEDS.mite_mist.emoji} ${MEDS.mite_mist.name}</strong> too, then the bottle for the main ailment.</div>`
      : miteAlreadyGiven
        ? `<div class="med-note">✅ Mite Mist applied — feather mites treated.</div>`
        : '';
    const selectedIds: MedId[] = [];
    if (this.medPick) selectedIds.push(this.medPick);
    if (needsMiteMed && neededMed !== 'mite_mist') selectedIds.push('mite_mist');
    const medShelf = (neededMed || needsMiteMed)
      ? `
      <div class="support-group">
        <div class="support-label">🧴 Med Cabinet · match the bottle to ${bird.name}’s signs${needsMiteMed ? ' + Mite Mist for wild feather mites' : ''}</div>
        ${miteNote}
        ${/* v1.51: the free sip toggle below is the one 15% boost, so the Glucose bottle only shows on the shelf when it is the main medicine (PMV wobble). */ ''}
        ${medShelfHtml({ selectedId: this.medPick, selectedIds, charges: this.store.state.medCharges, sampleAvailable: (id) => this.store.clinicSampleAvailable(id), rp: this.store.state.rescuePoints, ids: MED_IDS.filter((id) => id !== 'glucose_vitamins' || neededMed === 'glucose_vitamins') })}
        <div class="med-note">💡 ${MED_DISCLAIMER}</div>
      </div>`
      : miteNote ? `<div class="support-group">${miteNote}</div>` : '';
    const rawBaseMs = healDurationMs(bird.ailment);
    // v1.39/v1.40: same helper as startRecoveryAfterBench, so the preview matches the real timer
    // (including the 45 s First Play Guide cap when the glucose sip is on).
    const guideRecovery = clampGuideStep(this.store.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE) === 6;
    const baseMs = recoveryDurationMs(rawBaseMs, { sipShave: false, guideRecovery });
    const shavedMs = recoveryDurationMs(rawBaseMs, { sipShave: true, guideRecovery });
    const wrapName = BALANCE.WRAP_STYLES[this.wrapStyle ?? '']?.name ?? 'vet wrap';
    const isPainted = bird.ailment === 'event_painted';
    const isEventRelease = bird.ailment === 'event_release_domestic' || isPainted;
    const isWorms = bird.ailment === 'internal_worms';
    const restLabel = isWaterCourseAilment(bird.ailment)
      ? `${waterCourseStages(bird.ailment)} timed medicated-water doses${isWorms ? ' + vinegar tray scrub' : ''} · ${formatDuration(this.sip ? shavedMs : baseMs)} to first dose`
      : isEventRelease
        ? `${formatDuration(this.sip ? shavedMs : baseMs)} ${isPainted ? 'quiet floor rest after the paint wash' : 'settle in a quiet floor corner'} · non-contagious, no quarantine`
      : bird.ailment === 'banded_lost'
        ? `${formatDuration(this.sip ? shavedMs : baseMs)} settle rest`
        : bird.ailment === 'pmv_wobble'
          ? `${formatDuration(this.sip ? shavedMs : baseMs)} padded-box recovery with Glucose + Vitamins support · final check-up after timer`
          : bird.ailment === 'sour_crop'
            ? `${formatDuration(this.sip ? shavedMs : baseMs)} soft-bowl rest on the room floor (not contagious) · final check after timer`
            : bird.ailment === 'feather_mites'
              ? `${formatDuration(this.sip ? shavedMs : baseMs)} recovery in a quiet tote · final check after timer`
              : bird.ailment === 'blow_dart'
                ? `${formatDuration(this.sip ? shavedMs : baseMs)} quiet resting recovery · spot cleaned with Care Ointment · final check after timer`
              : bird.ailment === 'partial_blind'
                ? `${formatDuration(this.sip ? shavedMs : baseMs)} quiet settle rest · non-contagious · needs a forever sanctuary home`
              : bird.ailment === 'blind'
                ? `${formatDuration(this.sip ? shavedMs : baseMs)} quiet settle rest · non-contagious · bowls stay in one spot`
              : bird.ailment === 'crop_blockage'
                ? `${formatDuration(this.sip ? shavedMs : baseMs)} soft-food rest on the room floor (not contagious) · keep bread away`
              : bird.ailment === 'hawk_attack'
                ? `${formatDuration(this.sip ? shavedMs : baseMs)} quiet, dim rest · non-contagious · watch for shock`
              : bird.ailment === 'bullied_scalp'
                ? `${formatDuration(this.sip ? shavedMs : baseMs)} calm-corner rest with its own bowl (not contagious)`
              : needsWrap
            ? `${formatDuration(this.sip ? shavedMs : baseMs)} recovery · carefully set & wrapped with the ${wrapName} wrap · unwrap day comes later`
            : `${formatDuration(this.sip ? shavedMs : baseMs)} recovery · final check after rest`;
    const contagious = a.contagious;
    const floorWarn = contagious && this.dest === 'floor'
      ? `<div class="bench-feedback danger">
           <strong>⚠️ Contagious on the floor!</strong> ${bird.name} will drink from shared bowls in about 9 active seconds and mark them with a pulsing amber Shared Bowl Risk ring. Quarantine is strongly recommended.
           ${this.floorConfirmed ? '' : `<button type="button" class="btn btn-danger btn-small" data-floor-confirm>Place on Floor Anyway</button>`}
         </div>`
      : '';
    const body = `
      <p class="bench-copy">${a.benchIntro}</p>
      ${wrapPicker}
      ${medShelf}
      <div class="support-group">
        <button type="button" class="toggle-card ${this.sip ? 'on' : ''}" data-sip-toggle>
          <span class="toggle-check">${this.sip ? '✔' : ''}</span>
          <span><strong>${isEventRelease ? 'Glucose + Vitamins hydration sip' : 'Glucose + vitamin water sip'}</strong><br><small>${isEventRelease
            ? `Optional. Shaves 15% off the ${Math.round(baseMs / 60000)} min settle timer. Uses a bottle charge, or today’s free Clinic Sample sip if your bottle is empty and RP is low.`
            : 'Optional. Shaves 15% off the recovery countdown. Safely measured by weight.'}</small></span>
        </button>
      </div>
      <div class="support-group">
        <div class="support-label">🏠 Where should ${esc(bird.name)} recover?</div>
        ${isEventRelease
          ? `<div class="dest-row single">
              <button type="button" class="dest-card selected" data-dest="floor">
                <span class="dest-emoji">🏡</span><strong>Rescue Room Floor</strong>
                <small>Non-contagious — no quarantine needed. Quiet corner rest for ${formatDuration(this.sip ? shavedMs : baseMs)}.</small>
              </button>
            </div>
            <div class="med-note er-bowl-preview">🥣 Accessible shallow bowl placement preview: a low, wide shallow bowl goes beside ${esc(bird.name)}’s quiet corner so a tame bird can eat and drink easily.</div>`
          : isWorms
            ? `<div class="dest-row single">
                <button type="button" class="dest-card selected" data-dest="quarantine" aria-disabled="true">
                  <span class="dest-emoji">🧺</span><strong>Quarantine tote (required)</strong>
                  <small>Internal Worms are contagious. A cozy padded tote keeps ${esc(bird.name)} away from shared bowls and healthy flock mates until the 2-stage Anti-Worm Drops course and tray scrub are done.</small>
                </button>
              </div>
              <div class="med-note er-bowl-preview">⚠️ Contagious: worm specks pass to healthy birds through trays, droppings and shared bowls. Quarantine is required for Internal Worms, so the floor option is locked.</div>`
            : `<div class="dest-row">
              <button type="button" class="dest-card ${this.dest === 'quarantine' ? 'selected' : ''}" data-dest="quarantine">
                <span class="dest-emoji">🧺</span><strong>Quarantine tote</strong>
                <small>Cozy padded tote by the Care Bench. Best for contagious birds${contagious ? ' — STAYS AWAY FROM SHARED BOWLS.' : '.'}</small>
              </button>
              <button type="button" class="dest-card ${this.dest === 'floor' ? 'selected' : ''}" data-dest="floor">
                <span class="dest-emoji">🏡</span><strong>Room floor</strong>
                <small>Rest in the open room near friends. Shared bowls are a risk for contagious birds.</small>
              </button>
            </div>
            ${floorWarn}`}
      </div>
      <div class="support-summary">Expected care: <strong>${restLabel}</strong>${isWorms ? '<br>🧽 Tray scrub: diluted white vinegar, used away from birds, then rinse.' : ''}${neededMedDef && this.medPick === neededMed ? `<br>💊 Matched medicine: <strong>${neededMedDef.emoji} ${neededMedDef.name}</strong> — ${bird.ailment === 'pmv_wobble' ? 'give with soft food during recovery.' : 'each timed dose goes into fresh treated water.'}${this.store.clinicSampleAvailable(neededMed!) && this.medPick === neededMed ? ' <em>Clinic Sample Dose: free today (1 free dose per bottle each day).</em>' : ''}` : ''}</div>
      ${feedback ? `<div class="bench-feedback warn">${feedback}</div>` : ''}
      <button type="button" class="btn btn-primary btn-big" data-support-start>Start recovery ${contagious && this.dest === 'quarantine' ? 'in Quarantine' : this.dest === 'quarantine' ? 'in Quarantine' : 'on the Floor'}</button>`;
    this.frame(4, 'Recovery support & placement', body);
    // Keep the feedback message (for example why Start recovery is not ready) in view after a re-render.
    if (feedback) this.root.querySelector<HTMLElement>('.bench-feedback.warn')?.scrollIntoView({ block: 'nearest' });
    this.bind('[data-wrap]', (el) => {
      this.wrapStyle = el.dataset.wrap ?? this.wrapStyle;
      this.renderSupport('');
    });
    this.bind('[data-med]', (el) => {
      const id = el.dataset.med as MedId;
      const b = this.bird;
      if (!b) return;
      const res = this.store.pickMedForBird(b.id, id);
      if (res.wrong) {
        // Wrong med: -5 Happiness, 0 Health, 0 charges. Never undo a correct bottle already picked.
        if (!this.medPick && neededMed && b.activeMedId === neededMed) this.medPick = neededMed;
        this.sound('penalty');
        this.renderSupport(res.clue ? `${res.clue} (No charge spent, −5 Happiness.)` : 'That bottle does not match these signs. No charge spent — try again.');
        return;
      }
      if (!res.ok) {
        this.renderSupport(res.error ?? 'That bottle is not ready.');
        return;
      }
      // v1.6: re-tapping the bottle already picked for this bird spends nothing (no extra charge or sample).
      if (res.alreadyApplied) {
        this.renderSupport(res.message ?? 'That bottle is already picked for this bird.');
        return;
      }
      // v1.5 fix: Mite Mist as a co-treatment never replaces the main-ailment bottle on the Start button.
      this.medPick = mainMedPickAfter(this.medPick, id, neededMed);
      this.sound('tickGood');
      this.renderSupport(res.sample ? `Clinic Sample Dose used for ${MEDS[id].name} — free today (1 free dose per bottle each day).` : '');
    });
    // v1.5 fix: empty bottles can be bought right on the Care Bench shelf (no trip to the Store needed).
    this.bind('[data-buy-med]', (el) => {
      const id = el.dataset.buyMed as MedId;
      if (!isMedId(id)) return;
      const res = this.store.buyMed(id);
      if (!res.ok) {
        this.sound('penalty');
        this.renderSupport(res.error ?? 'Not enough RP for that bottle.');
        return;
      }
      this.sound('tickGood');
      this.renderSupport(`${MEDS[id].name} bought. Now tap the bottle on the shelf to apply it.`);
    });
    this.bind('[data-sip-toggle]', () => {
      this.sip = !this.sip;
      this.sound('toggle');
      this.renderSupport('');
    });
    this.bind('[data-dest]', (el) => {
      // Internal Worms are contagious: the Care Bench keeps this case in Quarantine only.
      if (isWorms) { this.dest = 'quarantine'; return; }
      this.dest = el.dataset.dest === 'quarantine' ? 'quarantine' : 'floor';
      this.floorConfirmed = false;
      this.sound('toggle');
      this.renderSupport('');
    });
    this.bind('[data-floor-confirm]', () => {
      this.floorConfirmed = true;
      this.sound('toggle');
      this.renderSupport('');
    });
    this.bind('[data-support-start]', () => {
      const b = this.bird;
      if (!b) return;
      if (contagious && this.dest === 'floor' && !this.floorConfirmed) {
        this.renderSupport('Please confirm the shared-bowl risk before placing a contagious bird on the floor.');
        return;
      }
      if (b.needsMiteTreatment && !b.miteMedGiven) {
        const miteReady = this.store.medCharges('mite_mist') > 0 || this.store.clinicSampleAvailable('mite_mist');
        this.renderSupport(miteReady
          ? `${b.name} is a wild rescue and has feather mites. Pick ${MEDS.mite_mist.emoji} ${MEDS.mite_mist.name} from the Med Cabinet too, then start recovery.`
          : this.store.clinicSampleUsedToday('mite_mist') && this.store.state.rescuePoints < MEDS.mite_mist.price
            ? `Today’s free Clinic Sample Dose for ${MEDS.mite_mist.name} is used. Earn ${MEDS.mite_mist.price} RP from daily care tasks or your daily check-in, then tap “Buy · ${MEDS.mite_mist.price} RP” under it on the shelf above and tap the bottle to apply it.`
            : `${b.name} is a wild rescue and has feather mites. The ${MEDS.mite_mist.name} bottle is empty — tap “Buy · ${MEDS.mite_mist.price} RP” under it on the shelf above, then tap the bottle to apply it.`);
        return;
      }
      if (neededMed && !this.medPick) {
        const def = MEDS[neededMed];
        const medReady = this.store.medCharges(neededMed) > 0 || this.store.clinicSampleAvailable(neededMed);
        this.renderSupport(medReady
          ? `Pick the matching bottle from the Med Cabinet for ${b.name} before starting recovery.`
          : this.store.clinicSampleUsedToday(neededMed) && this.store.state.rescuePoints < def.price
            ? `Today’s free Clinic Sample Dose for ${def.name} is used. Earn ${def.price} RP from daily care tasks or your daily check-in, then tap “Buy · ${def.price} RP” under the matching bottle on the shelf above and tap the bottle to pick it.`
            : `The bottle for ${b.name} is empty. Tap “Buy · ${def.price} RP” under the matching bottle on the shelf above, then tap the bottle to pick it.`);
        return;
      }
      if (neededMed && this.medPick !== neededMed) {
        this.renderSupport('That medicine does not match this bird’s signs. No harm done — pick the right one from the shelf.');
        return;
      }
      const res = this.store.startRecoveryAfterBench(b.id, {
        quarantine: this.dest === 'quarantine',
        sipShave: this.sip,
        wrapStyleId: needsWrap ? this.wrapStyle : null,
        medId: neededMed ? this.medPick : null,
        ointmentApplied: this.ointmentDone,
      });
      if (!res.ok) {
        this.renderSupport(res.error ?? 'Could not start recovery.');
        return;
      }
      this.sound('tada');
      this.deps.scene.burst('hearts', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 8);
      this.close('started');
    });
  }

  // ---- Stage 5: Check-in, unwrap & outcome ----------------------------------------------

  private startCheckIn(): void {
    const bird = this.bird;
    if (!bird) return this.close('missing');
    this.destroyGame();
    if (bird.ailment === 'none' && bird.treatmentStage === 0) {
      this.renderMessage('Healthy visitor', `${bird.name} is already bright-eyed and healthy!`, () => this.close('healthy'), '✨');
      return;
    }
    const now = this.store.now();
    if (isWaterCourseAilment(bird.ailment)) {
      const stages = waterCourseStages(bird.ailment);
      const ready = bird.healCompleteAtMs == null || bird.healCompleteAtMs <= now;
      if (!ready) {
        const remaining = formatDuration(Math.max(0, (bird.healCompleteAtMs ?? now) - now));
        this.renderCheckResting(bird, remaining, bird.treatmentStage, stages);
        return;
      }
      this.renderCankerCheckIn(bird);
      return;
    }
    const ready = bird.healCompleteAtMs != null && bird.healCompleteAtMs <= now;
    if (!ready) {
      const remaining = bird.healCompleteAtMs != null ? formatDuration(Math.max(0, bird.healCompleteAtMs - now)) : 'a little while';
      this.renderCheckResting(bird, remaining, 1, 1);
      return;
    }
    if (bird.wrapStyleId) {
      // Unwrap day mini-game: snip the wrap bands
      const body = `
        <p class="bench-copy">The recovery timer is done! ${bird.name} is ready for unwrap day. Snip each green gap to lift the wrap band gently, then check the final result.</p>
        <div class="bench-minigame" data-bench-game></div>
        <div class="bench-feedback" data-bench-consequence></div>`;
      this.frame(5, `Unwrap day · ${bird.name}`, body, 'bench-treat');
      const mount = this.root.querySelector<HTMLElement>('[data-bench-game]')!;
      const consequence = this.root.querySelector<HTMLElement>('[data-bench-consequence]')!;
      const tools = this.store.state.ownedTools;
      this.game = new AimAndSnipGame(mount, {
        variant: 'unwrap',
        gapBonus: tools.includes('precision_scissors') ? 0.4 : 0,
        loupe: tools.includes('illuminated_loupe'),
        bolster: tools.includes('plush_bolster'),
        reducedMotion: this.deps.reducedMotion,
        onSound: (name) => this.sound(name),
        onMistake: (kind) => {
          const b = this.bird;
          if (!b) return;
          const res = this.store.applyMiniGamePenalty(b.id, kind);
          const parts: string[] = [];
          if (res.healthDelta) parts.push(`${res.healthDelta} Health`);
          if (res.happinessDelta) parts.push(`${res.happinessDelta} Happiness`);
          consequence.textContent = parts.length ? `Careful! ${parts.join(', ')} — no lasting harm.` : 'Take your time.';
          consequence.className = 'bench-feedback warn';
        },
        onComplete: () => this.finishFinalCheck(),
      });
      return;
    }
    // Final check without wrap (Stringfoot toe check, banded settle check, PMV wobble check-up, v1.38 cases)
    const a = AILMENTS[bird.ailment];
    const isPmv = bird.ailment === 'pmv_wobble';
    const isEventRelease = bird.ailment === 'event_release_domestic';
    const isPainted = bird.ailment === 'event_painted';
    const isDart = bird.ailment === 'blow_dart';
    // v1.38: each new rescue case has its own gentle final-check wording.
    const finalCopy: Partial<Record<AilmentId, { check: string; label: string; intro: string }>> = {
      partial_blind: { check: 'Cloudy eye clean, seeing side clear', label: 'Finish cloudy-eye check', intro: 'Check the cloudy eye is clean and the bird turns toward its seeing side. It will stay as a Sanctuary Resident.' },
      blind: { check: 'Both eyes clean, bird calm and listening', label: 'Finish blind-bird settle check', intro: 'Check both eyes are clean and the bird is calm, feet warm and steady. It will stay as a Sanctuary Resident.' },
      crop_blockage: { check: 'Crop soft and flat, droppings normal', label: 'Finish crop check', intro: 'Do the gentle final check: crop soft and flat, droppings normal, eyes bright.' },
      hawk_attack: { check: 'Feathers settling, breathing slow and calm', label: 'Finish hawk-attack check', intro: 'Do the gentle final check: breathing calm, shallow scratches closed, eyes bright.' },
      bullied_scalp: { check: 'Pecked patch clean, new feathers peeking through', label: 'Finish scalp check', intro: 'Do the gentle final check: patch clean and dry, bird calm and eating.' },
    };
    const fc = finalCopy[bird.ailment];
    const secondCheck = fc?.check ?? (isPainted ? 'Paint washed off, real colors soft and clean' : bird.ailment === 'banded_lost' ? 'Crop settled, calm and cozy' : isEventRelease ? 'Calm and cozy in the quiet corner' : isPmv ? 'Head steadier, soft box and towels cozy' : isDart ? 'Tiny spot clean, wing held evenly' : 'Toes clean, warm and free of threads');
    const finalLabel = fc?.label ?? (isPainted ? 'Finish paint-wash check' : bird.ailment === 'banded_lost' || isEventRelease ? 'Complete settle check' : isPmv ? 'Complete wobble check-up' : isDart ? 'Finish dart-site check' : 'Finish final toe check');
    const eyeCheck = bird.ailment === 'blind' ? 'Eyes clean and calm' : bird.ailment === 'partial_blind' ? 'Cloudy eye clean, no redness' : 'Eyes bright and round';
    const introLine = fc?.intro ?? 'Do the gentle final check: warm pink toes, clean beak, bright eyes, steady stance.';
    const body = `
      <div class="bench-outcome">
        <div class="outcome-emoji">${a.emoji}</div>
        <p class="outcome-message"><strong>${bird.name}</strong> finished the ${a.name} care timer. ${introLine}</p>
        <div class="bench-check-list">
          <span>✔ ${eyeCheck}</span>
          <span>✔ ${secondCheck}</span>
          <span>✔ Breathing calm and steady</span>
        </div>
        ${this.checkinFeedback ? `<div class="bench-feedback warn">${this.checkinFeedback}</div>` : ''}
        <button type="button" class="btn btn-primary btn-big" data-final-check>${finalLabel}</button>
      </div>`;
    this.frame(5, `Final check · ${bird.name}`, body);
    this.bind('[data-final-check]', () => this.finishFinalCheck());
  }

  private renderCheckResting(bird: Pigeon, remaining: string, stage: number, total: number): void {
    const a = AILMENTS[bird.ailment];
    const isWorms = bird.ailment === 'internal_worms';
    const stageLine = isWaterCourseAilment(bird.ailment) ? `<div class="rest-stage">${bird.ailment === 'respiratory_infection' || bird.ailment === 'respiratory_fluffed' ? 'Warmth + medicated-water course' : isWorms ? 'Anti-Worm Drops + treated-water course' : 'Medicated-water course'} · stage ${stage} of ${total}</div>` : '';
    const scrubLine = isWorms ? `<div class="med-chip">🧽 Tray scrub: ${bird.trayScrubbed ? '✅ logged' : 'scrub with diluted white vinegar at check-in'}</div>` : '';
    const unwrapLine = bird.readyToUnwrap ? '<div class="rest-stage ready">✂️ Ready to Unwrap! Tap Care Bench for the quick unwrap.</div>' : '';
    const medForRest = bird.medId ?? medForAilment(bird.ailment);
    const medLine = medForRest ? `<div class="med-chip">🧴 ${MEDS[medForRest].emoji} ${MEDS[medForRest].name} — ${bird.ailment === 'pmv_wobble' ? 'give with soft food during recovery.' : 'give at each timed dose.'}</div>` : '';
    const body = `
      <div class="bench-outcome">
        <div class="outcome-emoji">⏳</div>
        <p class="outcome-message"><strong>${bird.name}</strong> is resting comfortably. ${a.name} care timer: <strong>${remaining}</strong> left.</p>
        ${stageLine}
        ${scrubLine}
        ${unwrapLine}
        ${medLine}
        <p class="bench-copy small">Recovery timers tick even while the game is closed. Happiness, eggs and contagion pause while you are away.</p>
        ${this.checkinFeedback ? `<div class="bench-feedback warn">${this.checkinFeedback}</div>` : ''}
        <button type="button" class="btn btn-primary btn-big" data-bench-done>Back to the room</button>
      </div>`;
    this.frame(5, `Resting · ${bird.name}`, body);
    this.bind('[data-bench-done]', () => this.close('resting'));
  }

  private renderCankerCheckIn(bird: Pigeon): void {
    const stage = bird.treatmentStage;
    const isFluffed = bird.ailment === 'respiratory_infection' || bird.ailment === 'respiratory_fluffed';
    const isWorms = bird.ailment === 'internal_worms';
    const a = AILMENTS[bird.ailment];
    const dotCount = waterCourseStages(bird.ailment);
    const dots = Array.from({ length: dotCount }, (_, i) => `<span class="water-dot ${i < stage ? 'done' : i === stage ? 'active' : ''}">${isWorms ? '🌀' : isFluffed ? '🫧' : '💧'}</span>`).join('');
    const activeMedId = bird.activeMedId ?? bird.medId ?? medForAilment(bird.ailment);
    const body = `
      <div class="bench-outcome">
        <div class="outcome-emoji">${a.emoji}</div>
        <p class="outcome-message">${isFluffed ? 'Warm treated-water check-in' : isWorms ? 'Anti-Worm Drops + treated-water check-in' : 'Treated-water check-in'} for <strong>${esc(bird.name)}</strong>. ${isFluffed ? 'Keep the tote warm and quiet, refresh the clean treated water,' : isWorms ? 'Refresh the clean treated water bowl, scrub the tray with diluted white vinegar,' : 'Refresh the clean treated water bowl,'} then log this check-in.</p>
        <div class="water-dots">${dots}</div>
        ${activeMedId ? `<div class="med-chip">🧴 ${MEDS[activeMedId].emoji} ${MEDS[activeMedId].name} — mix one dose into fresh treated water now.</div>` : ''}
        ${isWorms ? `<div class="worm-scrub-box">
          <div class="med-chip">🧽 Vinegar tray scrub: ${bird.trayScrubbed ? '✅ logged — tray scrubbed with diluted white vinegar and rinsed.' : 'mandatory step — dilute white vinegar, used away from birds, then rinse.'}</div>
          ${bird.trayScrubbed ? '' : '<button type="button" class="btn btn-secondary btn-big" data-worm-scrub>🧽 Scrub tray with diluted white vinegar</button>'}
        </div>` : ''}
        <p class="bench-copy small">Isolate from shared bowls and keep the quarantine tote clean. Each stage needs a timed medicated-water dose.</p>
        ${this.checkinFeedback ? `<div class="bench-feedback warn">${esc(this.checkinFeedback)}</div>` : ''}
        <button type="button" class="btn btn-primary btn-big" data-canker-checkin>Give next dose + refresh water</button>
      </div>`;
    this.frame(5, `${isFluffed ? 'Warmth + treated-water' : isWorms ? 'Anti-Worm Drops + treated-water' : 'Treated-water'} check-in · ${esc(bird.name)}`, body);
    this.bind('[data-worm-scrub]', () => {
      const b = this.bird;
      if (!b) return;
      const res = this.store.scrubWormTray(b.id);
      if (!res.ok) return;
      this.sound('tickGood');
      this.deps.scene.burst('sparkle', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 6);
      const fresh = this.bird;
      if (fresh) this.renderCankerCheckIn(fresh);
    });
    this.bind('[data-canker-checkin]', () => {
      const b = this.bird;
      if (!b) return;
      const wasFluffed = b.ailment === 'respiratory_infection' || b.ailment === 'respiratory_fluffed';
      const wasAilment = b.ailment;
      const res = this.store.performCankerCheckIn(b.id);
      if (!res.ok) {
        this.checkinFeedback = res.error ?? res.message ?? 'Not ready yet.';
        const fresh = this.bird;
        if (fresh) this.renderCankerCheckIn(fresh);
        return;
      }
      this.checkinFeedback = '';
      if (res.cleared) {
        this.sound('tada');
        this.deps.scene.burst('confetti', BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 14);
        // v1.20 Care Bench acting: proud pose when the step-5 check-in clears the bird.
        this.deps.scene.benchProud();
        const clearName = wasFluffed ? 'Respiratory infection cleared!' : `${AILMENTS[wasAilment].shortName} cleared!`;
        const rewardLine = wasAilment === 'internal_worms'
          ? ` +${res.rp ?? BALANCE.WORMS.rp} RP earned${res.outbreakXp ? ` and +${res.outbreakXp} XP outbreak sanitation bonus` : ''}.`
          : '';
        this.renderMessage(clearName, `${esc(b.name)} finished the ${wasAilment === 'internal_worms' ? 'Anti-Worm Drops course and tray scrub' : 'water course'} and is no longer contagious. Health is back to 100%!${rewardLine}`, () => this.close('cleared'), '✨');
      } else {
        this.sound('tickGood');
        this.renderMessage('Check-in logged', res.message ?? 'Treated water refreshed. The next check-in timer has started.', () => this.close('checkin'), '💧');
      }
    });
  }

  private finishFinalCheck(): void {
    const b = this.bird;
    if (!b) return this.close('missing');
    const res = this.store.finalizeBirdCheckIn(b.id);
    if (!res.ok) {
      this.checkinFeedback = res.error ?? 'The final check is not ready.';
      this.startCheckIn();
      return;
    }
    this.destroyGame();
    const outcome = res.outcome;
    this.sound('tada');
    this.deps.scene.burst((outcome?.permanent ? 'hearts' : 'confetti'), BENCH_ANCHOR.x, BENCH_ANCHOR.y + 0.6, BENCH_ANCHOR.z, 16);
    // v1.20 Care Bench acting: proud pose on the step-5 outcome, including a finished splint or unwrap.
    this.deps.scene.benchProud();
    const extra = outcome?.permanent
      ? `<p class="bench-copy small">🏡 This gentle survivor is a <strong>Sanctuary Resident</strong> forever. The Release button stays hidden.</p>`
      : `<p class="bench-copy small">🕊️ Health is back to 100%! When you are ready, open this bird’s card and choose <strong>Release</strong> for a joyful fly-off and a reward draw.</p>`;
    const body = `
      <div class="bench-outcome">
        <div class="outcome-emoji">${outcome?.permanent ? '🏡' : '🕊️'}</div>
        <h3 class="outcome-label">${outcome?.label ?? 'Final check complete'}</h3>
        <p class="outcome-message">${outcome?.message ?? ''}</p>
        ${extra}
        <button type="button" class="btn btn-primary btn-big" data-bench-done>Back to the room</button>
      </div>`;
    this.frame(5, `Outcome · ${b.name}`, body);
    this.bind('[data-bench-done]', () => this.close('outcome'));
  }

  // ---- Lifecycle -------------------------------------------------------------------------

  close(reason: string): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.destroyGame();
    this.clearTimers();
    this.deps.scene.setBenchBird(null);
    this.deps.scene.setScaleDisplay(null, '');
    this.root.innerHTML = '';
    this.deps.onClose(reason);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.destroyGame();
    this.clearTimers();
    this.deps.scene.setBenchBird(null);
    this.deps.scene.setScaleDisplay(null, '');
    this.root.innerHTML = '';
  }
}
