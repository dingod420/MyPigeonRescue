import { CalmMeter, clientToSvg, frameDt, type MistakeKind } from './calm';

export interface RotateInspectOptions {
  variant: 'bandScan' | 'eggSwap';
  bolster?: boolean;
  reducedMotion?: boolean;
  bandCode?: string;
  onMistake?: (kind: MistakeKind) => void;
  onSound?: (name: string) => void;
  onComplete: () => void;
}

const NS = 'http://www.w3.org/2000/svg';

function randomBandCode(seed = ''): string {
  const letters = ['AU', 'USA', 'GB', 'IF', 'NL', 'BE', 'NPA'][Math.floor((seed.length + Math.random() * 7)) % 7];
  const num = 1000 + Math.floor(Math.random() * 8999);
  return `${letters} ${new Date().getFullYear()} ${num}`;
}

/** Template 4: orbit inspect, drag the feather mask aside, scan the band code / reveal fegg. */
export class RotateInspectGame {
  private root: HTMLElement;
  private opts: RotateInspectOptions;
  private calm: CalmMeter;
  private svg: SVGSVGElement;
  private raf = 0;
  private running = true;
  private maskPos: { x: number; y: number } = { x: 132, y: 64 };
  private maskDragging = false;
  private dragOffset = { x: 0, y: 0 };
  /** v1.6 touch fix: only the first finger drives the mask / band drag. A resting thumb is ignored. */
  private activePointer: number | null = null;
  private maskG: SVGGElement | null = null;
  private revealed = false;
  private bandEl: SVGGElement | null = null;
  private bandRot = -18;
  private code: string;
  private choices: string[] = [];
  private stage: 'reveal' | 'choose' | 'swap' = 'reveal';
  private hint: HTMLElement;
  private actionEl: HTMLElement;

  constructor(root: HTMLElement, opts: RotateInspectOptions) {
    this.root = root;
    this.opts = opts;
    this.calm = new CalmMeter({ bolster: opts.bolster });
    this.code = opts.variant === 'bandScan' ? (opts.bandCode?.trim() ? opts.bandCode.trim() : randomBandCode('seed')) : '';
    const isBand = opts.variant === 'bandScan';
    root.innerHTML = `
      <div class="mg-wrap mg-rotate">
        <div class="mg-head"><strong>${isBand ? 'Band code scan' : 'Egg-to-fegg swap'}</strong><span class="mg-progress" data-ri-step>Drag mask aside</span></div>
        <div class="mg-sub">${isBand
          ? 'Calm hold. Drag the feather mask aside to uncover the stamped band. Flip the band if you need a better look, then pick the matching band code.'
          : 'A bonded pair laid an egg. Drag the feather mask off the nest to tuck a cozy fegg in its place — no squab will hatch.'}</div>
        ${this.calm.markup()}
        <div class="mg-stage"><svg class="mg-svg" viewBox="0 0 320 260" role="img" aria-label="${isBand ? 'Pigeon leg band scan' : 'Egg to fegg swap'}"></svg></div>
        <div class="mg-actions" data-ri-actions></div>
        <div class="mg-hint" data-ri-hint></div>
      </div>`;
    this.svg = root.querySelector('svg')!;
    this.hint = root.querySelector('[data-ri-hint]')!;
    this.actionEl = root.querySelector('[data-ri-actions]')!;
    this.calm.bind(root);
    this.buildScene();
    this.svg.addEventListener('pointerdown', (e) => this.onDown(e));
    this.svg.addEventListener('pointermove', (e) => this.onMove(e));
    this.svg.addEventListener('pointerup', (e) => this.onUp(e));
    this.svg.addEventListener('pointercancel', (e) => this.onUp(e));
    this.hint.textContent = isBand
      ? 'Drag the feather mask away to reveal the band. Then choose the code you see.'
      : 'Drag the feather mask away from the egg.';
    if (isBand) {
      this.choices = this.buildChoices(this.code);
      this.renderChoices();
    } else {
      this.renderSwapButton();
    }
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

  private el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent: SVGElement = this.svg): SVGElementTagNameMap[K] {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    parent.appendChild(n);
    return n;
  }

