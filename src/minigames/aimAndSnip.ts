import { CalmMeter, clientToSvg, frameDt, touchRadiusUnits, type MistakeKind } from './calm';

/** Minimal gap shape for the snip tap decision. */
export interface GapTapTarget {
  x: number;
  y: number;
  r: number;
  done: boolean;
}

/** What a tap at (x, y) does on the snip board. */
export type SnipTapResult = { kind: 'snip'; index: number } | { kind: 'ignore' } | { kind: 'slip' };

/**
 * v1.53/v1.54: decide what a tap at (x, y) does. It snips the nearest unfinished gap inside the
 * generous touch target, ignores a tap on a gap that was already snipped (its green marker is now
 * invisible, so a stray second tap never counts as a pinch slip), or reports a real miss.
 */
export function classifySnipTap(
  p: { x: number; y: number },
  gaps: ReadonlyArray<GapTapTarget>,
  hitRadius: number,
  radiusOf: (gap: GapTapTarget) => number,
): SnipTapResult {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < gaps.length; i++) {
    const gap = gaps[i];
    if (gap.done) continue;
    const d = Math.hypot(gap.x - p.x, gap.y - p.y);
    if (d <= Math.max(hitRadius, radiusOf(gap) * 1.6) && d < bestD) {
      best = i;
      bestD = d;
    }
  }
  if (best >= 0) return { kind: 'snip', index: best };
  const onDone = gaps.some((g) => g.done && Math.hypot(g.x - p.x, g.y - p.y) <= Math.max(hitRadius, radiusOf(g) * 1.6));
  return onDone ? { kind: 'ignore' } : { kind: 'slip' };
}

export interface AimAndSnipOptions {
  variant: 'stringfoot' | 'unwrap';
  /** 0..1 snip gap multiplier (wider with Curved-Tip Precision Scissors). */
  gapBonus?: number;
  loupe?: boolean;
  bolster?: boolean;
  reducedMotion?: boolean;
  onMistake?: (kind: MistakeKind) => void;
  onSound?: (name: string) => void;
  onComplete: () => void;
}

interface Gap {
  x: number;
  y: number;
  r: number;
  done: boolean;
  el: SVGGElement | null;
  coilEl: SVGElement | null;
}

const NS = 'http://www.w3.org/2000/svg';

/**
 * Template 1: Loupe + curved-tip scissors / unwrap.
 * Tap each glowing green gap to snip the fiber coil (Stringfoot) or vet-wrap band (unwrap day).
 * Tapping the skin/toe instead causes a gentle pinch-slip consequence (never death).
 */
export class AimAndSnipGame {
  private root: HTMLElement;
  private opts: AimAndSnipOptions;
  private svg: SVGSVGElement;
  private gaps: Gap[] = [];
  private calm: CalmMeter;
  private raf = 0;
  private running = true;
  private lastPenaltyAt = 0;
  /** v1.6: wait for the finger to lift after the last snip, so its click never lands on the next step. */
  private pointerDown = false;
  private pendingComplete = false;
  private hint: HTMLElement | null = null;
  private progressEl: HTMLElement | null = null;

