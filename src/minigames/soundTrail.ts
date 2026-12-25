import { bindTapButton } from './calm';
import { CaseTimers, MistakeGate, type CaseGameOptions } from './caseTypes';

/**
 * v1.38: Blind Pigeon mini-game.
 * 1) Rest a soft towel under the feet x3 -> 2) tap 4 soft chimes in order (left to right) to guide the bird
 * to its bowl -> 3) place a shallow bowl by feel x3.
 */
export class SoundTrailGame {
  private root: HTMLElement;
  private opts: CaseGameOptions;
  private timers = new CaseTimers();
  private gate = new MistakeGate();
  private stage: 'towel' | 'trail' | 'bowl' | 'done' = 'towel';
  private towelTaps = 0;
  private bowlTaps = 0;
  private step = 0;
  private destroyed = false;

  constructor(root: HTMLElement, opts: CaseGameOptions) {
    this.root = root;
    this.opts = opts;
    root.innerHTML = '<div class="bench-outcome case-game sound-trail"></div>';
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
      <p class="bench-copy">A blind bird feels safe through its feet. Rest a soft towel underneath and settle it <strong>gently 3 times</strong>.</p>
      <div class="vet-hold-bar" aria-hidden="true"><i data-sound-fill></i></div>
      <button type="button" class="btn btn-primary btn-big" data-sound-towel>Rest towel under the feet<small data-sound-towel-n>tap 3 times</small></button>
      <div class="case-msg" data-sound-msg role="status" aria-live="polite">Take a breath and start with one soft settle.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-sound-towel]')!;
    const fill = box.querySelector<HTMLElement>('[data-sound-fill]')!;
    const nEl = box.querySelector<HTMLElement>('[data-sound-towel-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-sound-msg]')!;
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'towel') return;
      this.towelTaps += 1;
      fill.style.width = `${Math.round((this.towelTaps / 3) * 100)}%`;
      this.opts.onSound?.('click');
      if (this.towelTaps >= 3) {
        btn.disabled = true;
        this.opts.onSound?.('tickGood');
        msg.textContent = 'The bird settles on the soft towel.';
        this.stage = 'trail';
        this.timers.after(550, () => this.renderTrail());
      } else {
        nEl.textContent = `tap ${3 - this.towelTaps} more`;
        msg.textContent = 'Soft and steady…';
      }
    });
  }

  private renderTrail(): void {
    if (this.destroyed) return;
    this.step = 0;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🔔</div>
      <p class="bench-copy">Tap the chimes <strong>in a line, from left to right</strong> (1 → 2 → 3 → 4). Each soft chime guides the blind bird one gentle step toward the bowl.</p>
      <div class="sound-trail" data-sound-trail>
        <div class="sound-steps" aria-hidden="true">
          <span class="sound-step" data-sound-step="0"></span>
          <span class="sound-step" data-sound-step="1"></span>
          <span class="sound-step" data-sound-step="2"></span>
          <span class="sound-step" data-sound-step="3"></span>
          <span class="sound-step" data-sound-step="4"></span>
        </div>
        <div class="sound-row">
          <span class="sound-bird" data-sound-bird aria-hidden="true">🐦</span>
          <button type="button" class="chime-dot" data-chime="0" aria-label="Chime 1">1</button>
          <button type="button" class="chime-dot" data-chime="1" aria-label="Chime 2">2</button>
          <button type="button" class="chime-dot" data-chime="2" aria-label="Chime 3">3</button>
          <button type="button" class="chime-dot" data-chime="3" aria-label="Chime 4">4</button>
          <span class="sound-bowl" aria-hidden="true">🥣</span>
        </div>
      </div>
      <div class="case-msg" data-sound-msg role="status" aria-live="polite">Tap chime 1 to start.</div>`;
    const msg = box.querySelector<HTMLElement>('[data-sound-msg]')!;
    const bird = box.querySelector<HTMLElement>('[data-sound-bird]')!;
    const chimes = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-chime]'));
    const steps = Array.from(box.querySelectorAll<HTMLElement>('[data-sound-step]'));
    const paint = (): void => {
      steps.forEach((el, i) => el.classList.toggle('done', i <= this.step));
      chimes.forEach((el, i) => {
        el.classList.toggle('done', i < this.step);
        el.classList.toggle('next', i === this.step);
      });
    };
    paint();
    chimes.forEach((el, i) => {
      bindTapButton(el, () => {
        if (this.destroyed || this.stage !== 'trail') return;
        if (this.step >= 4) return;
        if (i !== this.step) {
          if (this.gate.allow()) this.opts.onMistake?.('soundStartle');
          this.step = 0;
          paint();
          bird.classList.remove('startled');
          void bird.offsetWidth;
          bird.classList.add('startled');
          msg.textContent = 'Too sudden — the bird startles at the wrong chime. Start again from chime 1, soft and slow.';
          return;
        }
        this.step += 1;
        paint();
        this.opts.onSound?.('click');
        if (this.step >= 4) {
          bird.classList.add('at-bowl');
          this.opts.onSound?.('tickGood');
          msg.textContent = 'The bird follows all four soft chimes right to the bowl!';
          this.stage = 'bowl';
          this.timers.after(700, () => this.renderBowl());
        } else {
          msg.textContent = `Chime ${this.step}! The bird takes one gentle step closer.`;
        }
      });
    });
  }

  private renderBowl(): void {
    if (this.destroyed) return;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🥣</div>
      <p class="bench-copy">The bird found the bowl by sound. Now place a <strong>shallow bowl</strong> so the beak can dip in safely — tap 3 times.</p>
      <div class="vet-hold-bar" aria-hidden="true"><i data-sound-bowl-fill></i></div>
      <button type="button" class="btn btn-primary btn-big" data-sound-bowl>Place a shallow bowl<small data-sound-bowl-n>tap 3 times</small></button>
      <div class="case-msg" data-sound-msg role="status" aria-live="polite">Keep the bowl in the same spot every day.</div>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-sound-bowl]')!;
    const fill = box.querySelector<HTMLElement>('[data-sound-bowl-fill]')!;
    const nEl = box.querySelector<HTMLElement>('[data-sound-bowl-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-sound-msg]')!;
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'bowl') return;
      this.bowlTaps += 1;
      fill.style.width = `${Math.round((this.bowlTaps / 3) * 100)}%`;
      this.opts.onSound?.('click');
      if (this.bowlTaps >= 3) {
        btn.disabled = true;
        this.stage = 'done';
        this.opts.onSound?.('tickGood');
        msg.textContent = 'Shallow bowl set by feel. The bird dips in for a drink.';
        this.timers.after(650, () => {
          if (!this.destroyed) this.opts.onComplete();
        });
      } else {
        nEl.textContent = `tap ${3 - this.bowlTaps} more`;
      }
    });
  }
}
