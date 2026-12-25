import { CalmMeter, clientToSvg, frameDt, svgUnitPx, touchRadiusUnits, type MistakeKind } from './calm';

export interface AlignAndTraceOptions {
  variant: 'wing' | 'leg';
  bolster?: boolean;
  reducedMotion?: boolean;
  onMistake?: (kind: MistakeKind) => void;
  onSound?: (name: string) => void;
  onComplete: () => void;
}

interface Pt { x: number; y: number }

const NS = 'http://www.w3.org/2000/svg';

function figure8Points(): Pt[] {
  // Lemniscate (figure-8) across the wing, starting at the centre crossing.
  const pts: Pt[] = [];
  const n = 72;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 160 + 82 * Math.sin(t);
    const y = 178 + 44 * Math.sin(2 * t) * Math.cos(t) * 1.35;
    pts.push({ x, y });
  }
  return pts;
}

function spiralPoints(): Pt[] {
  // Spiral wrap down a leg, starting at the top.
  const pts: Pt[] = [];
  const n = 78;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = 66 + t * 140;
    const x = 160 + 36 * Math.sin(t * Math.PI * 2 * 3.1);
    pts.push({ x, y });
  }
  return pts;
}

/** Template 2: drag limb into ghost outline + trace a figure-8 (wing) or spiral (leg) wrap with live tension. */
export class AlignAndTraceGame {
  private root: HTMLElement;
  private opts: AlignAndTraceOptions;
  private calm: CalmMeter;
  private svg: SVGSVGElement;
  private raf = 0;
  private running = true;
  private phase: 'align' | 'trace' | 'warmth' = 'align';

  // Align phase
  private limbPos: Pt = { x: 84, y: 150 };
  private targetPos: Pt = { x: 214, y: 150 };
  private draggingLimb = false;
  private limbG: SVGGElement | null = null;
  private dragOffset: Pt = { x: 0, y: 0 };
  /** v1.6 touch fix: only the first finger drives the drag / trace. A resting thumb is ignored. */
  private activePointer: number | null = null;

  // Trace phase
  private points: Pt[] = [];
  private progressIdx = 0;
  private tracing = false;
  private progressLine: SVGPolylineElement | null = null;
  private cursorEl: SVGGElement | null = null;
  private guideLine: SVGPolylineElement | null = null;
  private straySince = 0;
  private lastFaultAt = 0;
  private tensionFill: HTMLElement | null = null;

  private stepEl: HTMLElement | null = null;
  private hint: HTMLElement | null = null;

