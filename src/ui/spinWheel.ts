import { CATALOG, LEGENDARY_POOL } from '../data/catalog';
import type { ItemTier } from '../state/types';

/**
 * v1.6: the wheel of chance. A casino-style prize wheel: wedges, pegs, a pointer at 12 o'clock and a centre hub.
 * The store has already rolled the item; the wheel spins and lands with the won wedge under the pointer.
 */

export interface WheelSegment {
  icon: string;
  /** Short word under the icon (Epic tier wheel only). */
  word?: string;
  fill: string;
  tier: ItemTier;
}

export interface WheelSpec {
  segments: WheelSegment[];
  /** Index of the winning wedge in `segments`. */
  winIndex: number;
}

/** Wheel face geometry in viewBox units (viewBox 0 0 300 300). */
export const WHEEL_SIZE = 300;
export const WHEEL_RIM_R = 146;
export const WHEEL_PEG_R = 137;
export const WHEEL_FACE_R = 130;

const GOLD_A = '#ffd75e';
const GOLD_B = '#fff0b8';
const MINT_A = '#8adcc9';
const MINT_B = '#c9f1e7';
const EPIC_FILL: Record<ItemTier, string> = { gold: '#ffd24d', blue: '#93c5ff', green: '#abe3a4' };
const EPIC_ICON: Record<ItemTier, string> = { gold: '🌟', blue: '💎', green: '🎁' };
const EPIC_WORD: Record<ItemTier, string> = { gold: 'GOLD', blue: 'RARE', green: 'COMMON' };

/** Epic wheel layout: 2 gold, 4 blue, 4 green wedges match the 20% / 40% / 40% Epic Spin odds. */
export const EPIC_WHEEL_TIERS: ItemTier[] = ['blue', 'green', 'gold', 'blue', 'green', 'blue', 'green', 'blue', 'green', 'gold'];

/** Legendary wheel: one wedge per Legendary pool item. Decor wedges are gold, Mystery Crates are mint. */
export function legendaryWheel(itemId: string): WheelSpec {
  const segments: WheelSegment[] = LEGENDARY_POOL.map((e, i) => {
    const crate = e.id.startsWith('mystery_crate_');
    return {
      icon: CATALOG[e.id]?.emoji ?? '🌟',
      fill: crate ? (i % 2 ? MINT_B : MINT_A) : (i % 2 ? GOLD_B : GOLD_A),
      tier: 'gold',
    };
  });
  const found = LEGENDARY_POOL.findIndex((e) => e.id === itemId);
  return { segments, winIndex: found >= 0 ? found : 0 };
}

/** Epic wheel: tier wedges; the pointer lands on a wedge of the tier that was won. */
export function epicWheel(tier: ItemTier): WheelSpec {
  const segments: WheelSegment[] = EPIC_WHEEL_TIERS.map((t) => ({ icon: EPIC_ICON[t], word: EPIC_WORD[t], fill: EPIC_FILL[t], tier: t }));
  const found = EPIC_WHEEL_TIERS.indexOf(tier);
  return { segments, winIndex: found >= 0 ? found : 0 };
}

