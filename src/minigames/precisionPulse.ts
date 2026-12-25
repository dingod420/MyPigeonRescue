import { CalmMeter, bindTapButton, clientToSvg, frameDt, svgUnitPx, type MistakeKind } from './calm';

export type PrecisionPulseVariant = 'canker' | 'fluffed' | 'wobble' | 'generic' | 'coccidiosis' | 'sour_crop' | 'feather_mites' | 'worms';

export interface PrecisionPulseOptions {
  weightGrams: number;
  variant?: PrecisionPulseVariant;
  bolster?: boolean;
  reducedMotion?: boolean;
  onMistake?: (kind: MistakeKind) => void;
  onSound?: (name: string) => void;
  onComplete: () => void;
}

const NS = 'http://www.w3.org/2000/svg';

/** v1.4: own copy for the three Med Cabinet cases so they never say "swallow" by mistake. */
interface SpecialCopy {
  title: string;
  sub: string;
  note: string;
  fillStep: string;
  doseOk: string;
  overfill: string;
  low: string;
  pulseStep: string;
  pulseHelp: string;
  btn: string;
  marker: string;
  startHint: string;
  partial: (left: number) => string;
  finish: string;
}

function specialPulseCopy(variant: PrecisionPulseVariant, weightGrams: number, targetCenter: number): SpecialCopy | null {
  const g = Math.round(weightGrams);
  const pct = Math.round(targetCenter * 100);
  if (variant === 'coccidiosis') {
    return {
      title: 'Medicated water dose & sip timing',
      sub: `Measured for a <strong>${g} g</strong> bird. Fill the dropper to the green target, then tap on each green sip window.`,
      note: `💧 Medicated drinking water · weight ${g} g sets the target at <strong>${pct}%</strong>`,
      fillStep: 'Step 1 · Weight-set dose',
      doseOk: 'Dose measured right! Now tap “Sip” on each green pulse.',
      overfill: 'Over-filled! Too much at once upsets the gut. Reset the dropper and stop in the green band.',
      low: 'Too low — we want the exact weight-set target. Fill a little more, then give the dose.',
      pulseStep: 'Step 2 · Sip rhythm',
      pulseHelp: 'Tap <strong>Sip</strong> when the pulse crosses the green window.',
      btn: 'Sip',
      marker: '💧',
      startHint: 'Steady and calm. Tap on the green sip window three times.',
      partial: (left) => `Nice sip! ${left} to go.`,
      finish: 'Three steady sips! The medicated water is in and the gut is settling.',
    };
  }
  if (variant === 'sour_crop') {
    return {
      title: 'Crop-settling drops & gentle sip timing',
      sub: `Measured for a <strong>${g} g</strong> bird. Fill to the green target, then tap on each green sip window.`,
      note: `🌾 Soft crop dose · weight ${g} g sets the target at <strong>${pct}%</strong>`,
      fillStep: 'Step 1 · Weight-set dose',
      doseOk: 'Dose measured right! Now tap “Gentle sip” on each green pulse.',
      overfill: 'Over-filled! Too much at once is hard on a sour crop. Reset the dropper and stop in the green band.',
      low: 'Too low — we want the exact weight-set target. Fill a little more, then give the dose.',
      pulseStep: 'Step 2 · Gentle sip rhythm',
      pulseHelp: 'Tap <strong>Gentle sip</strong> when the pulse crosses the green window.',
      btn: 'Gentle sip',
      marker: '🌾',
      startHint: 'Soft and easy. Tap on the green sip window three times.',
      partial: (left) => `Easy does it! ${left} to go.`,
      finish: 'Three gentle sips! The crop is soft and settled.',
    };
  }
  if (variant === 'feather_mites') {
    return {
      title: 'Fine mist & calm puff timing',
      sub: `Measured for a <strong>${g} g</strong> bird. Fill the mister to the green target, then tap on each green mist window.`,
      note: `💨 Fine mist dose · weight ${g} g sets the target at <strong>${pct}%</strong>`,
      fillStep: 'Step 1 · Fill the mister',
      doseOk: 'Mister measured right! Now tap “Mist puff” on each green pulse.',
      overfill: 'Too much spray! A soaked bird gets chilled. Reset the mister and stop in the green band.',
      low: 'Too little — we want the exact weight-set target. Fill a little more, then give the mist.',
      pulseStep: 'Step 2 · Mist puffs',
      pulseHelp: 'Tap <strong>Mist puff</strong> when the pulse crosses the green window.',
      btn: 'Mist puff',
      marker: '💨',
      startHint: 'Slow and calm. Tap on the green mist window three times.',
      partial: (left) => `Soft mist! ${left} to go.`,
      finish: 'Three soft mist puffs! Feathers are treated and the bird is calm.',
    };
  }
  if (variant === 'worms') {
    return {
      title: 'Gentle oral dropper & sip timing',
      sub: `Measured for a <strong>${g} g</strong> bird. Fill the dropper to the green target, then tap on each green sip window.`,
      note: `🌀 Gentle oral drops · weight ${g} g sets the target at <strong>${pct}%</strong>`,
      fillStep: 'Step 1 · Weight-set dropper',
      doseOk: 'Dose measured right! Now tap “Gentle sip” on each green pulse.',
      overfill: 'Over-filled! Too much at once upsets a light tummy. Reset the dropper and stop in the green band.',
      low: 'Too low — we want the exact weight-set target. Fill a little more, then give the dose.',
      pulseStep: 'Step 2 · Gentle sip rhythm',
      pulseHelp: 'Tap <strong>Gentle sip</strong> when the pulse crosses the green window.',
      btn: 'Gentle sip',
      marker: '🌀',
      startHint: 'Slow and gentle. Tap on the green sip window three times.',
      partial: (left) => `Nice sip! ${left} to go.`,
      finish: 'Three gentle sips! The first Anti-Worm dose is in. Next: refresh the treated water and scrub the tray.',
    };
  }
  return null;
}