  constructor(root: HTMLElement, opts: AimAndSnipOptions) {
    this.root = root;
    this.opts = opts;
    this.calm = new CalmMeter({ bolster: opts.bolster });
    const isString = opts.variant === 'stringfoot';
    const title = isString ? 'Loupe & curved-tip scissors' : 'Unwrap day snip';
    const sub = isString
      ? 'Warm soak done. Find every bright green gap and tap to snip the thread, then lift it away.'
      : 'Snip each green gap to lift the vet wrap band gently. Steady hands!';
    root.innerHTML = `
      <div class="mg-wrap mg-snip">
        <div class="mg-head"><strong>${title}</strong><span class="mg-progress" data-sn-progress>0 / 0 snipped</span></div>
        <div class="mg-sub">${sub}</div>
        ${this.calm.markup()}
        <div class="mg-stage">
          <svg class="mg-svg" viewBox="0 0 320 260" role="img" aria-label="${isString ? 'Pigeon toes with thread coils' : 'Vet wrap bands ready to unwrap'}"></svg>
          <div class="mg-loupe" data-sn-loupe>🔍</div>
        </div>
        <div class="mg-hint" data-sn-hint>${isString ? 'Tap the green gaps, not the toes.' : 'Tap each green gap to snip the wrap band.'}</div>
      </div>`;
    this.hint = root.querySelector('[data-sn-hint]');
    this.progressEl = root.querySelector('[data-sn-progress]');
    this.svg = root.querySelector('svg')!;
    this.calm.bind(root);
    const loupeEl = root.querySelector<HTMLElement>('[data-sn-loupe]');
    if (loupeEl) loupeEl.classList.toggle('loupe-on', !!opts.loupe);
    this.buildScene(isString);
    this.svg.addEventListener('pointerdown', (e) => this.onPointer(e));
    this.svg.addEventListener('pointermove', (e) => this.moveLoupe(e, loupeEl));
    this.svg.addEventListener('pointerup', () => this.onRelease());
    this.svg.addEventListener('pointercancel', () => this.onRelease());
    let lastT = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = frameDt(now, lastT); // v1.6 touch fix: same Calm drain on 60, 90 and 120 Hz screens
      lastT = now;
      this.calm.tick(dt, now);
      this.calm.render(root);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: SVGElement): SVGElementTagNameMap[K] {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (parent) parent.appendChild(node);
    return node;
  }

