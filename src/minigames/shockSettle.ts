import { bindTapButton } from './calm';
import { CaseTimers, MistakeGate, type CaseGameOptions } from './caseTypes';

/** Green band for the lamp dimmer (percent). Dim enough to calm a shocked bird, not pitch dark. */
export const SHOCK_LAMP_BAND = { min: 25, max: 45 };
/** Quiet gap between slow breath taps (button re-arms after this). */
export const SHOCK_BREATH_GAP_MS = 340;
const BREATHS = 4;
const OINTMENT_CELLS = 8;

/**
 * v1.38: Hawk Attack mini-game (near miss: shock, torn feathers, shallow scratches only).
 * 1) Dim the lamp into the green band and lock it -> 2) 4 slow breath taps -> 3) dab Care Ointment on 8 spots.
 */
export class ShockSettleGame {
  private root: HTMLElement;
  private opts: CaseGameOptions;
  private timers = new CaseTimers();
  private gate = new MistakeGate();
  private stage: 'lamp' | 'breath' | 'ointment' | 'done' = 'lamp';
  private breaths = 0;
  private ointmentDone = 0;
  private destroyed = false;

  constructor(root: HTMLElement, opts: CaseGameOptions) {
    this.root = root;
    this.opts = opts;
    root.innerHTML = '<div class="bench-outcome case-game shock-settle"></div>';
    this.renderLamp();
  }

  destroy(): void {
    this.destroyed = true;
    this.timers.destroy();
  }

  private box(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.case-game')!;
  }