/** Exposed for tests: the finish line shown when the three pulses are complete. */
export function pulseFinishText(variant: PrecisionPulseVariant): string | null {
  return specialPulseCopy(variant, 320, 0.5)?.finish ?? null;
}

/** v1.6: tap-to-fill step. One tap adds 5%, so touch screens never need a press-and-hold. */
const TAP_FILL_STEP = 0.05;
const TAP_FILL_STEP_PCT = Math.round(TAP_FILL_STEP * 100);

/** Template 3: scale-weighted fill + swallow timing. Powers Canker swab, weight-set dropper fill and swallow pulses. */
export class PrecisionPulseGame {
  private root: HTMLElement;
  private opts: PrecisionPulseOptions;
  private calm: CalmMeter;
  private raf = 0;
  private running = true;
  private step: 'swab' | 'fill' | 'pulse' = 'swab';
  private stageEl: HTMLElement;
  private hint: HTMLElement;
  private stepEl: HTMLElement;
  private plaqueSpots: Array<{ x: number; y: number; r: number; done: boolean; el: SVGCircleElement | null }> = [];
  private fill = 0;
  private trackPhase = Math.random() * 0.5;
  private pulseHits = 0;
  private lastMistakeAt = 0;
  /** v1.6: the swab step waits for the finger to lift before it swaps to the fill step. */
  private swabPointerDown = false;
  private swabDone = false;
  private pulseMarker: HTMLElement | null = null;
  private pulseTrack: HTMLElement | null = null;
  private pulseInZone: boolean | null = null;
  private readonly variant: PrecisionPulseVariant;
  private readonly special: SpecialCopy | null;
  private readonly targetCenter: number;
  private readonly targetHalf: number;
  private readonly zoneCenter: number;
  private readonly zoneHalf: number;