  constructor(root: HTMLElement, opts: AlignAndTraceOptions) {
    this.root = root;
    this.opts = opts;
    this.calm = new CalmMeter({ bolster: opts.bolster });
    const isWing = opts.variant === 'wing';
    root.innerHTML = `
      <div class="mg-wrap mg-trace">
        <div class="mg-head"><strong>${isWing ? 'Figure-8 wing wrap' : 'Splint & spiral leg wrap'}</strong><span class="mg-progress" data-at-step>Step 1 · Align</span></div>
        <div class="mg-sub">${isWing
          ? 'Drape the towel. Drag the wing into the dashed ghost outline, then trace the figure-8 wrap slowly with steady, gentle tension.'
          : 'Cradle the bird in a towel. Align the leg into the ghost outline, snap on the padded splint, then trace a gentle spiral wrap.'}</div>
        ${this.calm.markup()}
        <div class="mg-stage">
          <svg class="mg-svg" viewBox="0 0 320 300" role="img" aria-label="${isWing ? 'Wing wrap mini-game' : 'Leg splint mini-game'}"></svg>
        </div>
        <div class="tension-row"><span>Tension</span><div class="tension-bar"><div class="tension-fill" data-at-tension></div><div class="tension-good"></div></div><span data-at-tension-text class="tension-text">gentle</span></div>
        <div class="mg-hint" data-at-hint></div>
      </div>`;
    this.svg = root.querySelector('svg')!;
    this.stepEl = root.querySelector('[data-at-step]');
    this.hint = root.querySelector('[data-at-hint]');
    this.tensionFill = root.querySelector('[data-at-tension]');
    this.calm.bind(root);
    this.setHint(isWing ? 'Drag the wing so it rests inside the dashed outline.' : 'Drag the leg so it lines up with the dashed ghost outline.');
    this.buildAlignScene();
    this.svg.addEventListener('pointerdown', (e) => this.onDown(e));
    this.svg.addEventListener('pointermove', (e) => this.onMove(e));
    this.svg.addEventListener('pointerup', (e) => this.onUp(e));
    this.svg.addEventListener('pointercancel', (e) => this.onUp(e));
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

  private toSvg(e: PointerEvent): Pt {
    return clientToSvg(this.svg, e.clientX, e.clientY, 320, 300);
  }

  private setHint(t: string): void {
    if (this.hint) this.hint.textContent = t;
  }

  private setStep(t: string): void {
    if (this.stepEl) this.stepEl.textContent = t;
  }

  private drawLimbIcon(g: SVGGElement, isWing: boolean): void {
    if (isWing) {
      this.el('ellipse', { cx: 0, cy: 0, rx: 34, ry: 62, fill: '#8ca0b8', stroke: '#4a5a6e', 'stroke-width': 3 }, g);
      this.el('ellipse', { cx: -8, cy: -8, rx: 22, ry: 44, fill: '#a9b9cd' }, g);
      this.el('path', { d: 'M 14 -22 C 42 -16, 54 6, 42 30 C 34 46, 12 50, -2 46', fill: 'none', stroke: '#3e4c5f', 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
      this.el('path', { d: 'M -22 -6 L -44 4 M -20 10 L -42 20 M -14 26 L -32 38', stroke: '#3e4c5f', 'stroke-width': 4, 'stroke-linecap': 'round', fill: 'none' }, g);
    } else {
      this.el('path', { d: 'M 0 -64 C 20 -40, 22 10, 12 50', fill: 'none', stroke: '#e88d84', 'stroke-width': 15, 'stroke-linecap': 'round' }, g);
      this.el('path', { d: 'M 10 48 L 36 62 M 8 48 L 26 72 M 6 48 L 12 74', fill: 'none', stroke: '#e88d84', 'stroke-width': 7, 'stroke-linecap': 'round' }, g);
      this.el('circle', { cx: 0, cy: -66, r: 12, fill: '#ffc7bf' }, g);
    }
  }

  private buildAlignScene(): void {
    this.phase = 'align';
    const isWing = this.opts.variant === 'wing';
    this.svg.innerHTML = '';
    this.el('rect', { x: 0, y: 0, width: 320, height: 300, rx: 18, fill: '#fff4e4' }, this.svg);
    this.el('ellipse', { cx: 160, cy: 268, rx: 118, ry: 16, fill: '#ffe2c4' }, this.svg);
    // Ghost outline at target position
    const ghost = this.el('g', { transform: `translate(${this.targetPos.x} ${this.targetPos.y})`, opacity: 0.65 }, this.svg);
    this.drawLimbIcon(ghost, isWing);
    for (const child of Array.from(ghost.children)) {
      child.setAttribute('fill', child.getAttribute('fill') === 'none' ? 'none' : 'rgba(127,199,181,0.18)');
      child.setAttribute('stroke', '#2f9789');
      child.setAttribute('stroke-width', '3');
      child.setAttribute('stroke-dasharray', '7 6');
    }
    // Dashed drop spot ring
    this.el('circle', { cx: this.targetPos.x, cy: this.targetPos.y, r: 76, fill: 'rgba(127,199,181,0.08)', stroke: '#7cc7b2', 'stroke-width': 2.5, 'stroke-dasharray': '8 8' }, this.svg);
    // Draggable limb
    const g = this.el('g', { transform: `translate(${this.limbPos.x} ${this.limbPos.y})`, class: 'at-limb' }, this.svg) as unknown as SVGGElement;
    const halo = this.el('circle', { cx: 0, cy: 0, r: 66, fill: 'rgba(255,209,102,0.18)', stroke: '#ffd166', 'stroke-width': 3, 'stroke-dasharray': '5 5' }, g);
    void halo;
    this.drawLimbIcon(g, isWing);
    this.el('text', { x: 0, y: 96, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#7a5b45' }, g).textContent = 'drag me';
    this.limbG = g;
    this.setStep(isWing ? 'Step 1 · Align wing' : 'Step 1 · Align leg');
  }

  private buildTraceScene(): void {
    this.phase = 'trace';
    const isWing = this.opts.variant === 'wing';
    this.points = isWing ? figure8Points() : spiralPoints();
    this.progressIdx = 0;
    this.tracing = false;
    this.svg.innerHTML = '';
    this.el('rect', { x: 0, y: 0, width: 320, height: 300, rx: 18, fill: '#fff4e4' }, this.svg);
    this.el('ellipse', { cx: 160, cy: 278, rx: 122, ry: 14, fill: '#ffe2c4' }, this.svg);
    if (isWing) {
      // Wing under the wrap
      const w = this.el('g', { transform: 'translate(160 150)' }, this.svg);
      this.el('ellipse', { cx: 0, cy: 10, rx: 46, ry: 70, fill: '#8ca0b8', stroke: '#4a5a6e', 'stroke-width': 3 }, w);
      this.el('ellipse', { cx: -8, cy: 2, rx: 30, ry: 50, fill: '#a9b9cd' }, w);
    } else {
      // Leg + splint under the wrap
      this.el('path', { d: 'M 160 52 C 178 92, 168 150, 160 214', fill: 'none', stroke: '#e88d84', 'stroke-width': 25, 'stroke-linecap': 'round' }, this.svg);
      this.el('path', { d: 'M 160 208 L 190 228 M 158 208 L 174 240 M 156 208 L 156 242', fill: 'none', stroke: '#e88d84', 'stroke-width': 9, 'stroke-linecap': 'round' }, this.svg);
      // foam splint
      this.el('rect', { x: 169, y: 92, width: 15, height: 108, rx: 7, fill: '#ffd166', stroke: '#a8792a', 'stroke-width': 2.5, transform: 'rotate(4 160 150)' }, this.svg);
      this.el('rect', { x: 137, y: 92, width: 15, height: 108, rx: 7, fill: '#ffd166', stroke: '#a8792a', 'stroke-width': 2.5, transform: 'rotate(4 160 150)' }, this.svg);
    }
    // Guide path
    const guidePts = this.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    this.guideLine = this.el('polyline', { points: guidePts, fill: 'none', stroke: '#7cc7b2', 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.35, 'stroke-dasharray': '10 9' }, this.svg);
    this.progressLine = this.el('polyline', { points: `${this.points[0].x},${this.points[0].y}`, fill: 'none', stroke: isWing ? '#45b6a5' : '#ff9f8c', 'stroke-width': 11, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, this.svg);
    // Start pin
    const s = this.points[0];
    this.el('circle', { cx: s.x, cy: s.y, r: 15, fill: 'rgba(255,209,102,0.35)' }, this.svg);
    this.el('circle', { cx: s.x, cy: s.y, r: 7, fill: '#ffd166', stroke: '#8a6a2a', 'stroke-width': 2 }, this.svg);
    // Cursor
    const cur = this.el('g', { transform: `translate(${s.x} ${s.y})` }, this.svg) as unknown as SVGGElement;
    this.el('circle', { cx: 0, cy: 0, r: 22, fill: 'rgba(255,255,255,0.4)' }, cur);
    this.el('circle', { cx: 0, cy: 0, r: 16, fill: '#ff8066', stroke: '#fffdf2', 'stroke-width': 3.5 }, cur);
    this.el('text', { x: 0, y: 5, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 800, fill: '#fff' }, cur).textContent = '✌';
    this.cursorEl = cur;
    this.setTension(0, 'gentle');
    this.setHint(isWing
      ? 'Press the glowing pin and trace the figure-8 slowly. Stay on the path!'
      : 'Press the glowing pin and trace the spiral wrap gently. Keep the tension soft.');
    this.setStep(isWing ? 'Step 2 · Trace figure-8' : 'Step 2 · Trace spiral wrap');
  }

  private setTension(value: number, label: string): void {
    if (this.tensionFill) {
      this.tensionFill.style.width = `${Math.max(0, Math.min(1, value)) * 100}%`;
      this.tensionFill.style.background = value > 0.78 ? '#ff8066' : value > 0.5 ? '#ffd166' : '#45b6a5';
    }
    const txt = this.root.querySelector<HTMLElement>('[data-at-tension-text]');
    if (txt) txt.textContent = label;
  }

  private onDown(e: PointerEvent): void {
    e.preventDefault();
    if (!this.running || this.activePointer !== null) return;
    this.activePointer = e.pointerId;
    const p = this.toSvg(e);
    // v1.6 touch fix: grab / start radii keep a finger-sized minimum on short or landscape screens.
    const px = svgUnitPx(this.svg, 320, 300);
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* noop */ }
    if (this.phase === 'align') {
      const d = Math.hypot(p.x - this.limbPos.x, p.y - this.limbPos.y);
      if (d <= Math.max(88, 34 / px)) {
        this.draggingLimb = true;
        this.dragOffset = { x: p.x - this.limbPos.x, y: p.y - this.limbPos.y };
      } else {
        this.setHint('Grab the wing/leg with the yellow dashed ring and drag it to the ghost outline.');
      }
    } else if (this.phase === 'trace') {
      if (this.progressIdx === 0) {
        const s = this.points[0];
        if (Math.hypot(p.x - s.x, p.y - s.y) <= Math.max(44, 26 / px)) {
          this.tracing = true;
          this.straySince = 0;
          this.advanceTrace(p, e.timeStamp);
        } else {
          this.setHint('Start at the glowing yellow pin, then follow the dashed path.');
        }
      } else {
        const c = this.points[this.progressIdx];
        if (Math.hypot(p.x - c.x, p.y - c.y) <= Math.max(56, 26 / px)) {
          this.tracing = true;
          this.straySince = 0;
        } else {
          this.setHint('Resume from the orange marker where you stopped.');
        }
      }
    } else if (this.phase === 'warmth') {
      this.onWarmthTap(p);
    }
  }

  private onMove(e: PointerEvent): void {
    if (!this.running || e.pointerId !== this.activePointer) return;
    const p = this.toSvg(e);
    if (this.phase === 'align' && this.draggingLimb) {
      this.limbPos = { x: p.x - this.dragOffset.x, y: p.y - this.dragOffset.y };
      this.limbPos.x = Math.max(70, Math.min(250, this.limbPos.x));
      this.limbPos.y = Math.max(90, Math.min(245, this.limbPos.y));
      if (this.limbG) this.limbG.setAttribute('transform', `translate(${this.limbPos.x} ${this.limbPos.y})`);
    } else if (this.phase === 'trace' && this.tracing) {
      e.preventDefault();
      this.advanceTrace(p, e.timeStamp);
    }
  }

  private onUp(e: PointerEvent): void {
    if (this.activePointer !== e.pointerId) return;
    this.activePointer = null;
    if (!this.running) return;
    try { this.svg.releasePointerCapture(e.pointerId); } catch { /* noop */ }
    if (this.phase === 'align' && this.draggingLimb) {
      this.draggingLimb = false;
      const d = Math.hypot(this.limbPos.x - this.targetPos.x, this.limbPos.y - this.targetPos.y);
      if (d <= 42) {
        if (this.limbG) this.limbG.setAttribute('transform', `translate(${this.targetPos.x} ${this.targetPos.y})`);
        this.opts.onSound?.('tickGood');
        this.setHint(this.opts.variant === 'leg' ? 'Padded splint snapped on! Now trace the spiral wrap.' : 'Wing aligned! Now trace the figure-8 wrap.');
        window.setTimeout(() => {
          if (this.running && this.phase === 'align') this.buildTraceScene();
        }, 420);
      } else {
        this.setHint('Almost! Drag the limb closer to the dashed ghost outline.');
      }
    } else if (this.phase === 'trace' && this.tracing) {
      this.tracing = false;
    }
  }

  private nearestAheadIndex(p: Pt, maxDist: number): { idx: number; dist: number } {
    let bestIdx = this.progressIdx;
    let bestDist = Infinity;
    const maxAhead = Math.min(this.points.length - 1, this.progressIdx + Math.max(10, Math.ceil(maxDist / 5.5)));
    for (let i = this.progressIdx; i <= maxAhead; i++) {
      const q = this.points[i];
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    return { idx: bestIdx, dist: bestDist };
  }

  private advanceTrace(p: Pt, timeStamp: number): void {
    // v1.6 touch fix: wrap tolerance stays finger-sized on short or landscape screens.
    const tol = touchRadiusUnits(this.svg, 320, 300, 42);
    const { idx, dist } = this.nearestAheadIndex(p, tol);
    if (dist > tol) {
      // Strayed from the path while pressing: warn, then fault after a short grace period.
      if (this.straySince === 0) this.straySince = timeStamp || performance.now();
      const now = timeStamp || performance.now();
      const stay = now - this.straySince > 260;
      this.setTension(1, 'too tight!');
      if (stay) {
        this.straySince = 0;
        this.tracing = false;
        this.progressIdx = 0;
        this.resetTraceVisual();
        const nowMs = performance.now();
        if (nowMs - this.lastFaultAt > 900) {
          this.lastFaultAt = nowMs;
          this.calm.startle();
          this.opts.onSound?.('penalty');
          this.opts.onMistake?.(this.opts.variant === 'leg' ? 'spiralTightWrap' : 'traceTensionError');
        }
        this.setHint(this.opts.variant === 'leg'
          ? 'Too tight! A wrap that squeezes can cut circulation. Let’s re-wrap slowly and gently.'
          : 'Tension jumped! Shake it off and re-wrap with a slow, steady figure-8.');
      }
      return;
    }
    this.straySince = 0;
    if (idx > this.progressIdx) {
      this.progressIdx = idx;
      const drawn = this.points.slice(0, this.progressIdx + 1).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
      if (this.progressLine) this.progressLine.setAttribute('points', drawn);
    }
    const c = this.points[this.progressIdx];
    if (this.cursorEl) this.cursorEl.setAttribute('transform', `translate(${c.x} ${c.y})`);
    // Live tension band reflects how far the pointer wanders from the guide
    const tension = Math.min(1, dist / tol);
    this.setTension(tension, tension > 0.72 ? 'too tight!' : tension > 0.45 ? 'careful' : 'gentle');
    if (this.progressIdx >= this.points.length - 1) {
      this.tracing = false;
      if (this.opts.variant === 'leg') {
        this.opts.onSound?.('tickGood');
        window.setTimeout(() => {
          if (this.running) this.buildWarmthScene();
        }, 280);
      } else {
        this.opts.onSound?.('tickGood');
        this.setHint('Pretty figure-8! Check the crop and breathing — all steady.');
        window.setTimeout(() => {
          if (this.running) this.opts.onComplete();
        }, 520);
      }
    }
  }

  private resetTraceVisual(): void {
    const s = this.points[0];
    if (this.progressLine) this.progressLine.setAttribute('points', `${s.x},${s.y}`);
    if (this.cursorEl) this.cursorEl.setAttribute('transform', `translate(${s.x} ${s.y})`);
    this.setTension(0, 'gentle');
  }

  private buildWarmthScene(): void {
    this.phase = 'warmth';
    this.svg.innerHTML = '';
    this.el('rect', { x: 0, y: 0, width: 320, height: 300, rx: 18, fill: '#fff4e4' }, this.svg);
    this.el('text', { x: 160, y: 42, 'text-anchor': 'middle', 'font-size': 19, 'font-weight': 800, fill: '#5b463c' }, this.svg).textContent = 'Toe warmth check';
    this.el('text', { x: 160, y: 68, 'text-anchor': 'middle', 'font-size': 14, fill: '#7a5b45' }, this.svg).textContent = 'Tap the pair of toes that look warm and pink.';
    // Warm toes (correct)
    const warm = this.el('g', { transform: 'translate(92 176)', class: 'warm-toes', 'data-warm-good': '1', style: 'cursor:pointer' }, this.svg);
    this.el('circle', { cx: 0, cy: 0, r: 62, fill: 'rgba(255,160,150,0.2)' }, warm);
    for (let i = 0; i < 3; i++) {
      this.el('path', { d: `M ${-22 + i * 22} 40 C ${-28 + i * 22} 10, ${-14 + i * 22} -18, ${-6 + i * 22} -38`, fill: 'none', stroke: '#ff8f84', 'stroke-width': 13, 'stroke-linecap': 'round' }, warm);
      this.el('circle', { cx: -6 + i * 22, cy: -40, r: 9, fill: '#ffb3aa' }, warm);
    }
    this.el('circle', { cx: 0, cy: 44, r: 26, fill: '#ff8f84' }, warm);
    this.el('text', { x: 0, y: 90, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#b8584c' }, warm).textContent = 'toasty pink';
    // Pale/cool toes (wrong)
    const cool = this.el('g', { transform: 'translate(228 176)', 'data-warm-bad': '1', style: 'cursor:pointer' }, this.svg);
    this.el('circle', { cx: 0, cy: 0, r: 62, fill: 'rgba(160,200,235,0.18)' }, cool);
    for (let i = 0; i < 3; i++) {
      this.el('path', { d: `M ${-22 + i * 22} 40 C ${-28 + i * 22} 10, ${-14 + i * 22} -18, ${-6 + i * 22} -38`, fill: 'none', stroke: '#9fc4dc', 'stroke-width': 13, 'stroke-linecap': 'round' }, cool);
      this.el('circle', { cx: -6 + i * 22, cy: -40, r: 9, fill: '#c9e2f2' }, cool);
    }
    this.el('circle', { cx: 0, cy: 44, r: 26, fill: '#9fc4dc' }, cool);
    this.el('text', { x: 0, y: 90, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#5e88a3' }, cool).textContent = 'cool pale';
    this.setStep('Step 3 · Toe warmth');
    this.setHint('Warm, pink toes mean the wrap is not too tight.');
  }

  private onWarmthTap(p: Pt): void {
    const good = Math.hypot(p.x - 92, p.y - 200) <= 76;
    const bad = Math.hypot(p.x - 228, p.y - 200) <= 76;
    if (good) {
      this.opts.onSound?.('tickGood');
      this.running = false;
      this.setHint('Toes are warm and pink! Circulation looks good.');
      window.setTimeout(() => this.opts.onComplete(), 420);
    } else if (bad) {
      const now = performance.now();
      if (now - this.lastFaultAt > 900) {
        this.lastFaultAt = now;
        this.calm.startle();
        this.opts.onSound?.('penalty');
        this.opts.onMistake?.('spiralTightWrap');
      }
      this.setHint('Those toes look pale and cool — that wrap is too tight. Check the warm pink toes instead.');
    }
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.root.innerHTML = '';
  }
}