  private renderLamp(): void {
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🦅</div>
      <p class="bench-copy">A hawk near miss leaves the bird in shock. <strong>Dim the lamp into the green band</strong>, then lock it. Soft, dim light helps the bird calm.</p>
      <div class="shock-lamp">
        <label class="shock-lamp-label" for="shock-lamp-range">Lamp brightness</label>
        <input id="shock-lamp-range" class="shock-lamp-range" data-shock-lamp type="range" min="0" max="100" step="1" value="95" />
        <div class="shock-lamp-track" aria-hidden="true">
          <span class="shock-lamp-band" style="left:${SHOCK_LAMP_BAND.min}%;width:${SHOCK_LAMP_BAND.max - SHOCK_LAMP_BAND.min}%"></span>
          <i class="shock-lamp-pin" data-shock-pin></i>
        </div>
        <div class="shock-lamp-legend" aria-hidden="true"><span>Off</span><span class="shock-lamp-good">green band = dim &amp; calm</span><span>Bright</span></div>
      </div>
      <button type="button" class="btn btn-primary btn-big" data-shock-lock>Lock the light</button>
      <div class="case-msg" data-shock-msg role="status" aria-live="polite">The lamp is too bright. Slide it down.</div>`;
    const input = box.querySelector<HTMLInputElement>('[data-shock-lamp]')!;
    const pin = box.querySelector<HTMLElement>('[data-shock-pin]')!;
    const msg = box.querySelector<HTMLElement>('[data-shock-msg]')!;
    const lockBtn = box.querySelector<HTMLButtonElement>('[data-shock-lock]')!;
    const track = box.querySelector<HTMLElement>('.shock-lamp-track')!;
    const sync = (): void => {
      const v = Number(input.value);
      pin.style.left = `${v}%`;
      track.classList.toggle('in-band', v >= SHOCK_LAMP_BAND.min && v <= SHOCK_LAMP_BAND.max);
      if (this.stage !== 'lamp') return;
      msg.textContent = v >= SHOCK_LAMP_BAND.min && v <= SHOCK_LAMP_BAND.max
        ? 'Soft and dim — this looks calm. Lock it in.'
        : v < SHOCK_LAMP_BAND.min ? 'A little too dark. Raise it into the green band.' : 'Too bright — bring the lamp down into the green band.';
    };
    input.addEventListener('input', sync);
    sync();
    bindTapButton(lockBtn, () => {
      if (this.destroyed || this.stage !== 'lamp') return;
      const v = Number(input.value);
      if (v < SHOCK_LAMP_BAND.min || v > SHOCK_LAMP_BAND.max) {
        if (this.gate.allow()) this.opts.onMistake?.('shockStartle');
        msg.textContent = v > SHOCK_LAMP_BAND.max
          ? 'Too bright — a shocked bird needs soft, dim light. Slide into the green band first.'
          : 'Too dark — slide up into the green band first.';
        return;
      }
      input.disabled = true;
      lockBtn.disabled = true;
      this.opts.onSound?.('tickGood');
      msg.textContent = 'Light locked, dim and calm.';
      this.stage = 'breath';
      this.timers.after(600, () => this.renderBreath());
    });
  }

  private renderBreath(): void {
    if (this.destroyed) return;
    this.breaths = 0;
    const box = this.box();
    const dots = Array.from({ length: BREATHS }, (_, i) => `<span class="case-breath-dot" data-breath="${i}"></span>`).join('');
    box.innerHTML = `
      <div class="outcome-emoji">🧘</div>
      <p class="bench-copy">Drape a soft towel over the wings. Now match the bird’s breathing with <strong>4 slow taps</strong> — wait a quiet moment between each one.</p>
      <div class="case-breath-row" aria-hidden="true">${dots}</div>
      <button type="button" class="btn btn-primary btn-big" data-shock-breath>Slow breath tap<small data-shock-breath-n>tap 4 times, slowly</small></button>
      <div class="case-msg" data-shock-msg role="status" aria-live="polite">Breathe in… and tap softly.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-shock-breath]')!;
    const nEl = box.querySelector<HTMLElement>('[data-shock-breath-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-shock-msg]')!;
    const dotEls = Array.from(box.querySelectorAll<HTMLElement>('[data-breath]'));
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'breath' || btn.disabled) return;
      this.breaths += 1;
      dotEls[this.breaths - 1]?.classList.add('done');
      this.opts.onSound?.('click');
      if (this.breaths >= BREATHS) {
        btn.disabled = true;
        this.opts.onSound?.('tickGood');
        msg.textContent = 'Slow breaths. The trembling eases and the bird settles.';
        this.stage = 'ointment';
        this.timers.after(650, () => this.renderOintment());
        return;
      }
      nEl.textContent = 'wait a moment…';
      btn.disabled = true;
      this.timers.after(SHOCK_BREATH_GAP_MS, () => {
        if (this.destroyed || this.stage !== 'breath') return;
        btn.disabled = false;
        nEl.textContent = `tap ${BREATHS - this.breaths} more, slowly`;
      });
    });
  }

  private renderOintment(): void {
    if (this.destroyed) return;
    this.ointmentDone = 0;
    const box = this.box();
    const cells = Array.from({ length: OINTMENT_CELLS }, (_, i) => `<button type="button" class="ointment-cell" data-shock-cell="${i}" aria-label="Scratch ${i + 1}"></button>`).join('');
    box.innerHTML = `
      <div class="outcome-emoji">🩹</div>
      <p class="bench-copy">Any shallow talon scratches are tiny. Dab <strong>Care Ointment</strong> on each spot once — no scrubbing. A deep puncture would need the vet.</p>
      <div class="ointment-patch shock-ointment" data-shock-patch>${cells}</div>
      <div class="case-msg" data-shock-msg role="status" aria-live="polite">Care Ointment: 0 of 8 spots.</div>`;
    const msg = box.querySelector<HTMLElement>('[data-shock-msg]')!;
    const cellEls = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-shock-cell]'));
    cellEls.forEach((el) => {
      bindTapButton(el, () => {
        if (this.destroyed || this.stage !== 'ointment' || el.classList.contains('done')) return;
        el.classList.add('done');
        el.disabled = true;
        this.ointmentDone += 1;
        this.opts.onSound?.('click');
        if (this.ointmentDone >= OINTMENT_CELLS) {
          this.stage = 'done';
          this.opts.onSound?.('tickGood');
          msg.textContent = 'All clean and protected. Time for a quiet rest.';
          this.timers.after(650, () => {
            if (!this.destroyed) this.opts.onComplete();
          });
        } else {
          msg.textContent = `Care Ointment: ${this.ointmentDone} of ${OINTMENT_CELLS} spots.`;
        }
      });
    });
  }
}