  constructor(root: HTMLElement, opts: PrecisionPulseOptions) {
    this.root = root;
    this.opts = opts;
    this.variant = opts.variant ?? 'canker';
    this.calm = new CalmMeter({ bolster: opts.bolster });
    // Scale-weighted green target: heavier bird -> higher target. Fluffed uses a fixed warmth dial target.
    const t = Math.max(0, Math.min(1, (opts.weightGrams - 280) / 140));
    this.targetCenter = this.variant === 'fluffed' ? 0.56 : 0.3 + t * 0.42;
    this.targetHalf = this.variant === 'fluffed' ? 0.085 : 0.058;
    this.zoneCenter = 0.64;
    this.zoneHalf = this.variant === 'wobble' ? 0.13 : this.variant === 'fluffed' ? 0.12 : 0.105;
    this.special = specialPulseCopy(this.variant, opts.weightGrams, this.targetCenter);
    const head = this.special
      ? { title: this.special.title, step: this.special.fillStep, sub: this.special.sub, note: this.special.note }
      : this.variant === 'fluffed'
      ? { title: 'Tote warmth dial & calm breaths', step: 'Step 1 · Warmth dial', sub: 'Tuck the fluffed bird into a padded recovery tote. Warm the dial into the green zone, never above it, then breathe slowly with the bird.', note: '🌡️ Green zone: <strong>48–65%</strong> warmth' }
      : this.variant === 'wobble'
        ? { title: 'Towel bumpers & hand-feeding rhythm', step: 'Step 1 · Towel bumpers', sub: 'Line a padded box with rolled towel bumpers so the wobbly bird feels safe, then feed slowly on a calm rhythm.', note: '🧻 Padded box, soft bumpers, slow hands' }
        : { title: 'Swab, weight-set dropper & swallow timing', step: 'Step 1 · Soft swab', sub: `Measured for a <strong>${Math.round(opts.weightGrams)} g</strong> bird. Never rush a dose — fill to the green target, then tap on the swallow pulse.`, note: `⚖️ Weight ${Math.round(opts.weightGrams)} g sets the dropper target at <strong>${Math.round(this.targetCenter * 100)}%</strong>` };
    root.innerHTML = `
      <div class="mg-wrap mg-pulse pp-${this.variant}">
        <div class="mg-head"><strong>${head.title}</strong><span class="mg-progress" data-pp-step>${head.step}</span></div>
        <div class="mg-sub">${head.sub}</div>
        <div class="pp-scale-note">${head.note}</div>
        ${this.calm.markup()}
        <div class="mg-stage pp-stage" data-pp-stage></div>
        <div class="mg-hint" data-pp-hint></div>
      </div>`;
    this.stageEl = root.querySelector('[data-pp-stage]')!;
    this.hint = root.querySelector('[data-pp-hint]')!;
    this.stepEl = root.querySelector('[data-pp-step]')!;
    this.calm.bind(root);
    if (this.variant === 'fluffed') this.buildWarmthDial();
    else if (this.variant === 'wobble') this.buildBumpers();
    else if (this.special) this.buildFill(); // v1.4: skip the beak-swab step for these three cases
    else this.buildSwab();
    let lastT = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      // v1.6 fix: use real frame time (clamped) so the fill speed is the same on 60 Hz, 90 Hz and 120 Hz screens.
      const dt = frameDt(now, lastT);
      lastT = now;
      this.calm.tick(dt, now);
      this.calm.render(root);
      if (this.step === 'pulse') this.renderPulse(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private setHint(t: string): void {
    this.hint.textContent = t;
  }

  private sound(name: string): void {
    this.opts.onSound?.(name);
  }

  private mistake(kind: MistakeKind): void {
    const now = performance.now();
    if (now - this.lastMistakeAt < 600) return;
    this.lastMistakeAt = now;
    this.calm.startle();
    this.sound('penalty');
    this.opts.onMistake?.(kind);
  }

  // ---- Step 1: soft swab ----
  private buildSwab(): void {
    this.step = 'swab';
    this.swabPointerDown = false;
    this.swabDone = false;
    this.stepEl.textContent = 'Step 1 · Soft swab';
    this.stageEl.innerHTML = `<svg class="mg-svg pp-beak" viewBox="0 0 320 190" role="img" aria-label="Open pigeon beak with plaque spots"></svg>`;
    const svg = this.stageEl.querySelector('svg')!;
    const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: SVGElement = svg): SVGElementTagNameMap[K] => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      parent.appendChild(n);
      return n;
    };
    el('rect', { x: 0, y: 0, width: 320, height: 190, rx: 16, fill: '#fff4e4' });
    // Head and open beak (cartoon, gentle)
    el('ellipse', { cx: 104, cy: 96, rx: 70, ry: 68, fill: '#8ca0b8' });
    el('ellipse', { cx: 92, cy: 86, rx: 48, ry: 46, fill: '#a9b9cd' });
    el('circle', { cx: 122, cy: 72, r: 12, fill: '#fff' });
    el('circle', { cx: 124, cy: 73, r: 6.5, fill: '#3a3a44' });
    el('circle', { cx: 126, cy: 71, r: 2, fill: '#fff' });
    // Swollen cheek
    el('circle', { cx: 146, cy: 112, r: 22, fill: 'rgba(255,120,130,0.45)' });
    // Upper and lower beak (open)
    el('path', { d: 'M 150 92 L 274 70 C 286 80, 280 98, 262 102 L 154 112 Z', fill: '#f6b6a8', stroke: '#7a4a40', 'stroke-width': 3, 'stroke-linejoin': 'round' });
    el('path', { d: 'M 150 116 L 250 138 C 254 154, 240 164, 228 158 L 148 136 Z', fill: '#f3b7a8', stroke: '#7a4a40', 'stroke-width': 3, 'stroke-linejoin': 'round' });
    // Mouth interior
    el('path', { d: 'M 154 110 L 264 100 C 256 124, 232 138, 156 132 Z', fill: '#c85a66' });
    el('path', { d: 'M 160 126 C 200 138, 236 126, 254 112 C 244 134, 208 144, 162 136 Z', fill: '#ff9aa6' });
    // Yellow plaque spots (to swab)
    const spots: Array<[number, number, number]> = [[184, 112, 15], [214, 108, 14], [242, 101, 13]];
    this.plaqueSpots = spots.map(([x, y, r]) => {
      el('circle', { cx: x, cy: y, r: r * 2.2, fill: 'rgba(255,226,122,0.25)' });
      const c = el('circle', { cx: x, cy: y, r, fill: '#ffe27a', stroke: '#c79a2a', 'stroke-width': 3 });
      return { x, y, r: r * 2.1, done: false, el: c };
    });
    el('text', { x: 160, y: 180, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#7a5b45' }).textContent = 'Tap each yellow plaque spot to swab softly';
    const toSvg = (e: PointerEvent): { x: number; y: number } => clientToSvg(svg, e.clientX, e.clientY, 320, 190);
    svg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // v1.6 touch fix: one finger only, and a finger-sized hit radius on short or landscape screens.
      if (this.step !== 'swab' || !this.running || !e.isPrimary) return;
      this.swabPointerDown = true;
      try { svg.setPointerCapture(e.pointerId); } catch { /* noop */ }
      const p = toSvg(e);
      const minR = 26 / svgUnitPx(svg, 320, 190);
      let best: (typeof this.plaqueSpots)[number] | null = null;
      let bd = Infinity;
      for (const s of this.plaqueSpots) {
        if (s.done) continue;
        const d = Math.hypot(s.x - p.x, s.y - p.y);
        if (d <= Math.max(s.r, minR) && d < bd) { best = s; bd = d; }
      }
      if (best) {
        best.done = true;
        if (best.el) {
          best.el.style.transition = 'opacity 260ms ease, transform 260ms ease';
          best.el.style.opacity = '0.12';
        }
        this.sound('wipe');
        if (this.plaqueSpots.every((s) => s.done)) {
          this.swabDone = true;
          this.setHint('Soft swab done. Now tap to fill the dropper to the green target set by the bird’s weight.');
          this.maybeSwapToFill();
        } else {
          this.setHint('Nice and gentle. Swab the remaining yellow spots.');
        }
      } else {
        // Tapping the throat or outside is harmless; just guidance.
        const px = p.x;
        if (px > 140 && px < 280) this.setHint('Aim for the yellow plaque spots. Soft, small circles.');
      }
    });
    const release = (): void => {
      this.swabPointerDown = false;
      this.maybeSwapToFill();
    };
    svg.addEventListener('pointerup', release);
    svg.addEventListener('pointercancel', release);
    this.setHint('The bird’s cheeks are puffed. Swab each yellow plaque spot softly.');
  }

