/**
 * v1.39: First Play Guide coach overlay.
 *
 * A spotlight layer above the game UI. The resolver (main.ts) returns the current step as
 * viewport rectangles that stay clickable. Everything outside those rectangles is covered by
 * blockers, so the player can only use the control for the current guide step.
 *
 * - focus: four dim blockers around the target rectangle, a pulsing gold ring, and a bubble.
 * - canvas: the playfield band between the HUD bars stays tappable; the HUD and room labels are
 *   locked with the body class `tut-lock-ui` (CSS).
 * - rest: a countdown card with NO blockers and NO dim, shown while the first patient's
 *   recovery timer runs, so the player can keep playing until the check-up is ready. When the
 *   player has a Speed Up, the card shows a one-tap button that takes 1 minute off (the guided
 *   wait is 45 s, so one Speed Up ends it at once).
 * - Any step (v1.47): the card has a small Skip tutorial button that ends the guide for good
 *   after a second tap on Yes, skip. The same save change as the welcome card's Skip.
 *
 * When the resolver returns null the coach hides and nothing is blocked (fail-open).
 */
export interface CoachRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TutorialFrame {
  /** Changes only when the focused target changes; the bubble is rebuilt on a new key. */
  key: string;
  step: number;
  total: number;
  title: string;
  body: string;
  action: string;
  mode: 'focus' | 'canvas' | 'rest';
  /** Clickable rectangles in viewport pixels. Empty in rest mode. */
  rects: CoachRect[];
  /** Show the pulsing gold ring around the target. */
  ring?: boolean;
  /** Put the bubble above the target even when there is room below (so it never covers the bird). */
  preferAbove?: boolean;
  /** Live countdown line for rest mode. */
  countdown?: string | null;
  /** Progress 0..1 for the rest bar. */
  waitPct?: number;
  /** Top of the target's modal panel, when it has one. Lets the bubble sit above the panel so its content stays readable. */
  panelTop?: number | null;
  /** Rest mode only: show a one-tap Speed Up button that ends the wait now. */
  speedUp?: { birdId: string; count: number } | null;
}

export class TutorialCoach {
  private root: HTMLElement;
  private blockers: HTMLElement[] = [];
  private ringEl: HTMLElement;
  private bubble: HTMLElement;
  private stepEl: HTMLElement;
  private dotsEl: HTMLElement;
  private titleEl: HTMLElement;
  private textEl: HTMLElement;
  private actionEl: HTMLElement;
  private restEl: HTMLElement;
  private countEl: HTMLElement;
  private barFillEl: HTMLElement;
  private speedUpBtn: HTMLButtonElement;
  private speedUpCountEl: HTMLElement;
  private skipBtn: HTMLButtonElement;
  private skipConfirm: HTMLElement;
  private skipNoBtn: HTMLButtonElement;
  private skipYesBtn: HTMLButtonElement;
  private resolve: () => TutorialFrame | null;
  private onSpeedUp?: (birdId: string) => boolean | void;
  private onSkip?: () => boolean | void;
  private active = false;
  private mode: TutorialFrame['mode'] = 'focus';
  private key = '';
  private rects: CoachRect[] = [];
  private bubbleW = 0;
  private bubbleH = 0;
  private lastCountdown = '';
  private lastWaitPct = -1;
  private lastSpeedUpCount = -1;
  private speedUpBirdId: string | null = null;
  private speedUpLocked = false;
  private skipArmed = false;
  private nudgeTimer = 0;

