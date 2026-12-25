import { BALANCE } from '../data/balance';

/** Soft Calm Meter shared by Care Bench mini-games. Resting a towel over the bird's eyes pauses and refills Calm. */
export class CalmMeter {
  calm = 100;
  resting = false;
  private restUntil = 0;
  private drainMult: number;
  private restCooldownUntil = 0;
  private fillEl: HTMLElement | null = null;
  private restBtn: HTMLButtonElement | null = null;
  private lastPct = -1;
  private lastVisual = '';

  constructor(opts: { bolster?: boolean } = {}) {
    this.drainMult = opts.bolster ? BALANCE.BENCH.bolsterCalmDrainMult : 1;
  }

  tick(dt: number, nowMs: number): void {
    if (this.resting) {
      if (nowMs >= this.restUntil) this.resting = false;
      return;
    }
    this.calm = Math.max(0, Math.min(100, this.calm - BALANCE.BENCH.calmDrainPerSec * this.drainMult * dt));
  }

  rest(nowMs: number): boolean {
    if (this.resting || nowMs < this.restCooldownUntil) return false;
    this.resting = true;
    this.restUntil = nowMs + BALANCE.BENCH.towelRestSec * 1000;
    this.calm = Math.min(100, this.calm + BALANCE.BENCH.towelRestCalmGain);
    this.restCooldownUntil = this.restUntil + 1500;
    return true;
  }

  /** Call after a mistake to model the gentle startle: small calm dip. */
  startle(): void {
    this.calm = Math.max(0, this.calm - 6);
  }

  markup(): string {
    return `
      <div class="calm-meter" data-calm-root>
        <div class="calm-row">
          <span class="calm-label">🌿 Calm</span>
          <div class="calm-bar" role="progressbar" aria-label="Bird calm"><div class="calm-fill" data-calm-fill></div></div>
          <button type="button" class="btn btn-ghost btn-small" data-calm-rest>🧺 Towel rest</button>
        </div>
        <div class="calm-note" data-calm-note>Rest the soft towel over the eyes to pause and refill Calm.</div>
      </div>`;
  }

  bind(root: HTMLElement): void {
    const btn = root.querySelector<HTMLButtonElement>('[data-calm-rest]');
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ok = this.rest(performance.now());
        if (ok) {
          const note = root.querySelector<HTMLElement>('[data-calm-note]');
          if (note) note.textContent = 'Shhh… towel resting. Calm is refilling. Take your time.';
          window.setTimeout(() => {
            const n = root.querySelector<HTMLElement>('[data-calm-note]');
            if (n) n.textContent = 'Rest the soft towel over the eyes to pause and refill Calm.';
          }, BALANCE.BENCH.towelRestSec * 1000);
        }
      });
    }
  }

  render(root: HTMLElement): void {
    // v1.8: cache the elements and write styles only when the shown value changes (was a DOM query + style write every frame).
    if (!this.fillEl) {
      this.fillEl = root.querySelector<HTMLElement>('[data-calm-fill]');
      this.restBtn = root.querySelector<HTMLButtonElement>('[data-calm-rest]');
    }
    const pct = Math.round(this.calm);
    const visual = this.resting ? 'rest' : this.calm > 55 ? 'high' : this.calm > 25 ? 'mid' : 'low';
    if (this.fillEl && (pct !== this.lastPct || visual !== this.lastVisual)) {
      this.fillEl.style.width = `${pct}%`;
      this.fillEl.style.background = visual === 'rest' ? '#7fb7d9' : visual === 'high' ? 'linear-gradient(90deg,#7ed3b2,#45b6a5)' : visual === 'mid' ? 'linear-gradient(90deg,#ffd166,#ffb347)' : 'linear-gradient(90deg,#ff9f8c,#ff7a6b)';
    }
    if (this.restBtn) this.restBtn.disabled = this.resting;
    this.lastPct = pct;
    this.lastVisual = visual;
  }
}

export type MistakeKind = 'aimPinchSlip' | 'traceTensionError' | 'spiralTightWrap' | 'pulseOverfill' | 'pulseRush' | 'wrongScan' | 'dartPush' | 'dartJerk' | 'paintScrub' | 'eyeStartle' | 'soundStartle' | 'cropRush' | 'shockStartle' | 'dabRub';
export type MiniGameTemplate = 'aimAndSnip' | 'alignAndTrace' | 'precisionPulse' | 'rotateAndInspect';

/** True frame time in seconds (clamped) so games drain and fill at the same rate on 60, 90 and 120 Hz screens. */
export function frameDt(nowMs: number, lastMs: number): number {
  return Math.min(0.05, Math.max(0.004, (nowMs - lastMs) / 1000));
}

/** CSS pixels per drawn SVG viewBox unit (the aspect-fitted content, not the element box). */
export function svgUnitPx(svg: SVGSVGElement, vbW: number, vbH: number): number {
  const r = svg.getBoundingClientRect();
  return Math.min(r.width / vbW, r.height / vbH) || 1;
}

/**
 * v1.6 touch fix: map a screen point (clientX / clientY) into viewBox units.
 * When CSS max-height clamps the SVG on short or landscape phones, the drawing is centred with
 * side margins. This maps through the fitted content box, so taps land on what the player sees.
 */
export function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number, vbW: number, vbH: number): { x: number; y: number } {
  const r = svg.getBoundingClientRect();
  const scale = Math.min(r.width / vbW, r.height / vbH) || 1;
  const ox = r.left + (r.width - vbW * scale) / 2;
  const oy = r.top + (r.height - vbH * scale) / 2;
  return { x: (clientX - ox) / scale, y: (clientY - oy) / scale };
}

/** Hit radius in viewBox units that is never smaller than `minPx` on screen, so fingers can hit it on small screens. */
export function touchRadiusUnits(svg: SVGSVGElement, vbW: number, vbH: number, baseUnits: number, minPx = 26): number {
  return Math.max(baseUnits, minPx / svgUnitPx(svg, vbW, vbH));
}

/**
 * v1.6: tap button that ignores "ghost" clicks. A real tap, mouse click or keyboard press always
 * sends a pointerdown on this button first (or has detail 0 for keyboard / assistive tech).
 * A late click carried over from the previous step has neither, so it is ignored.
 */
export function bindTapButton(btn: HTMLElement, handler: () => void): void {
  let armedAt = 0;
  btn.addEventListener('pointerdown', () => { armedAt = performance.now(); });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    const fresh = armedAt > 0 && performance.now() - armedAt < 1500;
    armedAt = 0;
    if (fresh || e.detail === 0) handler();
  });
}
