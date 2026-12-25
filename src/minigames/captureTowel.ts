export interface CaptureTowelOptions {
  cycleSec: number;
  baseHalfWidth: number;
  favoriteBonusHalfWidth: number;
  perfectHalfWidth: number;
  calm: number;
  favoriteName: string;
  foodName: string;
  canOfferFavorite: boolean;
  reducedMotion?: boolean;
  onTreat?: (favorite: boolean) => void;
  onSound?: (name: string) => void;
  onResult: (success: boolean, accuracy: 'perfect' | 'good' | 'miss') => void;
}

/**
 * City capture: a gentle shrinking-ring calm & towel-drop mechanic.
 * Tap "Drop soft towel" when the moving marker overlaps the green target. A calm bird (favorite food / matching bait)
 * has a wider target zone. Healthy birds are caught too, but auto-release with "All Clear! Back to the flock."
 */
export class CaptureTowelGame {
  private root: HTMLElement;
  private opts: CaptureTowelOptions;
  private raf = 0;
  private running = true;
  private startTs = 0;
  private phase = Math.random() * 0.3;
  private calm: number;
  private treatsLeft: number;
  private marker: HTMLElement | null = null;
  private track: HTMLElement | null = null;
  private zone: HTMLElement | null = null;
  private perfect: HTMLElement | null = null;
  private calmFill: HTMLElement | null = null;
  private calmText: HTMLElement | null = null;
  private hint: HTMLElement | null = null;
  private dropBtn: HTMLButtonElement | null = null;
  private treatBtn: HTMLButtonElement | null = null;
  private finished = false;

  constructor(root: HTMLElement, opts: CaptureTowelOptions) {
    this.root = root;
    this.opts = opts;
    this.calm = Math.max(10, Math.min(100, opts.calm));
    this.treatsLeft = opts.canOfferFavorite ? 1 : 0;
    this.root.innerHTML = `
      <div class="capture-game">
        <div class="capture-head"><span class="capture-title">Gentle towel drop</span><span class="capture-sub" data-cp-sub>Tiny trap game</span></div>
        <div class="towel-note">Drag the towel straight down when the marker is in the green zone. Take a breath — gentle and slow.</div>
        <div class="capture-track" data-cp-track>
          <div class="cp-zone" data-cp-zone></div>
          <div class="cp-perfect" data-cp-perfect></div>
          <div class="cp-marker" data-cp-marker>
            <span class="cp-towel">🧺</span>
          </div>
        </div>
        <div class="cp-scale"><span>too early</span><span>just right</span><span>too late</span></div>
        <div class="cp-calm-row"><span>Calm</span><div class="cp-calm-bar"><div class="cp-calm-fill" data-cp-calm></div></div><span data-cp-calm-text>${Math.round(this.calm)}%</span></div>
        <div class="capture-actions">
          <button type="button" class="btn btn-ghost" data-cp-treat ${opts.canOfferFavorite ? '' : 'disabled'}>${opts.favoriteName} +Calm</button>
          <button type="button" class="btn btn-primary btn-big" data-cp-drop>Drop soft towel</button>
        </div>
        <div class="mg-hint" data-cp-hint>Tip: a calm bird gives you a wider green zone.</div>
      </div>`;
    this.marker = root.querySelector('[data-cp-marker]');
    this.zone = root.querySelector('[data-cp-zone]');
    this.perfect = root.querySelector('[data-cp-perfect]');
    this.calmFill = root.querySelector('[data-cp-calm]');
    this.calmText = root.querySelector('[data-cp-calm-text]');
    this.hint = root.querySelector('[data-cp-hint]');
    this.dropBtn = root.querySelector('[data-cp-drop]');
    this.treatBtn = root.querySelector('[data-cp-treat]');
    const sub = root.querySelector('[data-cp-sub]');
    if (sub) sub.textContent = opts.favoriteName ? `Bait: ${opts.foodName}` : 'Tiny trap game';

    this.treatBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      if (!this.running || this.treatsLeft <= 0) return;
      this.treatsLeft -= 1;
      this.calm = Math.min(100, this.calm + 20 + this.opts.favoriteBonusHalfWidth * 100);
      this.opts.onTreat?.(true);
      this.opts.onSound?.('heart');
      this.treatBtn!.disabled = true;
      this.treatBtn!.textContent = `${this.opts.favoriteName} offered 💛`;
      if (this.hint) this.hint.textContent = 'That favorite snack calmed the bird right down. Bigger green zone!';
      this.updateCalmUi();
    });
    const drop = (e: Event) => {
      e.preventDefault();
      this.drop();
    };
    this.dropBtn?.addEventListener('click', drop);
    this.track = root.querySelector<HTMLElement>('[data-cp-track]');
    this.track?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.drop();
    });
    this.startTs = performance.now();
    this.applyZone();
    this.updateCalmUi();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private get halfWidth(): number {
    const calmBonus = (this.calm / 100) * 0.075;
    const fav = this.opts.canOfferFavorite ? this.opts.favoriteBonusHalfWidth : 0;
    return Math.min(0.27, this.opts.baseHalfWidth + fav + calmBonus);
  }

  private applyZone(): void {
    const hw = this.halfWidth;
    const center = 0.5;
    if (this.zone) {
      this.zone.style.left = `${(center - hw) * 100}%`;
      this.zone.style.width = `${hw * 2 * 100}%`;
    }
    const pw = Math.min(hw * 0.55, this.opts.perfectHalfWidth);
    if (this.perfect) {
      this.perfect.style.left = `${(center - pw) * 100}%`;
      this.perfect.style.width = `${pw * 2 * 100}%`;
    }
  }

  private updateCalmUi(): void {
    if (this.calmFill) this.calmFill.style.width = `${Math.round(this.calm)}%`;
    if (this.calmText) this.calmText.textContent = `${Math.round(this.calm)}%`;
  }

  private posAt(now: number): number {
    const elapsed = ((now - this.startTs) / 1000 + this.phase) % this.opts.cycleSec;
    const t = elapsed / this.opts.cycleSec;
    // Triangle wave across the track, ease slightly at the ends.
    const raw = t < 0.5 ? t * 2 : 2 - t * 2;
    return 0.05 + raw * 0.9;
  }

  private frame(now: number): void {
    if (this.finished) return;
    const pos = this.posAt(now);
    // v1.8: move the towel marker with transform (GPU) instead of animating `left` (layout) each frame.
    if (this.marker) this.marker.style.setProperty('--cp-x', `${Math.round(pos * (this.track?.clientWidth ?? 0))}px`);
  }

  /** Programmatically drop (used by test hooks and the big button). */
  drop(): void {
    if (this.finished || !this.running) return;
    const pos = this.posAt(performance.now());
    const diff = Math.abs(pos - 0.5);
    const hw = this.halfWidth;
    if (diff > hw) {
      this.finished = true;
      this.running = false;
      this.opts.onSound?.('miss');
      if (this.hint) this.hint.textContent = 'A little early/late! The towel landed softly beside the bird.';
      this.opts.onResult(false, 'miss');
      return;
    }
    const perfect = diff <= Math.min(hw * 0.55, this.opts.perfectHalfWidth);
    this.finished = true;
    this.running = false;
    this.opts.onSound?.(perfect ? 'tada' : 'capture');
    this.opts.onResult(true, perfect ? 'perfect' : 'good');
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.root.innerHTML = '';
  }
}