  private buildScene(isString: boolean): void {
    const svg = this.svg;
    svg.innerHTML = '';
    // Soft backdrop + towel
    this.el('rect', { x: 0, y: 0, width: 320, height: 260, rx: 18, fill: '#fff4e4' }, svg);
    this.el('ellipse', { cx: 160, cy: 230, rx: 132, ry: 22, fill: '#ffe2c4' }, svg);
    // Foot / wrap base
    if (isString) {
      // Three toes + back toe (stylized, cartoon)
      const toePaths = [
        'M160 200 C 150 160, 128 132, 104 96',
        'M160 200 C 158 150, 156 108, 160 70',
        'M160 200 C 172 160, 192 140, 220 108',
        'M150 200 C 130 196, 104 190, 82 168',
      ];
      for (const d of toePaths) {
        this.el('path', { d, fill: 'none', stroke: '#e88d84', 'stroke-width': 17, 'stroke-linecap': 'round' }, svg);
        this.el('path', { d, fill: 'none', stroke: '#ffc0b8', 'stroke-width': 8, 'stroke-linecap': 'round' }, svg);
      }
      // ankle
      this.el('ellipse', { cx: 157, cy: 212, rx: 34, ry: 30, fill: '#e88d84' }, svg);
      this.el('ellipse', { cx: 153, cy: 207, rx: 24, ry: 18, fill: '#ffc7bf' }, svg);
      // Rosy puffiness tint
      this.el('circle', { cx: 108, cy: 106, r: 26, fill: 'rgba(255,120,110,0.18)' }, svg);
      this.el('circle', { cx: 216, cy: 116, r: 24, fill: 'rgba(255,120,110,0.18)' }, svg);
      // Coils + gaps along each toe
      const gapPoints: Array<[number, number]> = [
        [126, 138], [142, 168], [118, 118],
        [158, 132], [158, 96], [160, 80],
        [182, 148], [198, 128], [170, 174],
        [112, 186], [130, 194], [96, 178],
      ];
      // draw coils (thread loops) around the toe segments
      const coilPairs: Array<[number, number, number]> = [
        [126, 138, -0.9], [142, 168, -0.7], [118, 118, -1.1],
        [158, 132, 0.05], [158, 96, 0.02], [160, 80, 0.0],
        [182, 148, 0.95], [198, 128, 0.95], [170, 174, 0.7],
        [112, 186, -1.9], [130, 194, -1.8], [96, 178, -2.0],
      ];
      coilPairs.forEach(([cx, cy, ang], i) => {
        const g = this.el('g', { transform: `translate(${cx} ${cy}) rotate(${(ang * 180) / Math.PI + 30})` }, svg);
        const col = ['#ffd166', '#ff8f7a', '#8ed0f0', '#b9a4e8'][i % 4];
        this.el('ellipse', { cx: 0, cy: 0, rx: 13, ry: 5.5, fill: 'none', stroke: '#5b463c', 'stroke-width': 5.5, opacity: 0.35 }, g);
        const coil = this.el('ellipse', { cx: 0, cy: 0, rx: 12, ry: 5, fill: 'none', stroke: col, 'stroke-width': 3.6 }, g);
        this.el('ellipse', { cx: 0, cy: 0, rx: 12, ry: 5, fill: 'none', stroke: '#fff8e8', 'stroke-width': 1.2, 'stroke-dasharray': '4 6', opacity: 0.85 }, g);
        coil.dataset.coil = String(i);
      });
      this.gaps = gapPoints.map(([x, y]) => ({ x, y, r: 23, done: false, el: null, coilEl: null }));
      // map each gap to nearest coil element by index
      const coils = Array.from(svg.querySelectorAll<SVGElement>('[data-coil]'));
      this.gaps.forEach((g, i) => {
        g.coilEl = coils[i] ?? null;
      });
    } else {
      // Wrapped wing/leg with vet wrap bands; gaps between bands
      const wrapColor = '#45b6a5';
      const limb = this.el('g', {}, svg);
      // limb body
      this.el('ellipse', { cx: 160, cy: 130, rx: 58, ry: 86, fill: '#8ca0b8' }, limb);
      this.el('ellipse', { cx: 150, cy: 118, rx: 40, ry: 62, fill: '#a9b9cd' }, limb);
      const bands = 5;
      this.gaps = [];
      for (let i = 0; i < bands; i++) {
        const y = 62 + i * 34;
        const g = this.el('g', { transform: `translate(160 ${y}) rotate(${i % 2 ? 8 : -8})`, 'data-wrap': i }, limb);
        this.el('rect', { x: -50, y: -11, width: 100, height: 22, rx: 9, fill: wrapColor, stroke: '#2f7f75', 'stroke-width': 2.5 }, g);
        this.el('rect', { x: -46, y: -7, width: 92, height: 5, rx: 2.5, fill: 'rgba(255,255,255,0.4)' }, g);
        // small stars
        for (let s = 0; s < 3; s++) this.el('circle', { cx: -28 + s * 28, cy: 2, r: 3, fill: '#fff4cf', opacity: 0.85 }, g);
        this.gaps.push({ x: i % 2 ? 190 : 130, y: y + 17, r: 24, done: false, el: null, coilEl: g });
      }
    }
    // Interactive gap hit zones on top
    for (const gap of this.gaps) {
      const g = this.el('g', { class: 'snip-gap', transform: `translate(${gap.x} ${gap.y})`, 'data-gap-hit': '1' }, svg) as unknown as SVGGElement;
      const big = this.gapRadius(gap);
      this.el('circle', { cx: 0, cy: 0, r: big * 1.75, fill: 'transparent' }, g);
      this.el('circle', { cx: 0, cy: 0, r: big * 1.5, fill: 'rgba(84,211,140,0.20)', stroke: 'rgba(47,151,137,0.35)', 'stroke-width': 2, 'stroke-dasharray': '5 5' }, g);
      this.el('circle', { cx: 0, cy: 0, r: big * 0.72, fill: '#58d68d', stroke: '#fffdf2', 'stroke-width': 3.5 }, g);
      const sc = this.el('path', { d: 'M -7 -7 L -2 -2 M -2 -7 L -7 -2 M 2 -7 L 7 -2 M 2 -2 L 7 -7', stroke: '#1f5a4a', 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' }, g);
      sc.setAttribute('class', 'snip-shears');
      if (this.opts.loupe) {
        this.el('circle', { cx: 0, cy: 0, r: big * 1.15, fill: 'none', stroke: '#ffe27a', 'stroke-width': 2.5, opacity: 0.9, 'stroke-dasharray': '3 5' }, g);
      }
      gap.el = g;
    }
    this.updateProgress();
  }

  private gapRadius(gap: { r: number }): number {
    const bonus = 1 + Math.max(0, Math.min(0.6, this.opts.gapBonus ?? 0));
    return gap.r * bonus * 0.62;
  }

  private toSvg(e: PointerEvent): { x: number; y: number } {
    return clientToSvg(this.svg, e.clientX, e.clientY, 320, 260);
  }

  private moveLoupe(e: PointerEvent, loupeEl: HTMLElement | null): void {
    if (!loupeEl) return;
    const p = this.toSvg(e);
    loupeEl.style.left = `${(p.x / 320) * 100}%`;
    loupeEl.style.top = `${(p.y / 260) * 100}%`;
  }

  private onPointer(e: PointerEvent): void {
    e.preventDefault();
    // v1.6 touch fix: one finger only, and a finger-sized hit radius on short or landscape screens.
    // After the last snip, extra taps are ignored until the finger lifts and the next step opens.
    if (!this.running || this.pendingComplete || !e.isPrimary) return;
    this.pointerDown = true;
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* noop */ }
    const p = this.toSvg(e);
    const hitRadius = touchRadiusUnits(this.svg, 320, 260, this.gapRadius({ r: 23 }) * 1.7);
    // v1.53: snip the nearest unfinished gap, ignore a tap on an already-snipped gap (its marker is gone), else a pinch slip.
    const tap = classifySnipTap(p, this.gaps, hitRadius, (gap) => this.gapRadius(gap));
    if (tap.kind === 'snip') {
      this.snip(this.gaps[tap.index]);
      return;
    }
    if (tap.kind === 'ignore') return;
    // Tapped the wrong spot (skin/toes/wrap): pinch slip with short cooldown
    const now = performance.now();
    if (now - this.lastPenaltyAt > 1200) {
      this.lastPenaltyAt = now;
      this.calm.startle();
      this.opts.onSound?.('penalty');
      this.opts.onMistake?.('aimPinchSlip');
      if (this.hint) this.hint.textContent = 'Careful! A pinch slip — aim for the glowing green gaps, not the skin.';
    }
  }

  private snip(gap: Gap): void {
    gap.done = true;
    this.opts.onSound?.('snip');
    if (gap.el) {
      gap.el.classList.add('snip-done');
      gap.el.style.transition = 'opacity 240ms ease, transform 240ms ease';
      gap.el.style.opacity = '0';
      const tf = gap.el.getAttribute('transform') ?? '';
      gap.el.setAttribute('transform', `${tf} scale(1.35)`);
    }
    if (gap.coilEl) {
      (gap.coilEl as SVGElement).style.transition = 'transform 320ms ease, opacity 320ms ease';
      gap.coilEl.style.opacity = '0';
    }
    if (this.hint) this.hint.textContent = this.opts.variant === 'stringfoot'
      ? 'Snip! Gently lift the loose thread away with the tweezers.'
      : 'Snip! The wrap band loosens and lifts away.';
    this.updateProgress();
    if (this.gaps.every((g) => g.done)) {
      // v1.6: wait for the finger to lift before completing, so the tap's click never lands on the next step.
      this.pendingComplete = true;
      this.finishIfReleased();
    }
  }

  private onRelease(): void {
    this.pointerDown = false;
    this.finishIfReleased();
  }

  private finishIfReleased(): void {
    if (!this.pendingComplete || this.pointerDown || !this.running) return;
    this.pendingComplete = false;
    this.running = false;
    window.setTimeout(() => {
      if (this.gaps.every((g) => g.done)) this.opts.onComplete();
    }, 380);
  }

  private updateProgress(): void {
    const done = this.gaps.filter((g) => g.done).length;
    if (this.progressEl) this.progressEl.textContent = `${done} / ${this.gaps.length} snipped`;
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.root.innerHTML = '';
  }
}
