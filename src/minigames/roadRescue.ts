import { bindTapButton } from './calm';
import { CaseTimers, type RoadRescueOptions } from './caseTypes';

/**
 * v1.38: Hit by Car mini-game.
 * 1) Slide a soft towel under the bird (drag, tap or Enter/Space) -> 2) cover the eyes and settle in a padded
 * carrier x4 -> 3) call the avian vet van (hands off to the vet transport flow).
 */
export class RoadRescueGame {
  private root: HTMLElement;
  private opts: RoadRescueOptions;
  private timers = new CaseTimers();
  private stage: 'slide' | 'carrier' | 'done' = 'slide';
  private carrierTaps = 0;
  private destroyed = false;

  constructor(root: HTMLElement, opts: RoadRescueOptions) {
    this.root = root;
    this.opts = opts;
    root.innerHTML = '<div class="bench-outcome case-game road-rescue"></div>';
    this.renderSlide();
  }

  destroy(): void {
    this.destroyed = true;
    this.timers.destroy();
  }

  private box(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.case-game')!;
  }

  private renderSlide(): void {
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🚗</div>
      <p class="bench-copy">Keep the bird still. <strong>Slide the soft towel under it</strong> so you can lift it safely. Drag the towel — or tap it / press Enter.</p>
      <div class="road-track" data-road-track>
        <button type="button" class="road-towel" data-road-towel aria-label="Soft towel — slide under the bird">🧻 Soft towel</button>
        <span class="road-bird" data-road-bird aria-hidden="true">🐦</span>
      </div>
      <div class="vet-hold-bar" aria-hidden="true"><i data-road-fill></i></div>
      <div class="case-msg" data-road-msg role="status" aria-live="polite">Slide the towel all the way under the bird.</div>`;
    const track = box.querySelector<HTMLElement>('[data-road-track]')!;
    const towel = box.querySelector<HTMLButtonElement>('[data-road-towel]')!;
    const fill = box.querySelector<HTMLElement>('[data-road-fill]')!;
    const msg = box.querySelector<HTMLElement>('[data-road-msg]')!;
    let dragging = false;
    let startX = 0;
    let baseX = 0;
    let offsetX = 0;
    let moved = 0;
    const maxOffset = (): number => Math.max(0, track.clientWidth - towel.offsetWidth - 8);
    const place = (x: number): void => {
      offsetX = Math.max(0, Math.min(maxOffset(), x));
      towel.style.transform = `translateX(${offsetX}px)`;
      fill.style.width = `${Math.round((offsetX / Math.max(1, maxOffset())) * 100)}%`;
    };
    const succeed = (): void => {
      if (this.destroyed || this.stage !== 'slide') return;
      this.stage = 'carrier';
      dragging = false;
      towel.disabled = true;
      towel.classList.add('under');
      fill.style.width = '100%';
      this.opts.onSound?.('tickGood');
      msg.textContent = 'The towel is under the bird. Lift gently — no sudden moves.';
      this.timers.after(650, () => this.renderCarrier());
    };
    towel.addEventListener('pointerdown', (e) => {
      if (this.destroyed || this.stage !== 'slide') return;
      dragging = true;
      startX = e.clientX;
      baseX = offsetX;
      moved = 0;
      try {
        towel.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is optional */
      }
    });
    towel.addEventListener('pointermove', (e) => {
      if (!dragging || this.stage !== 'slide') return;
      const dx = e.clientX - startX;
      moved = Math.max(moved, Math.abs(dx));
      place(baseX + dx);
    });
    const release = (e: PointerEvent): void => {
      if (!dragging) return;
      dragging = false;
      if (this.stage !== 'slide') return;
      // A simple tap (no real drag) or a keyboard/assistive click works as the gentle slide too.
      if (moved < 6) {
        succeed();
        return;
      }
      const towelRect = towel.getBoundingClientRect();
      const birdRect = box.querySelector<HTMLElement>('[data-road-bird]')!.getBoundingClientRect();
      const under = towelRect.right >= birdRect.left + 8;
      if (under && e.type === 'pointerup') {
        succeed();
      } else {
        place(0);
        msg.textContent = 'Almost — slide the towel all the way under the bird.';
      }
    };
    towel.addEventListener('pointerup', release);
    towel.addEventListener('pointercancel', release);
    towel.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        succeed();
      }
    });
    towel.addEventListener('click', (e) => {
      // Keyboard / assistive tech clicks have detail 0; pointer clicks are handled on pointerup.
      if (e.detail === 0) succeed();
    });
  }

  private renderCarrier(): void {
    if (this.destroyed) return;
    this.carrierTaps = 0;
    const box = this.box();
    box.innerHTML = `
      <div class="outcome-emoji">🧺</div>
      <p class="bench-copy">Cover the eyes to lower stress, then settle the bird in a <strong>padded carrier</strong> — tap 4 slow times.</p>
      <div class="vet-hold-bar" aria-hidden="true"><i data-road-carrier-fill></i></div>
      <button type="button" class="btn btn-primary btn-big" data-road-carrier>Cover eyes + padded carrier<small data-road-carrier-n>tap 4 times</small></button>
      <div class="case-msg" data-road-msg role="status" aria-live="polite">Keep the bird warm and still.</div>
      <div class="vet-urgent" data-road-urgent hidden>
        <strong>🚑 Urgent Avian Vet / Licensed Rehabber Needed</strong>
        <span>A bird hit by a car needs an avian vet now. Never feed or water an injured bird, and never try to set bones yourself.</span>
      </div>
      <button type="button" class="btn btn-danger btn-big" data-road-call hidden>🚑 Call the avian vet van</button>`;
    const btn = box.querySelector<HTMLButtonElement>('[data-road-carrier]')!;
    const fill = box.querySelector<HTMLElement>('[data-road-carrier-fill]')!;
    const nEl = box.querySelector<HTMLElement>('[data-road-carrier-n]')!;
    const msg = box.querySelector<HTMLElement>('[data-road-msg]')!;
    const urgent = box.querySelector<HTMLElement>('[data-road-urgent]')!;
    const callBtn = box.querySelector<HTMLButtonElement>('[data-road-call]')!;
    bindTapButton(btn, () => {
      if (this.destroyed || this.stage !== 'carrier') return;
      this.carrierTaps += 1;
      fill.style.width = `${Math.round((this.carrierTaps / 4) * 100)}%`;
      this.opts.onSound?.('click');
      if (this.carrierTaps >= 4) {
        btn.disabled = true;
        nEl.textContent = 'padded carrier ready';
        this.opts.onSound?.('tickGood');
        msg.textContent = 'Dark, padded and quiet. Now call for urgent help.';
        urgent.hidden = false;
        callBtn.hidden = false;
      } else {
        nEl.textContent = `tap ${4 - this.carrierTaps} more`;
        msg.textContent = 'Slow and gentle… cover the eyes first.';
      }
    });
    bindTapButton(callBtn, () => {
      if (this.destroyed || this.stage !== 'carrier') return;
      this.stage = 'done';
      callBtn.disabled = true;
      this.opts.onSound?.('tada');
      this.opts.onVet();
    });
  }
}
