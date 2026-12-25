import { bindTapButton } from './calm';
import { CaseTimers, MistakeGate, type CaseGameOptions } from './caseTypes';

/** Minimum gap between soft ring taps and between water drops (slow and gentle). */
export const CROP_RING_GAP_MS = 240;
export const CROP_DROP_GAP_MS = 320;
const RING_DOTS = 8;
const DROPS = 4;

/**
 * v1.38: Crop Blockage mini-game.
 * 1) Warm compress x3 -> 2) tap 8 glowing dots slowly clockwise (soft circles) -> 3) 4 slow tiny water drops.
 * Never squeeze and never make the bird vomit.
 */
export class CropMassageGame {
  private root: HTMLElement;
  private opts: CaseGameOptions;
  private timers = new CaseTimers();
  private gate = new MistakeGate();
  private stage: 'compress' | 'ring' | 'drops' | 'done' = 'compress';
  private compressTaps = 0;
  private ringStep = 0;
  private lastRingAt = 0;
  private drops = 0;
  private destroyed = false;

  constructor(root: HTMLElement, opts: CaseGameOptions) {
    this.root = root;
    this.opts = opts;
    root.innerHTML = '<div class="bench-outcome case-game crop-massage"></div>';
    this.renderCompress();
  }

  destroy(): void {
    this.destroyed = true;
    this.timers.destroy();
  }

  private box(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.case-game')!;
  }

  private renderCompress(): void {
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🔥</div>
      <p class="bench-copy">A blocked crop needs warmth first. Hold a <strong>warm compress</strong> over the chest <strong>3 gentle times</strong>. Never squeeze.</p>
      <div class="vet-hold-bar" aria-hidden="true"><i data-crop-fill></i></div>
      <button type="button" class="btn btn-primary btn-big" data-crop-compress>Warm compress<small data-crop-compress-n>tap 3 times</small></button>
      <div class="case-msg" data-crop-msg role="status" aria-live="polite">Take a breath and start with one warm compress.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-crop-compress]')!;
    const fill = box.querySelector<HTMLElement>('[data-crop-fill]')!;
    const nEl = box.querySelector<HTMLElement>('[data-crop-compress-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-crop-msg]')!;
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'compress') return;
      this.compressTaps += 1;
      fill.style.width = `${Math.round((this.compressTaps / 3) * 100)}%`;
      this.opts.onSound?.('click');
      if (this.compressTaps >= 3) {
        btn.disabled = true;
        this.opts.onSound?.('tickGood');
        msg.textContent = 'Warm and cozy. The chest pouch starts to relax.';
        this.stage = 'ring';
        this.timers.after(550, () => this.renderRing());
      } else {
        nEl.textContent = `tap ${3 - this.compressTaps} more`;
        msg.textContent = 'Warm and gentle…';
      }
    });
  }

  private renderRing(): void {
    if (this.destroyed) return;
    this.ringStep = 0;
    this.lastRingAt = 0;
    const box = this.box();
    const dots: string[] = [];
    for (let i = 0; i < RING_DOTS; i++) {
      // Clockwise from the top: angle grows clockwise on screen (x = sin, y = -cos).
      const rad = (i / RING_DOTS) * Math.PI * 2;
      const left = 50 + Math.sin(rad) * 36;
      const top = 50 - Math.cos(rad) * 36;
      dots.push(`<button type="button" class="crop-dot" data-crop-dot="${i}" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%" aria-label="Crop circle spot ${i + 1}"></button>`);
    }
    box.innerHTML = `
      <div class="outcome-emoji">🍞</div>
      <p class="bench-copy">Trace the glowing dots <strong>slowly, clockwise</strong>, starting from the bright one. Soft, slow circles help the crop relax. Never squeeze hard.</p>
      <div class="crop-ring" data-crop-ring>
        <span class="crop-center" aria-hidden="true">🐦</span>
        ${dots.join('')}
      </div>
      <div class="case-msg" data-crop-msg role="status" aria-live="polite">Tap the glowing dot at the top to start a slow circle.</div>`;
    const msg = box.querySelector<HTMLElement>('[data-crop-msg]')!;
    const dotEls = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-crop-dot]'));
    const paint = (): void => {
      dotEls.forEach((el, i) => {
        el.classList.toggle('done', i < this.ringStep);
        el.classList.toggle('next', i === this.ringStep);
      });
    };
    paint();
    dotEls.forEach((el, i) => {
      bindTapButton(el, () => {
        if (this.destroyed || this.stage !== 'ring' || this.ringStep >= RING_DOTS) return;
        const now = performance.now();
        if (i !== this.ringStep) {
          if (this.gate.allow(now)) this.opts.onMistake?.('cropRush');
          msg.textContent = 'Not that spot. Follow the bright dot around in a slow circle.';
          return;
        }
        if (this.lastRingAt > 0 && now - this.lastRingAt < CROP_RING_GAP_MS) {
          if (this.gate.allow(now)) this.opts.onMistake?.('cropRush');
          msg.textContent = 'Too fast — slow, soft circles. Let the glow lead.';
          return;
        }
        this.lastRingAt = now;
        this.ringStep += 1;
        paint();
        this.opts.onSound?.('click');
        if (this.ringStep >= RING_DOTS) {
          this.opts.onSound?.('tickGood');
          msg.textContent = 'One slow soft circle done. The crop feels softer already.';
          this.stage = 'drops';
          this.timers.after(650, () => this.renderDrops());
        } else {
          msg.textContent = `Soft circle… ${this.ringStep} of ${RING_DOTS}.`;
        }
      });
    });
  }

  private renderDrops(): void {
    if (this.destroyed) return;
    this.drops = 0;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">💧</div>
      <p class="bench-copy">Now offer <strong>tiny water drops, one at a time</strong>. Wait a quiet moment between drops. Never force water.</p>
      <div class="case-drops" aria-hidden="true">
        <span class="case-drop" data-drop="0">💧</span>
        <span class="case-drop" data-drop="1">💧</span>
        <span class="case-drop" data-drop="2">💧</span>
        <span class="case-drop" data-drop="3">💧</span>
      </div>
      <button type="button" class="btn btn-primary btn-big" data-crop-drop>Offer one tiny drop<small data-crop-drop-n>drop 1 of 4</small></button>
      <div class="case-msg" data-crop-msg role="status" aria-live="polite">Slow and steady.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-crop-drop]')!;
    const nEl = box.querySelector<HTMLElement>('[data-crop-drop-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-crop-msg]')!;
    const dropEls = Array.from(box.querySelectorAll<HTMLElement>('[data-drop]'));
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'drops' || btn.disabled) return;
      this.drops += 1;
      dropEls[this.drops - 1]?.classList.add('done');
      this.opts.onSound?.('click');
      if (this.drops >= DROPS) {
        btn.disabled = true;
        this.stage = 'done';
        this.opts.onSound?.('tickGood');
        msg.textContent = 'Four tiny sips. The crop softens and empties the right way.';
        this.timers.after(650, () => {
          if (!this.destroyed) this.opts.onComplete();
        });
        return;
      }
      nEl.textContent = 'wait a moment…';
      msg.textContent = `Drop ${this.drops} of ${DROPS}. Let the bird swallow, then offer the next.`;
      btn.disabled = true;
      this.timers.after(CROP_DROP_GAP_MS, () => {
        if (this.destroyed || this.stage !== 'drops') return;
        btn.disabled = false;
        nEl.textContent = `drop ${this.drops + 1} of ${DROPS}`;
      });
    });
  }
}