  /** v1.6: swap to the fill step only after the finger lifts, so the last swab tap's click never lands on the new buttons. */
  private maybeSwapToFill(): void {
    if (!this.swabDone || this.swabPointerDown || this.step !== 'swab') return;
    this.swabDone = false;
    window.setTimeout(() => {
      if (this.running && this.step === 'swab') this.buildFill();
    }, 420);
  }

  // ---- Step 2: weight-set dropper fill ----
  private buildFill(): void {
    this.step = 'fill';
    this.fill = 0;
    this.stepEl.textContent = this.special ? this.special.fillStep : 'Step 2 · Weight-set fill';
    const low = Math.round((this.targetCenter - this.targetHalf) * 100);
    const high = Math.round((this.targetCenter + this.targetHalf) * 100);
    const target = Math.round(this.targetCenter * 100);
    this.stageEl.innerHTML = `
      <div class="pp-fill-wrap">
        <div class="pp-dropper" aria-hidden="true">
          <div class="dropper-top"></div>
          <div class="dropper-tube"><div class="dropper-liquid" data-pp-liquid></div>
            <div class="dropper-target" style="bottom:${low}%;height:${high - low}%"></div>
          </div>
        </div>
        <div class="pp-fill-side">
          <div class="pp-target-label">Green target: <strong>${low}–${high}%</strong><br><span>Set by weight: ${Math.round(this.opts.weightGrams)} g → aim for ${target}%</span></div>
          <div class="pp-fill-bar"><div class="pp-target-band" style="left:${low}%;width:${high - low}%"></div><div class="pp-fill-value" data-pp-fillbar></div></div>
          <div class="pp-fill-readout" data-pp-readout>0%</div>
          <div class="pp-fill-actions">
            <button type="button" class="btn btn-primary pp-tap" data-pp-tap>Tap to fill<small>+${TAP_FILL_STEP_PCT}%</small></button>
            <button type="button" class="btn btn-secondary" data-pp-give>Give dose</button>
          </div>
          <button type="button" class="btn btn-ghost btn-small" data-pp-reset>Reset dropper</button>
        </div>
      </div>`;
    // v1.6: tap buttons ignore late clicks carried over from the previous step (see bindTapButton).
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-tap]')!, () => this.addTapFill());
    // Tapping the bar also sets the level directly for accessibility
    const bar = this.stageEl.querySelector<HTMLElement>('.pp-fill-bar')!;
    bar.addEventListener('pointerdown', (e) => {
      if (this.step !== 'fill') return;
      const r = bar.getBoundingClientRect();
      this.fill = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      this.renderFill();
    });
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-give]')!, () => this.giveDose());
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-reset]')!, () => { this.fill = 0; this.renderFill(); });
    this.renderFill();
    this.setHint(`Watch the bar, not the clock. Tap to fill: each tap adds ${TAP_FILL_STEP_PCT}%. Stop inside the green band, then give the dose.`);
  }

  /** v1.6: one tap adds a fixed step of fill. No press-and-hold needed on touch screens. */
  private addTapFill(): void {
    if (this.step !== 'fill') return;
    this.fill = Math.min(1, Math.round((this.fill + TAP_FILL_STEP) * 100) / 100);
    this.sound('click');
    this.renderFill();
  }

  private renderFill(): void {
    const pct = Math.round(this.fill * 100);
    const bar = this.stageEl.querySelector<HTMLElement>('[data-pp-fillbar]');
    if (bar) {
      bar.style.width = `${pct}%`;
      const inTarget = Math.abs(this.fill - this.targetCenter) <= this.targetHalf;
      bar.style.background = inTarget ? 'linear-gradient(90deg,#7ed3b2,#3fb89c)' : this.fill > this.targetCenter + this.targetHalf ? '#ff8066' : '#ffd166';
    }
    const liquid = this.stageEl.querySelector<HTMLElement>('[data-pp-liquid]');
    if (liquid) {
      liquid.style.height = `${pct}%`;
      liquid.style.background = this.fill > this.targetCenter + this.targetHalf ? '#ff9f8c' : '#7cc7b2';
    }
    const read = this.stageEl.querySelector<HTMLElement>('[data-pp-readout]');
    if (read) {
      read.textContent = `${pct}%`;
      const inTarget = Math.abs(this.fill - this.targetCenter) <= this.targetHalf;
      read.style.color = inTarget ? '#2f9789' : this.fill > this.targetCenter + this.targetHalf ? '#d9533f' : '#9a7a35';
    }
  }

  private giveDose(): void {
    if (this.step !== 'fill') return;
    const diff = this.fill - this.targetCenter;
    if (Math.abs(diff) <= this.targetHalf) {
      this.sound('tickGood');
      this.setHint(this.special
        ? this.special.doseOk
        : this.variant === 'fluffed'
          ? 'Cozy and warm! Now tap the calm-breath button as each slow pulse crosses the green window.'
          : 'Dose measured right for this bird’s weight! Now tap the swallow button on each pulse.');
      window.setTimeout(() => {
        if (this.running && this.step === 'fill') this.buildPulse();
      }, 380);
      return;
    }
    if (diff > 0) {
      this.mistake(this.variant === 'fluffed' ? 'pulseOverfill' : 'pulseOverfill');
      this.setHint(this.special
        ? this.special.overfill
        : this.variant === 'fluffed'
          ? 'Too hot! A tote that is too warm adds stress. Reset the dial and stop in the green zone.'
          : 'Over-filled! Too much at once makes the bird cough and lose Calm. Reset the dropper and stop in the green band.');
    } else {
      this.mistake('pulseRush');
      this.setHint(this.special
        ? this.special.low
        : this.variant === 'fluffed'
          ? 'Too cool — the bird is still chilled. Warm the dial a little more, then set it.'
          : 'Too low — we want the exact weight-set target. Fill a little more, then give the dose.');
    }
    this.fill = 0;
    this.renderFill();
  }

  // ---- Step 2 (fluffed): tote warmth dial (reuses the fill gauge as a safe-zone dial) ----
  private buildWarmthDial(): void {
    this.step = 'fill';
    this.fill = 0;
    this.stepEl.textContent = 'Step 2 · Warmth dial';
    const low = Math.round((this.targetCenter - this.targetHalf) * 100);
    const high = Math.round((this.targetCenter + this.targetHalf) * 100);
    const target = Math.round(this.targetCenter * 100);
    this.stageEl.innerHTML = `
      <div class="pp-fill-wrap">
        <div class="pp-dropper" aria-hidden="true">
          <div class="dropper-top"></div>
          <div class="dropper-tube pp-dial-tube"><div class="dropper-liquid pp-warm-liquid" data-pp-liquid></div>
            <div class="dropper-target" style="bottom:${low}%;height:${high - low}%"></div>
          </div>
        </div>
        <div class="pp-fill-side">
          <div class="pp-target-label">🌡️ Cozy green zone: <strong>${low}–${high}%</strong><br><span>Padded tote warmth — aim for ${target}%</span></div>
          <div class="pp-fill-bar pp-dial-bar"><div class="pp-target-band" style="left:${low}%;width:${high - low}%"></div><div class="pp-fill-value" data-pp-fillbar></div></div>
          <div class="pp-fill-readout" data-pp-readout>0%</div>
          <div class="pp-fill-actions">
            <button type="button" class="btn btn-primary pp-tap" data-pp-tap>Tap to warm<small>+${TAP_FILL_STEP_PCT}%</small></button>
            <button type="button" class="btn btn-secondary" data-pp-give>Set warmth</button>
          </div>
          <button type="button" class="btn btn-ghost btn-small" data-pp-reset>Reset dial</button>
        </div>
      </div>`;
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-tap]')!, () => this.addTapFill());
    const bar = this.stageEl.querySelector<HTMLElement>('.pp-fill-bar')!;
    bar.addEventListener('pointerdown', (e) => {
      if (this.step !== 'fill') return;
      const r = bar.getBoundingClientRect();
      this.fill = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      this.renderFill();
    });
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-give]')!, () => this.giveDose());
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-reset]')!, () => { this.fill = 0; this.renderFill(); });
    this.renderFill();
    this.setHint(`Tap to warm the tote: each tap adds ${TAP_FILL_STEP_PCT}%. Stop in the green zone — too hot is as bad as too cold.`);
  }

  // ---- Step 1 (wobble): tuck three rolled towel bumpers ----
  private buildBumpers(): void {
    this.step = 'fill';
    this.stepEl.textContent = 'Step 2 · Rolled towel bumpers';
    const spots: Array<{ id: number; x: number; y: number; label: string }> = [
      { id: 0, x: 30, y: 58, label: 'Left bumper' },
      { id: 1, x: 70, y: 58, label: 'Right bumper' },
      { id: 2, x: 50, y: 22, label: 'Top bumper' },
    ];
    this.stageEl.innerHTML = `
      <div class="pp-bumpers">
        <div class="pp-bumper-box">
          <div class="pp-bumper-bird">🐦</div>
          ${spots.map((sp) => `<button type="button" class="pp-bumper" data-pp-bumper="${sp.id}" style="left:${sp.x}%;top:${sp.y}%" aria-label="${sp.label}">🧻</button>`).join('')}
        </div>
        <div class="pp-bumper-note">Tap each rolled towel to tuck it around the wobbly bird. <span data-pp-bumper-count>0 / 3</span></div>
      </div>`;
    let tucked = 0;
    this.stageEl.querySelectorAll<HTMLButtonElement>('[data-pp-bumper]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (btn.disabled || this.step !== 'fill') return;
        btn.disabled = true;
        btn.classList.add('tucked');
        tucked += 1;
        this.sound('wipe');
        const count = this.stageEl.querySelector<HTMLElement>('[data-pp-bumper-count]');
        if (count) count.textContent = `${tucked} / 3`;
        if (tucked >= 3) {
          this.setHint('Soft bumpers tucked! Now feed slowly: tap when the pulse crosses the green window.');
          window.setTimeout(() => { if (this.running && this.step === 'fill') this.buildPulse(); }, 420);
        } else {
          this.setHint('Lovely. Tuck the other rolled towels so the bird cannot tip over.');
        }
      });
    });
    this.setHint('Line the padded box with rolled towel bumpers. Tap each towel to tuck it in.');
  }

  // ---- Step 3: swallow pulse timing ----
  private buildPulse(): void {
    this.step = 'pulse';
    this.pulseHits = 0;
    const isFluffed = this.variant === 'fluffed';
    const isWobble = this.variant === 'wobble';
    this.stepEl.textContent = this.special ? this.special.pulseStep : isFluffed ? 'Step 3 · Calm breaths' : isWobble ? 'Step 3 · Slow hand-feeding' : 'Step 3 · Swallow pulses';
    const zoneCenter = this.zoneCenter;
    const zoneHalf = this.zoneHalf;
    const pulseTitle = this.special
      ? this.special.pulseHelp
      : isFluffed
        ? 'Tap <strong>Calm breath</strong> as each slow breath crosses the green window.'
        : isWobble
          ? 'Tap <strong>Feed gently</strong> as each slow hand-feeding pulse crosses the green window.'
          : 'Tap <strong>Swallow</strong> when the pulse crosses the green window.';
    const marker = this.special ? this.special.marker : isFluffed ? '🫧' : isWobble ? '🌾' : '💧';
    const btnLabel = this.special ? this.special.btn : isFluffed ? 'Calm breath' : isWobble ? 'Feed gently' : 'Swallow';
    this.stageEl.innerHTML = `
      <div class="pp-pulse-wrap">
        <div class="pp-pulse-title">${pulseTitle} <span data-pp-hits>0 / 3</span></div>
        <div class="pp-pulse-track" data-pp-track>
          <div class="pp-pulse-zone" style="left:${(zoneCenter - zoneHalf) * 100}%;width:${zoneHalf * 2 * 100}%"></div>
          <div class="pp-pulse-marker" data-pp-marker>${marker}</div>
        </div>
        <div class="pp-pulse-dots"><span data-pp-dot="0">●</span><span data-pp-dot="1">●</span><span data-pp-dot="2">●</span></div>
        <button type="button" class="btn btn-primary btn-big" data-pp-swallow>${btnLabel}</button>
      </div>`;
    bindTapButton(this.stageEl.querySelector<HTMLElement>('[data-pp-swallow]')!, () => this.swallowTap());
    this.pulseTrack = this.stageEl.querySelector<HTMLElement>('[data-pp-track]');
    this.pulseMarker = this.stageEl.querySelector<HTMLElement>('[data-pp-marker]');
    this.pulseInZone = null;
    this.pulseTrack!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.swallowTap();
    });
    this.setHint(this.special ? this.special.startHint : isFluffed ? 'Slow and cozy. Tap on the green window three times.' : isWobble ? 'Slow hands, calm voice. Feed gently on the green window three times.' : 'Steady and calm. Tap on the green swallow window three times.');
    this.renderPulse(performance.now());
  }

  private pulsePos(nowMs: number): number {
    const slow = this.variant === 'wobble' || this.variant === 'fluffed';
    const period = slow ? (this.opts.reducedMotion ? 3.4 : 2.7) : (this.opts.reducedMotion ? 2.6 : 1.75);
    const t = ((nowMs / 1000 + this.trackPhase) % period) / period;
    const tri = t < 0.5 ? t * 2 : 2 - t * 2;
    return 0.05 + tri * 0.9;
  }

  private renderPulse(nowMs: number): void {
    const pos = this.pulsePos(nowMs);
    const marker = this.pulseMarker;
    if (marker) {
      // v1.8: move the pulse marker with transform (GPU) instead of animating `left` (layout) each frame.
      marker.style.setProperty('--pp-x', `${Math.round(pos * (this.pulseTrack?.clientWidth ?? 0))}px`);
      const inZone = Math.abs(pos - this.zoneCenter) <= this.zoneHalf;
      if (inZone !== this.pulseInZone) {
        this.pulseInZone = inZone;
        marker.classList.toggle('in-zone', inZone);
      }
    }
  }

  private swallowTap(): void {
    if (this.step !== 'pulse' || !this.running) return;
    const pos = this.pulsePos(performance.now());
    if (Math.abs(pos - this.zoneCenter) <= this.zoneHalf) {
      this.pulseHits += 1;
      this.sound('tickGood');
      const hits = this.stageEl.querySelector<HTMLElement>('[data-pp-hits]');
      if (hits) hits.textContent = `${Math.min(3, this.pulseHits)} / 3`;
      for (let i = 0; i < 3; i++) {
        const dot = this.stageEl.querySelector<HTMLElement>(`[data-pp-dot="${i}"]`);
        if (dot) dot.classList.toggle('done', i < this.pulseHits);
      }
      if (this.pulseHits >= 3) {
        this.setHint(this.special ? this.special.finish : this.variant === 'fluffed' ? 'Three slow breaths. The bird is warm, calm and resting.' : this.variant === 'wobble' ? 'Three gentle hand-feeds. Slow, steady and safe.' : 'Three smooth swallows! Gentle, measured and calm.');
        this.sound('success');
        this.running = false;
        window.setTimeout(() => this.opts.onComplete(), 420);
      } else {
        this.setHint(this.special ? this.special.partial(3 - this.pulseHits) : `Nice swallow! ${3 - this.pulseHits} to go.`);
      }
    } else {
      this.mistake('pulseRush');
      this.setHint('Too rushed — a pulse was missed. Wait for the droplet to reach the green window.');
    }
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.root.innerHTML = '';
  }
}
