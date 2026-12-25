import { bindTapButton } from './calm';
import { CaseTimers, MistakeGate, type CaseGameOptions } from './caseTypes';

const DAB_SPOTS = 6;
const SALVE_CELLS = 6;
const CORNER_TAPS = 3;

/** Spot positions on the head card (percent of the head box): crown and back of the neck, away from the eyes. */
const SPOT_POS: Array<{ left: number; top: number }> = [
  { left: 30, top: 14 },
  { left: 50, top: 8 },
  { left: 70, top: 14 },
  { left: 20, top: 34 },
  { left: 80, top: 34 },
  { left: 50, top: 24 },
];

/**
 * v1.38: Bullied & Pecked mini-game.
 * 1) 6 saline dab spots (one gentle tap per spot; tapping a done spot = rubbing) -> 2) 6-cell Care Ointment dab
 * -> 3) tuck a bowl in a quiet corner x3.
 */
export class GentleDabsGame {
  private root: HTMLElement;
  private opts: CaseGameOptions;
  private timers = new CaseTimers();
  private gate = new MistakeGate();
  private stage: 'dab' | 'salve' | 'corner' | 'done' = 'dab';
  private dabs = 0;
  private salveDone = 0;
  private cornerTaps = 0;
  private destroyed = false;

  constructor(root: HTMLElement, opts: CaseGameOptions) {
    this.root = root;
    this.opts = opts;
    root.innerHTML = '<div class="bench-outcome case-game gentle-dabs"></div>';
    this.renderDabs();
  }

  destroy(): void {
    this.destroyed = true;
    this.timers.destroy();
  }

  private box(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.case-game')!;
  }

  private renderDabs(): void {
    if (this.destroyed) return;
    this.dabs = 0;
    const box = this.box();
    const spots = SPOT_POS.map((p, i) => `<button type="button" class="dab-spot" data-dab-spot="${i}" style="left:${p.left}%;top:${p.top}%" aria-label="Sore spot ${i + 1}"></button>`).join('');
    box.innerHTML = `
      <div class="outcome-emoji">🪶</div>
      <p class="bench-copy">Clean the pecked scalp with <strong>soft saline dabs</strong> — one gentle tap on each spot, never rub.</p>
      <div class="dab-head" aria-hidden="true">
        <span class="dab-bird">🐦</span>
        ${spots}
      </div>
      <div class="case-msg" data-dab-msg role="status" aria-live="polite">Saline dabs: 0 of 6 spots.</div>`;
    const msg = box.querySelector<HTMLElement>('[data-dab-msg]')!;
    const spotEls = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-dab-spot]'));
    spotEls.forEach((el) => {
      bindTapButton(el, () => {
        if (this.destroyed || this.stage !== 'dab') return;
        if (el.classList.contains('done')) {
          if (this.gate.allow()) this.opts.onMistake?.('dabRub');
          msg.textContent = 'One soft dab is enough — don’t rub the sore spot. Move to the next one.';
          return;
        }
        // Keep the spot tappable: tapping a done spot again counts as rubbing and gives a gentle dabRub dip.
        el.classList.add('done');
        this.dabs += 1;
        this.opts.onSound?.('click');
        if (this.dabs >= DAB_SPOTS) {
          this.opts.onSound?.('tickGood');
          msg.textContent = 'Clean and calm. The sore patch is ready for soothing salve.';
          this.stage = 'salve';
          this.timers.after(650, () => this.renderSalve());
        } else {
          msg.textContent = `Soft dab ${this.dabs} of ${DAB_SPOTS} — one gentle tap, no rubbing.`;
        }
      });
    });
  }

  private renderSalve(): void {
    if (this.destroyed) return;
    this.salveDone = 0;
    const box = this.box();
    const cells = Array.from({ length: SALVE_CELLS }, (_, i) => `<button type="button" class="ointment-cell" data-salve-cell="${i}" aria-label="Salve spot ${i + 1}"></button>`).join('');
    box.innerHTML = `
      <div class="outcome-emoji">🧴</div>
      <p class="bench-copy">Now dab <strong>soothing Care Ointment</strong> over the patch — one soft dab on each spot. Let it sink in.</p>
      <div class="ointment-patch salve-patch" data-salve-patch>${cells}</div>
      <div class="case-msg" data-dab-msg role="status" aria-live="polite">Care Ointment: 0 of 6 spots.</div>`;
    const msg = box.querySelector<HTMLElement>('[data-dab-msg]')!;
    const cellEls = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-salve-cell]'));
    cellEls.forEach((el) => {
      bindTapButton(el, () => {
        if (this.destroyed || this.stage !== 'salve' || el.classList.contains('done')) return;
        el.classList.add('done');
        el.disabled = true;
        this.salveDone += 1;
        this.opts.onSound?.('click');
        if (this.salveDone >= SALVE_CELLS) {
          this.opts.onSound?.('tickGood');
          msg.textContent = 'Soothing salve on every spot.';
          this.stage = 'corner';
          this.timers.after(650, () => this.renderCorner());
        } else {
          msg.textContent = `Care Ointment: ${this.salveDone} of ${SALVE_CELLS} spots.`;
        }
      });
    });
  }

  private renderCorner(): void {
    if (this.destroyed) return;
    this.cornerTaps = 0;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🌿</div>
      <p class="bench-copy">Last, tuck a food bowl into a <strong>quiet corner</strong> away from the bully flock — tap 3 gentle times.</p>
      <div class="vet-hold-bar" aria-hidden="true"><i data-dab-fill></i></div>
      <button type="button" class="btn btn-primary btn-big" data-dab-corner>Quiet corner + bowl<small data-dab-corner-n>tap 3 times</small></button>
      <div class="case-msg" data-dab-msg role="status" aria-live="polite">Every bird needs a calm place to eat.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-dab-corner]')!;
    const fill = box.querySelector<HTMLElement>('[data-dab-fill]')!;
    const nEl = box.querySelector<HTMLElement>('[data-dab-corner-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-dab-msg]')!;
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'corner') return;
      this.cornerTaps += 1;
      fill.style.width = `${Math.round((this.cornerTaps / CORNER_TAPS) * 100)}%`;
      this.opts.onSound?.('click');
      if (this.cornerTaps >= CORNER_TAPS) {
        btn.disabled = true;
        this.stage = 'done';
        this.opts.onSound?.('tickGood');
        msg.textContent = 'A quiet corner with its own bowl. New feathers will grow back in peace.';
        this.timers.after(650, () => {
          if (!this.destroyed) this.opts.onComplete();
        });
      } else {
        nEl.textContent = `tap ${CORNER_TAPS - this.cornerTaps} more`;
      }
    });
  }
}
