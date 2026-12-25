import { bindTapButton } from './calm';
import { CaseTimers, MistakeGate, type CaseGameOptions } from './caseTypes';

/**
 * v1.38: Partially Blind ("Cloudy Eye") mini-game.
 * 1) Soft towel cuddle x3 -> 2) cover one eye at a time, offer a treat LEFT and RIGHT and watch the head turn
 * -> 3) pick the cloudy eye. The left eye is the cloudy one; only the right side follows the treat.
 */
export class EyeFollowGame {
  private root: HTMLElement;
  private opts: CaseGameOptions;
  private timers = new CaseTimers();
  private gate = new MistakeGate();
  private stage: 'towel' | 'test' | 'pick' | 'done' = 'towel';
  private towelTaps = 0;
  private testedLeft = false;
  private testedRight = false;
  private destroyed = false;

  constructor(root: HTMLElement, opts: CaseGameOptions) {
    this.root = root;
    this.opts = opts;
    root.innerHTML = '<div class="bench-outcome case-game eye-follow"></div>';
    this.renderTowel();
  }

  destroy(): void {
    this.destroyed = true;
    this.timers.destroy();
  }

  private box(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.case-game')!;
  }

  private renderTowel(): void {
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🧺</div>
      <p class="bench-copy">First, rest a soft towel over the wings and cuddle <strong>gently 3 times</strong>. A calm bird shows its true eyes.</p>
      <div class="vet-hold-bar" aria-hidden="true"><i data-eye-fill></i></div>
      <button type="button" class="btn btn-primary btn-big" data-eye-towel>Soft towel cuddle<small data-eye-towel-n>tap 3 times</small></button>
      <div class="case-msg" data-eye-msg role="status" aria-live="polite">Take a breath and start with one soft cuddle.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-eye-towel]')!;
    const fill = box.querySelector<HTMLElement>('[data-eye-fill]')!;
    const nEl = box.querySelector<HTMLElement>('[data-eye-towel-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-eye-msg]')!;
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'towel') return;
      this.towelTaps += 1;
      fill.style.width = `${Math.round((this.towelTaps / 3) * 100)}%`;
      this.opts.onSound?.('click');
      if (this.towelTaps >= 3) {
        btn.disabled = true;
        this.opts.onSound?.('tickGood');
        msg.textContent = 'Soft and cozy. The bird settles under your hands.';
        this.stage = 'test';
        this.timers.after(550, () => this.renderTest());
      } else {
        nEl.textContent = `tap ${3 - this.towelTaps} more`;
        msg.textContent = 'Gentle and slow… the bird relaxes.';
      }
    });
  }

  private renderTest(): void {
    if (this.destroyed) return;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">👁️</div>
      <p class="bench-copy">Now cover one eye at a time and offer a treat on each side. <strong>Tap each side once</strong> and watch the head turn.</p>
      <div class="eye-test-bird" data-eye-bird aria-hidden="true"><span class="eye-test-head" data-eye-head>🐦</span></div>
      <div class="case-choice-row">
        <button type="button" class="btn btn-ghost btn-big" data-eye-side="left">Offer treat on the LEFT</button>
        <button type="button" class="btn btn-ghost btn-big" data-eye-side="right">Offer treat on the RIGHT</button>
      </div>
      <div class="case-msg" data-eye-msg role="status" aria-live="polite">Try both sides.</div>
      <button type="button" class="btn btn-primary btn-big" data-eye-next hidden>Continue to the eye check</button>`;
    const msg = box.querySelector<HTMLElement>('[data-eye-msg]')!;
    const head = box.querySelector<HTMLElement>('[data-eye-head]')!;
    const leftBtn = box.querySelector<HTMLButtonElement>('[data-eye-side="left"]')!;
    const rightBtn = box.querySelector<HTMLButtonElement>('[data-eye-side="right"]')!;
    const nextBtn = box.querySelector<HTMLButtonElement>('[data-eye-next]')!;
    const updateNext = (): void => {
      if (this.testedLeft && this.testedRight) {
        nextBtn.hidden = false;
        msg.textContent = 'The bird only turns toward the RIGHT side. Now check the eyes.';
      }
    };
    bindTapButton(leftBtn, () => {
      if (this.destroyed || this.stage !== 'test' || this.testedLeft) return;
      this.testedLeft = true;
      leftBtn.disabled = true;
      head.classList.remove('turn-right');
      head.classList.add('turn-still');
      this.opts.onSound?.('click');
      msg.textContent = 'No reaction on the left side. The treat is invisible there.';
      updateNext();
    });
    bindTapButton(rightBtn, () => {
      if (this.destroyed || this.stage !== 'test' || this.testedRight) return;
      this.testedRight = true;
      rightBtn.disabled = true;
      head.classList.remove('turn-still');
      head.classList.add('turn-right');
      this.opts.onSound?.('tickGood');
      msg.textContent = 'The head turns right, toward the treat. This side sees well!';
      updateNext();
    });
    bindTapButton(nextBtn, () => {
      if (this.destroyed || this.stage !== 'test' || !(this.testedLeft && this.testedRight)) return;
      this.stage = 'pick';
      this.opts.onSound?.('click');
      this.renderPick();
    });
  }

  private renderPick(): void {
    if (this.destroyed) return;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🔍</div>
      <p class="bench-copy">Look at both eyes. One is bright and clear; the other is <strong>cloudy grey</strong>. Tap the cloudy eye.</p>
      <div class="case-choice-row">
        <button type="button" class="btn btn-ghost btn-big eye-pick" data-eye-pick="clear"><span class="eye-pick-icon eye-clear" aria-hidden="true"></span>Clear orange eye</button>
        <button type="button" class="btn btn-ghost btn-big eye-pick" data-eye-pick="cloudy"><span class="eye-pick-icon eye-cloudy" aria-hidden="true"></span>Cloudy grey eye</button>
      </div>
      <div class="case-msg" data-eye-msg role="status" aria-live="polite">Which eye is cloudy?</div>`;
    const msg = box.querySelector<HTMLElement>('[data-eye-msg]')!;
    const clearBtn = box.querySelector<HTMLButtonElement>('[data-eye-pick="clear"]')!;
    const cloudyBtn = box.querySelector<HTMLButtonElement>('[data-eye-pick="cloudy"]')!;
    bindTapButton(clearBtn, () => {
      if (this.destroyed || this.stage !== 'pick') return;
      if (this.gate.allow()) this.opts.onMistake?.('eyeStartle');
      msg.textContent = 'That eye is bright and clear. Look for the cloudy grey one — take your time.';
    });
    bindTapButton(cloudyBtn, () => {
      if (this.destroyed || this.stage !== 'pick') return;
      this.stage = 'done';
      clearBtn.disabled = true;
      cloudyBtn.disabled = true;
      this.opts.onSound?.('tickGood');
      msg.textContent = 'Yes — the left eye is cloudy. It sees little on that side.';
      this.timers.after(700, () => {
        if (!this.destroyed) this.opts.onComplete();
      });
    });
  }
}