  private toSvg(e: PointerEvent): { x: number; y: number } {
    return clientToSvg(this.svg, e.clientX, e.clientY, 320, 260);
  }

  private buildScene(): void {
    this.svg.innerHTML = '';
    this.el('rect', { x: 0, y: 0, width: 320, height: 260, rx: 18, fill: '#fff4e4' });
    this.el('ellipse', { cx: 160, cy: 236, rx: 120, ry: 17, fill: '#ffe2c4' });
    if (this.opts.variant === 'bandScan') {
      // Calm pigeon portrait
      this.el('ellipse', { cx: 160, cy: 126, rx: 64, ry: 76, fill: '#8ca0b8', stroke: '#4a5a6e', 'stroke-width': 3 });
      this.el('ellipse', { cx: 154, cy: 136, rx: 44, ry: 52, fill: '#a9b9cd' });
      this.el('circle', { cx: 136, cy: 72, r: 42, fill: '#8ca0b8', stroke: '#4a5a6e', 'stroke-width': 3 });
      this.el('ellipse', { cx: 132, cy: 66, rx: 24, ry: 26, fill: '#65c7b2', opacity: 0.6 });
      this.el('circle', { cx: 152, cy: 62, r: 11, fill: '#fff' });
      this.el('circle', { cx: 155, cy: 63, r: 6, fill: '#3b3b45' });
      this.el('circle', { cx: 157, cy: 61, r: 2, fill: '#fff' });
      this.el('path', { d: 'M 176 68 L 204 76 L 178 84 Z', fill: '#f6b6a8', stroke: '#7a4a40', 'stroke-width': 3, 'stroke-linejoin': 'round' });
      this.el('ellipse', { cx: 186, cy: 84, rx: 13, ry: 10, fill: '#fff6ef' });
      // Leg with metallic band
      this.el('path', { d: 'M 150 196 L 150 222 M 166 196 L 170 224', stroke: '#e88d84', 'stroke-width': 7, 'stroke-linecap': 'round', fill: 'none' });
      // Band group (rotates on horizontal drag). v1.6 touch fix: wider band and a two-line code
      // so the stamped letters stay readable on a phone screen.
      const band = this.el('g', { transform: 'translate(158 206)' }) as unknown as SVGGElement;
      this.el('ellipse', { cx: 0, cy: 0, rx: 42, ry: 23, fill: '#c9ced6', stroke: '#6b7480', 'stroke-width': 3 }, band);
      this.el('ellipse', { cx: 0, cy: 0, rx: 35, ry: 17, fill: '#eef1f5', stroke: '#8f98a4', 'stroke-width': 2 }, band);
      const codeParts = this.code.split(' ');
      const codeHead = codeParts.slice(0, 2).join(' ');
      const codeTail = codeParts.slice(2).join(' ');
      const txt = this.el('text', { x: 0, y: 0, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 800, fill: '#3f4958', 'data-ri-code': '1' }, band);
      const line1 = this.el('tspan', { x: 0, dy: -2 }, txt);
      line1.textContent = codeTail ? `${codeHead} ` : codeHead;
      if (codeTail) {
        const line2 = this.el('tspan', { x: 0, dy: 12 }, txt);
        line2.textContent = codeTail;
      }
      // Turn arrow sits just left of the wider band.
      this.el('path', { d: 'M -64 2 A 64 30 0 0 1 -46 -24', stroke: '#ffb347', 'stroke-width': 4, 'stroke-linecap': 'round', fill: 'none' });
      this.el('path', { d: 'M -52 -24 L -43 -28 L -46 -18', stroke: '#ffb347', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' });
      this.bandEl = band;
    } else {
      // Nest + egg
      this.el('ellipse', { cx: 160, cy: 176, rx: 92, ry: 44, fill: '#b8865a', stroke: '#7f5a3a', 'stroke-width': 3 });
      this.el('ellipse', { cx: 160, cy: 166, rx: 62, ry: 28, fill: '#8d6544' });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.el('rect', { x: 160 + Math.cos(a) * 78 - 18, y: 168 + Math.sin(a) * 34 - 4, width: 36, height: 6, rx: 3, fill: i % 2 ? '#9c7450' : '#d2a878', transform: `rotate(${(a * 180) / Math.PI + 20} ${160 + Math.cos(a) * 78} ${168 + Math.sin(a) * 34})` });
      }
      this.el('ellipse', { cx: 160, cy: 132, rx: 42, ry: 54, fill: '#fff8ec', stroke: '#d8c6aa', 'stroke-width': 3 });
      this.el('circle', { cx: 172, cy: 116, r: 6, fill: '#eadbc2' });
      this.el('circle', { cx: 148, cy: 146, r: 5, fill: '#eadbc2' });
      this.el('text', { x: 160, y: 238, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#7a5b45' }).textContent = 'An egg! Swap in a fegg before it hatches.';
    }
    // Feather mask covering the interesting part
    this.maskPos = this.opts.variant === 'bandScan' ? { x: 158, y: 198 } : { x: 160, y: 138 };
    const g = this.el('g', { transform: `translate(${this.maskPos.x} ${this.maskPos.y})`, style: 'cursor:grab' }) as unknown as SVGGElement;
    const feathers = ['#ffd166', '#ff9f8c', '#8ed0f0', '#b9a4e8', '#7cc7b2'];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const fx = Math.cos(a) * 38;
      const fy = Math.sin(a) * 28;
      this.el('ellipse', { cx: fx, cy: fy, rx: 34, ry: 14, fill: feathers[i % feathers.length], stroke: '#7a5b45', 'stroke-width': 2.5, transform: `rotate(${(a * 180) / Math.PI} ${fx} ${fy})` }, g);
    }
    this.el('circle', { cx: 0, cy: 0, r: 26, fill: '#a9b9cd', stroke: '#5b6c80', 'stroke-width': 3 }, g);
    this.el('text', { x: 0, y: 6, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 800, fill: '#fff' }, g).textContent = '✥';
    this.el('text', { x: 0, y: 62, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#7a5b45' }, g).textContent = 'drag mask';
    this.maskG = g;
  }

  private buildChoices(correct: string): string[] {
    const wrongs = new Set<string>();
    while (wrongs.size < 2) {
      const c = randomBandCode(correct);
      if (c !== correct) wrongs.add(c);
    }
    const all = [correct, ...wrongs];
    // Deterministic shuffle
    for (let i = all.length - 1; i > 0; i--) {
      const j = (correct.length + i * 7) % (i + 1);
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all;
  }

  private renderChoices(): void {
    this.actionEl.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'ri-choices';
    const label = document.createElement('div');
    label.className = 'ri-choices-label';
    label.textContent = 'Which code is stamped on the band?';
    wrap.appendChild(label);
    for (const c of this.choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-option ri-choice';
      btn.textContent = c;
      btn.disabled = !this.revealed;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (this.stage !== 'reveal' && this.stage !== 'choose') return;
        if (!this.revealed) return;
        if (c === this.code) {
          this.opts.onSound?.('tickGood');
          this.stage = 'choose';
          btn.classList.add('correct');
          this.actionEl.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
          (this.root.querySelector('[data-ri-step]') as HTMLElement).textContent = 'Code matched!';
          this.hint.textContent = 'That matches the stamped band! A lost domestic stays in the sanctuary forever.';
          window.setTimeout(() => {
            if (this.running) this.opts.onComplete();
          }, 600);
        } else {
          this.opts.onSound?.('penalty');
          this.calm.startle();
          this.opts.onMistake?.('wrongScan');
          btn.classList.add('wrong');
          this.hint.textContent = 'Not that code — look closely at the band. Drag it left or right to turn it toward the light.';
        }
      });
      wrap.appendChild(btn);
    }
    this.actionEl.appendChild(wrap);
  }

  private renderSwapButton(): void {
    this.actionEl.innerHTML = '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary btn-big';
    btn.textContent = 'Swap for Fegg 🥚';
    btn.disabled = !this.revealed;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!this.revealed || this.stage === 'swap') return;
      this.stage = 'swap';
      this.opts.onSound?.('egg');
      this.hint.textContent = 'Fegg tucked in! No squab will hatch. The pair sits happily on their fegg.';
      btn.disabled = true;
      // Show a pastel fegg in the nest
      this.el('ellipse', { cx: 160, cy: 132, rx: 42, ry: 54, fill: '#fff1cd', stroke: '#e0b85a', 'stroke-width': 3 });
      this.el('circle', { cx: 168, cy: 118, r: 7, fill: '#8fce9a' });
      this.el('circle', { cx: 146, cy: 148, r: 6, fill: '#ff9fc0' });
      this.el('path', { d: 'M 152 82 C 146 66, 158 58, 164 70 C 172 58, 184 66, 170 82 Z', fill: '#6fbf73', stroke: '#3f9460', 'stroke-width': 2.5 });
      window.setTimeout(() => {
        if (this.running) this.opts.onComplete();
      }, 650);
    });
    this.actionEl.appendChild(btn);
  }