  constructor(
    app: HTMLElement,
    resolve: () => TutorialFrame | null,
    onSpeedUp?: (birdId: string) => boolean | void,
    onSkip?: () => boolean | void,
  ) {
    this.resolve = resolve;
    this.onSpeedUp = onSpeedUp;
    this.onSkip = onSkip;
    const root = document.createElement('div');
    root.id = 'tutorial-coach';
    root.hidden = true;
    root.innerHTML = `
      <div class="tut-blocker" data-tut="top"></div>
      <div class="tut-blocker" data-tut="bottom"></div>
      <div class="tut-blocker" data-tut="left"></div>
      <div class="tut-blocker" data-tut="right"></div>
      <div class="tut-ring" hidden></div>
      <div class="tut-bubble" role="status" aria-live="polite">
        <div class="tut-kicker"><span class="tut-step"></span><span class="tut-dots" aria-hidden="true"></span></div>
        <div class="tut-title"></div>
        <div class="tut-text"></div>
        <div class="tut-action"><span class="tut-point" aria-hidden="true">👉</span><span class="tut-action-text"></span></div>
        <div class="tut-rest" hidden>
          <div class="tut-count"></div>
          <div class="tut-bar"><i></i></div>
          <button type="button" class="tut-speedup" data-tut-speedup hidden>⏩ Speed Up <span class="tut-speedup-count"></span></button>
        </div>
        <div class="tut-foot">
          <button type="button" class="tut-skip" data-tut-skip>Skip tutorial</button>
          <div class="tut-skip-confirm" data-tut-skip-confirm hidden>
            <span class="tut-skip-ask">Skip the rest of the tutorial?</span>
            <span class="tut-skip-row">
              <button type="button" class="tut-skip-no" data-tut-skip-no>Keep going</button>
              <button type="button" class="tut-skip-yes" data-tut-skip-yes>Yes, skip</button>
            </span>
          </div>
        </div>
      </div>`;
    app.appendChild(root);
    this.root = root;
    this.blockers = Array.from(root.querySelectorAll<HTMLElement>('.tut-blocker'));
    this.ringEl = root.querySelector<HTMLElement>('.tut-ring')!;
    this.bubble = root.querySelector<HTMLElement>('.tut-bubble')!;
    this.stepEl = root.querySelector<HTMLElement>('.tut-step')!;
    this.dotsEl = root.querySelector<HTMLElement>('.tut-dots')!;
    this.titleEl = root.querySelector<HTMLElement>('.tut-title')!;
    this.textEl = root.querySelector<HTMLElement>('.tut-text')!;
    this.actionEl = root.querySelector<HTMLElement>('.tut-action-text')!;
    this.restEl = root.querySelector<HTMLElement>('.tut-rest')!;
    this.countEl = root.querySelector<HTMLElement>('.tut-count')!;
    this.barFillEl = root.querySelector<HTMLElement>('.tut-bar i')!;
    this.speedUpBtn = root.querySelector<HTMLButtonElement>('.tut-speedup')!;
    this.speedUpCountEl = root.querySelector<HTMLElement>('.tut-speedup-count')!;
    this.skipBtn = root.querySelector<HTMLButtonElement>('[data-tut-skip]')!;
    this.skipConfirm = root.querySelector<HTMLElement>('[data-tut-skip-confirm]')!;
    this.skipNoBtn = root.querySelector<HTMLButtonElement>('[data-tut-skip-no]')!;
    this.skipYesBtn = root.querySelector<HTMLButtonElement>('[data-tut-skip-yes]')!;
    this.speedUpBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.speedUpLocked || !this.speedUpBirdId) return;
      // One tap only: the next coach frame hides the button once the wait is over.
      this.speedUpLocked = true;
      this.speedUpBtn.disabled = true;
      const ok = this.onSpeedUp?.(this.speedUpBirdId);
      if (ok === false) {
        this.speedUpLocked = false;
        this.speedUpBtn.disabled = false;
      }
    });

    // v1.47: mid-guide skip. Two taps so one stray tap never ends the guide: the Skip tutorial
    // button opens a small confirm row; Keep going closes it; Yes, skip runs the main.ts callback.
    this.skipBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.skipArmed) return;
      this.setSkipArmed(true);
      this.skipNoBtn.focus({ preventScroll: true });
    });
    this.skipNoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setSkipArmed(false);
      this.skipBtn.focus({ preventScroll: true });
    });
    this.skipYesBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.skipYesBtn.disabled) return;
      this.skipYesBtn.disabled = true;
      const ok = this.onSkip?.();
      if (ok === false) {
        this.skipYesBtn.disabled = false;
        return;
      }
      // The save is already at step 10; hide now so no blocker outlives the guide.
      this.hide();
    });

    // A tap on a dimmed area never reaches the game. It only nudges the bubble.
    for (const b of this.blockers) {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.nudge(); }, true);
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
    }

    // Keyboard guard: Enter / Space on a control outside the allowed target does nothing.
    document.addEventListener('keydown', (e) => {
      if (!this.active) return;
      // Rest mode blocks nothing, so keyboard play stays free.
      if (this.mode === 'rest') return;
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      const el = document.activeElement as HTMLElement | null;
      // The card's own controls (Skip tutorial, Keep going, Yes, skip) stay keyboard usable.
      if (el && this.bubble.contains(el)) return;
      if (el && el !== document.body) {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (this.rects.some((q) => cx >= q.x && cx <= q.x + q.w && cy >= q.y && cy <= q.y + q.h)) return;
      }
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  /** Call once per animation frame. Cheap when the step has not changed. */
  update(): void {
    const frame = this.resolve();
    if (!frame) {
      this.hide();
      return;
    }
    const root = this.root;
    if (root.hidden) root.hidden = false;
    this.active = true;
    this.mode = frame.mode;
    this.rects = frame.rects;
    root.classList.toggle('tut-rest', frame.mode === 'rest');
    document.body.classList.add('tut-guide-on');
    document.body.classList.toggle('tut-lock-ui', frame.mode === 'canvas');

    if (frame.key !== this.key) {
      this.key = frame.key;
      this.renderContent(frame);
    }
    this.updateRest(frame);
    this.layout(frame);
  }

  private hide(): void {
    if (!this.active && this.root.hidden) return;
    this.active = false;
    this.key = '';
    this.rects = [];
    this.lastCountdown = '';
    this.lastWaitPct = -1;
    this.lastSpeedUpCount = -1;
    this.speedUpBirdId = null;
    this.speedUpLocked = false;
    this.speedUpBtn.hidden = true;
    this.speedUpBtn.disabled = false;
    this.skipArmed = false;
    this.skipBtn.hidden = false;
    this.skipConfirm.hidden = true;
    this.skipYesBtn.disabled = false;
    if (this.nudgeTimer) { window.clearTimeout(this.nudgeTimer); this.nudgeTimer = 0; }
    this.bubble.classList.remove('nudge');
    this.root.hidden = true;
    this.root.classList.remove('tut-rest');
    document.body.classList.remove('tut-guide-on', 'tut-lock-ui');
  }

  private renderContent(frame: TutorialFrame): void {
    this.stepEl.textContent = `Step ${frame.step + 1} of ${frame.total}`;
    let dots = '';
    for (let i = 0; i < frame.total; i += 1) {
      dots += `<i class="${i < frame.step ? 'done' : i === frame.step ? 'now' : ''}"></i>`;
    }
    this.dotsEl.innerHTML = dots;
    this.titleEl.textContent = frame.title;
    this.textEl.textContent = frame.body;
    this.actionEl.textContent = frame.action;
    // A new target always starts with the plain "Skip tutorial" button (no confirm row open).
    this.skipArmed = false;
    this.skipBtn.hidden = false;
    this.skipConfirm.hidden = true;
    this.skipYesBtn.disabled = false;
    // Measure now so placement can use the real bubble size.
    const r = this.bubble.getBoundingClientRect();
    this.bubbleW = r.width;
    this.bubbleH = r.height;
  }

  private updateRest(frame: TutorialFrame): void {
    if (frame.mode !== 'rest') {
      if (!this.restEl.hidden) this.restEl.hidden = true;
      this.lastSpeedUpCount = -1;
      this.speedUpBirdId = null;
      this.speedUpLocked = false;
      this.speedUpBtn.hidden = true;
      this.speedUpBtn.disabled = false;
      return;
    }
    if (this.restEl.hidden) this.restEl.hidden = false;
    let remeasure = false;
    const text = frame.countdown ?? '';
    if (text !== this.lastCountdown) {
      this.lastCountdown = text;
      this.countEl.textContent = text;
      remeasure = true;
    }
    const pct = Math.max(0, Math.min(1, frame.waitPct ?? 0));
    if (Math.abs(pct - this.lastWaitPct) > 0.004) {
      this.lastWaitPct = pct;
      this.barFillEl.style.width = `${Math.round(pct * 100)}%`;
    }
    // Speed Up button: one tap ends the wait now when the player has one.
    const sp = frame.speedUp ?? null;
    if (sp && sp.count > 0) {
      this.speedUpBirdId = sp.birdId;
      if (this.speedUpBtn.hidden) {
        this.speedUpBtn.hidden = false;
        remeasure = true;
      }
      if (sp.count !== this.lastSpeedUpCount) {
        this.lastSpeedUpCount = sp.count;
        this.speedUpCountEl.textContent = `(×${sp.count})`;
        this.speedUpBtn.setAttribute('aria-label', `Use a Speed Up to finish the wait now. ${sp.count} left.`);
        remeasure = true;
      }
      if (!this.speedUpLocked) this.speedUpBtn.disabled = false;
    } else {
      this.lastSpeedUpCount = -1;
      this.speedUpBirdId = null;
      this.speedUpLocked = false;
      if (!this.speedUpBtn.hidden) {
        this.speedUpBtn.hidden = true;
        this.speedUpBtn.disabled = false;
        remeasure = true;
      }
    }
    // A new countdown line or the Speed Up button can change the bubble height.
    if (remeasure) {
      const r = this.bubble.getBoundingClientRect();
      this.bubbleW = r.width;
      this.bubbleH = r.height;
    }
  }

  private layout(frame: TutorialFrame): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const [top, bottom, left, right] = this.blockers;
    const place = (el: HTMLElement, x: number, y: number, w: number, h: number): void => {
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(y)}px`;
      el.style.width = `${Math.max(0, Math.round(w))}px`;
      el.style.height = `${Math.max(0, Math.round(h))}px`;
    };

    // Rest mode (or an empty target list): no dim and no blockers, so the player can keep
    // playing while the timer runs. The card sits under the HUD stack, clear of the bottom dock.
    if (frame.mode === 'rest' || frame.rects.length === 0) {
      top.classList.remove('soft');
      place(top, 0, 0, 0, 0);
      place(bottom, 0, 0, 0, 0);
      place(left, 0, 0, 0, 0);
      place(right, 0, 0, 0, 0);
      this.ringEl.hidden = true;
      const bw = this.bubbleW || Math.min(360, vw - 24);
      const bh = this.bubbleH || 150;
      let topY = 0;
      const hudTop = document.querySelector<HTMLElement>('.hud-top');
      if (hudTop) topY = Math.max(topY, hudTop.getBoundingClientRect().bottom);
      document.querySelectorAll<HTMLElement>('.hud-substack > *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) topY = Math.max(topY, r.bottom);
      });
      const by = Math.max(8, Math.min(vh - bh - 8, topY + 8));
      this.bubble.style.left = `${Math.round((vw - bw) / 2)}px`;
      this.bubble.style.top = `${Math.round(by)}px`;
      this.bubble.dataset.place = 'rest';
      return;
    }
    top.classList.remove('soft');

    const r = frame.rects[0];
    const x = Math.max(0, Math.min(vw, r.x));
    const y = Math.max(0, Math.min(vh, r.y));
    const x2 = Math.max(x, Math.min(vw, r.x + r.w));
    const y2 = Math.max(y, Math.min(vh, r.y + r.h));

    // Four blockers around the clickable hole.
    place(top, 0, 0, vw, y);
    place(bottom, 0, y2, vw, vh - y2);
    place(left, 0, y, x, y2 - y);
    place(right, x2, y, vw - x2, y2 - y);

    if (frame.ring) {
      this.ringEl.hidden = false;
      place(this.ringEl, x, y, x2 - x, y2 - y);
    } else {
      this.ringEl.hidden = true;
    }

    // Bubble: near the target (below when it fits, else above), or at the top of a canvas band.
    const bw = this.bubbleW || Math.min(360, vw - 24);
    const bh = this.bubbleH || 150;
    let bx: number;
    let by: number;
    let placeMode: string;
    if (frame.mode === 'canvas') {
      bx = (vw - bw) / 2;
      if (y2 - y >= bh * 2 + 20) {
        // Tall band: sit at its bottom, so the wall and floor targets above stay visible.
        by = Math.max(8, Math.min(vh - bh - 8, y2 - bh - 10));
        placeMode = 'band';
      } else {
        // Short band (landscape or a small window): the card would hide most of the playfield, so
        // sit just below the band over the blocked HUD bar (clamped to the screen bottom).
        by = Math.max(8, Math.min(y2 + 8, vh - bh - 8));
        placeMode = 'bottom';
      }
    } else {
      const below = y2 + 12;
      let above = y - 12 - bh;
      // A target low in a tall panel (reward draw, release card, Care Bench card): put the bubble
      // just above the panel instead of over its content, when there is room.
      const panelTop = frame.panelTop;
      if (typeof panelTop === 'number' && panelTop <= y && panelTop - 12 - bh >= 8) above = panelTop - 12 - bh;
      const fitsAbove = above >= 8;
      const fitsBelow = below + bh <= vh - 8;
      const sideBy = Math.max(8, Math.min(vh - bh - 8, (y + y2) / 2 - bh / 2));
      const fitsLeft = x - 12 - bw >= 10;
      const fitsRight = x2 + 12 + bw <= vw - 10;
      bx = (x + x2) / 2 - bw / 2;
      if (frame.preferAbove && fitsAbove) {
        // Never cover the bird below the target (city Stringfoot label) or the bench card below.
        by = above;
        placeMode = 'above';
      } else if (frame.preferAbove && fitsLeft) {
        // A short landscape window leaves no room above: sit beside the target, so the bird stays clear.
        bx = x - 12 - bw;
        by = sideBy;
        placeMode = 'left';
      } else if (frame.preferAbove && fitsRight) {
        bx = x2 + 12;
        by = sideBy;
        placeMode = 'right';
      } else if (fitsBelow) {
        by = below;
        placeMode = 'below';
      } else if (fitsAbove) {
        by = above;
        placeMode = 'above';
      } else {
        by = Math.max(8, Math.min(vh - bh - 8, y - bh - 12));
        placeMode = 'over';
      }
    }
    bx = Math.max(10, Math.min(Math.max(10, vw - bw - 10), bx));
    this.bubble.style.left = `${Math.round(bx)}px`;
    this.bubble.style.top = `${Math.round(by)}px`;
    this.bubble.dataset.place = placeMode;
  }

  /** Show or hide the inline confirm row ("Skip the rest of the tutorial?") and re-measure the card. */
  private setSkipArmed(armed: boolean): void {
    this.skipArmed = armed;
    this.skipBtn.hidden = armed;
    this.skipConfirm.hidden = !armed;
    this.skipYesBtn.disabled = false;
    const r = this.bubble.getBoundingClientRect();
    this.bubbleW = r.width;
    this.bubbleH = r.height;
  }

  private nudge(): void {
    this.bubble.classList.remove('nudge');
    // Restart the short shake animation.
    void this.bubble.offsetWidth;
    this.bubble.classList.add('nudge');
    if (this.nudgeTimer) window.clearTimeout(this.nudgeTimer);
    this.nudgeTimer = window.setTimeout(() => {
      this.nudgeTimer = 0;
      this.bubble.classList.remove('nudge');
    }, 420);
  }
}