/** Wedge outline path. Angles are degrees clockwise from 12 o'clock. */
export function wedgePath(c: number, r: number, a0Deg: number, a1Deg: number): string {
  const pt = (a: number): [number, number] => {
    const rad = (a * Math.PI) / 180;
    return [c + r * Math.sin(rad), c - r * Math.cos(rad)];
  };
  const [x0, y0] = pt(a0Deg);
  const [x1, y1] = pt(a1Deg);
  const large = a1Deg - a0Deg > 180 ? 1 : 0;
  return `M ${c} ${c} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

/** The rotating wheel face as SVG markup. The winning wedge gets data-seg so CSS can highlight it at the stop. */
export function wheelFaceSvg(spec: WheelSpec): string {
  const c = WHEEL_SIZE / 2;
  const n = spec.segments.length;
  const step = 360 / n;
  const wedges: string[] = [];
  const words: string[] = [];
  const icons: string[] = [];
  spec.segments.forEach((s, i) => {
    wedges.push(`<path class="wheel-wedge" data-seg="${i}" d="${wedgePath(c, WHEEL_FACE_R, i * step, (i + 1) * step)}" fill="${s.fill}"/>`);
    const mid = ((i + 0.5) * step).toFixed(3);
    const word = s.word ? `<text class="wheel-word" x="${c}" y="${(c - 106).toFixed(2)}">${s.word}</text>` : '';
    words.push(`<g transform="rotate(${mid} ${c} ${c})">${word}</g>`);
    icons.push(`<g transform="rotate(${mid} ${c} ${c})"><text class="wheel-emoji" x="${c}" y="${(c - (s.word ? 72 : 84)).toFixed(2)}">${s.icon}</text></g>`);
  });
  const pegs: string[] = [];
  for (let k = 0; k < n; k++) {
    const rad = (k * step * Math.PI) / 180;
    pegs.push(`<circle class="wheel-peg" cx="${(c + WHEEL_PEG_R * Math.sin(rad)).toFixed(2)}" cy="${(c - WHEEL_PEG_R * Math.cos(rad)).toFixed(2)}" r="3.4"/>`);
  }
  return `<svg viewBox="0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}" aria-hidden="true" focusable="false">
    <circle cx="${c}" cy="${c}" r="${WHEEL_RIM_R}" fill="#5b3d12"/>
    <circle cx="${c}" cy="${c}" r="${WHEEL_RIM_R - 6}" fill="#c8922a"/>
    ${wedges.join('')}
    ${words.join('')}
    ${icons.join('')}
    <circle cx="${c}" cy="${c}" r="${WHEEL_FACE_R}" fill="none" stroke="#5b3d12" stroke-width="3"/>
    ${pegs.join('')}
  </svg>`;
}

/** Pointer (flapper) at 12 o'clock: gold pin with an ink outline, tip pointing down into the wedges. */
export const WHEEL_POINTER_SVG = `<svg viewBox="0 0 40 64" aria-hidden="true" focusable="false"><path d="M20 61 C16 46 5 38 5 21 A15 15 0 1 1 35 21 C35 38 24 46 20 61 Z" fill="#ffd75e" stroke="#3e2f2a" stroke-width="3.5" stroke-linejoin="round"/><circle cx="20" cy="21" r="5.5" fill="#fff3c4" stroke="#3e2f2a" stroke-width="2.5"/></svg>`;

/** Total rotation (degrees, clockwise) that puts the winning wedge centre under the top pointer. */
export function landingAngle(stepDeg: number, winIndex: number, jitter: number, turns: number): number {
  const center = (winIndex + 0.5) * stepDeg + (jitter - 0.5) * stepDeg * 0.56;
  return turns * 360 - center;
}

const SPIN_ACCEL = 0.09;
const SPIN_POWER = 2.1;
const SPIN_END_SPEED = 0.008;

function peakSpeed(): number {
  const a = SPIN_ACCEL, p = SPIN_POWER, vEnd = SPIN_END_SPEED;
  return (1 - ((1 - a) * vEnd * p) / (p + 1)) / (0.5 * a + (1 - a) / (p + 1));
}

/**
 * Spin easing over t in [0, 1]: a short snap up to full speed, then a long, smooth slow-down to the stop.
 * Distance fraction: d(0) = 0, d(1) = 1.
 */
export function spinProgress(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const a = SPIN_ACCEL, p = SPIN_POWER, vEnd = SPIN_END_SPEED;
  const v1 = peakSpeed();
  if (c <= a) return (0.5 * v1 * c * c) / a;
  const u = (c - a) / (1 - a);
  const s = 1 - u;
  return 0.5 * v1 * a + (1 - a) * (vEnd * u + ((v1 - vEnd) * (1 - Math.pow(s, p + 1))) / (p + 1));
}