  private reveal(): void {
    if (this.revealed) return;
    this.revealed = true;
    this.stage = 'reveal';
    this.maskG?.classList.add('ri-mask-away');
    if (this.maskG) {
      this.maskG.style.transition = 'opacity 260ms ease';
      this.maskG.style.opacity = '0.15';
    }
    (this.root.querySelector('[data-ri-step]') as HTMLElement).textContent = this.opts.variant === 'bandScan' ? 'Read the band code' : 'Reveal the egg';
    this.actionEl.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = false));
    this.opts.onSound?.('sparkle');
    this.hint.textContent = this.opts.variant === 'bandScan'
      ? 'There it is! Drag the band left or right to turn it, then choose the matching code below.'
      : 'There’s the egg! Tap “Swap for Fegg” to tuck a fegg into the nest.';
  }

  private onDown(e: PointerEvent): void {
    e.preventDefault();
    if (!this.running || this.activePointer !== null) return;
    this.activePointer = e.pointerId;
    const p = this.toSvg(e);
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* noop */ }
    const nearMask = Math.hypot(p.x - this.maskPos.x, p.y - this.maskPos.y) <= 92;
    if (!this.revealed && nearMask) {
      this.maskDragging = true;
      this.dragOffset = { x: p.x - this.maskPos.x, y: p.y - this.maskPos.y };
      return;
    }
    // Drag the band horizontally to rotate (orbit inspect feel)
    if (this.revealed && this.opts.variant === 'bandScan' && this.bandEl && Math.hypot(p.x - 158, p.y - 206) <= 70) {
      this.bandDragging = true;
      this.bandStartX = p.x;
      this.bandStartRot = this.bandRot;
    }
  }

  private onMove(e: PointerEvent): void {
    if (!this.running || e.pointerId !== this.activePointer) return;
    const p = this.toSvg(e);
    if (this.maskDragging) {
      this.maskPos = { x: p.x - this.dragOffset.x, y: p.y - this.dragOffset.y };
      this.maskG?.setAttribute('transform', `translate(${this.maskPos.x} ${this.maskPos.y})`);
      const cx = this.opts.variant === 'bandScan' ? 158 : 160;
      const cy = this.opts.variant === 'bandScan' ? 198 : 138;
      if (Math.hypot(this.maskPos.x - cx, this.maskPos.y - cy) > 86) this.reveal();
    } else if (this.bandDragging && this.bandEl) {
      this.bandRot = Math.max(-55, Math.min(55, this.bandStartRot + (p.x - this.bandStartX) * 0.7));
      const sx = Math.cos((this.bandRot * Math.PI) / 180);
      this.bandEl.setAttribute('transform', `translate(158 206) rotate(${this.bandRot}) scale(${Math.max(0.35, Math.abs(sx))} 1)`);
    }
  }

  private onUp(e: PointerEvent): void {
    if (this.activePointer !== e.pointerId) return;
    this.activePointer = null;
    try { this.svg.releasePointerCapture(e.pointerId); } catch { /* noop */ }
    this.maskDragging = false;
    this.bandDragging = false;
  }

  private bandDragging = false;
  private bandStartX = 0;
  private bandStartRot = 0;

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.root.innerHTML = '';
  }
}
