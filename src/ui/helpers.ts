import { CATALOG, ITEM_TIERS, itemTier } from '../data/catalog';
import { FOODS } from '../data/foods';
import { MORPHS } from '../data/breeds';
import type { FoodId, ItemTier, MorphId } from '../state/types';

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function qs<T extends HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector(sel);
  if (!el) throw new Error(`Missing element: ${sel}`);
  return el as T;
}

export function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function barHtml(value: number, cls = ''): string {
  return `<div class="bar ${cls}" role="progressbar"><div class="bar-fill" style="width:${Math.round(clamp01(value / 100) * 100)}%"></div></div>`;
}

export function morphName(morph: MorphId): string {
  return MORPHS[morph]?.name ?? morph;
}

export function morphEmoji(morph: MorphId): string {
  return MORPHS[morph]?.fancy ? '🦚' : '🐦';
}

export function foodEmoji(id: FoodId): string {
  return FOODS[id]?.emoji ?? '🌾';
}

export function foodShort(id: FoodId): string {
  return FOODS[id]?.shortName ?? id;
}

export function itemName(id: string): string {
  return CATALOG[id]?.name ?? id.replace(/_/g, ' ');
}

export function itemEmoji(id: string): string {
  return CATALOG[id]?.emoji ?? '📦';
}

export function itemBlurb(id: string): string {
  return CATALOG[id]?.blurb ?? '';
}

export function showToast(text: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info', icon = '💬', onClick?: () => void): void {
  const root = document.getElementById('toast-root');
  if (!root) return;
  // v1.56: with a modal or sheet open, toasts dock at the top; keep only the newest one so they never
  // stack down over the sheet header or its close button.
  if (document.querySelector('.modal-backdrop, #bench-root.open, #capture-root.open, #fegg-root.open')) root.replaceChildren();
  else while (root.children.length >= 3) root.removeChild(root.firstElementChild!);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `toast toast-${tone}`;
  el.innerHTML = `<span class="toast-icon">${esc(icon)}</span><span class="toast-text">${esc(text)}</span>`;
  const remove = () => {
    el.classList.add('toast-out');
    window.setTimeout(() => el.remove(), 240);
  };
  el.addEventListener('click', () => {
    if (onClick) onClick();
    remove();
  });
  root.appendChild(el);
  window.setTimeout(remove, 4600);
}

/** Tiny inline SVG pigeon portrait tinted with morph palette. Used on bird cards. */
export function birdPortrait(morph: MorphId, opts: { className?: string; emoji?: boolean } = {}): string {
  const def = MORPHS[morph];
  const body = def?.base ?? '#8ca0b8';
  const wing = def?.wing ?? '#6f8299';
  const accent = def?.neck ?? '#5a6c80';
  if (opts.emoji) {
    return `<span class="bird-portrait-emoji ${opts.className ?? ''}">${esc(def?.fancy ? '🦚' : '🐦')}</span>`;
  }
  return `<svg class="bird-portrait ${opts.className ?? ''}" viewBox="0 0 96 96" role="img" aria-label="${esc(def?.name ?? 'Pigeon')}">
    <circle cx="48" cy="48" r="46" fill="#fff4e4"/>
    <ellipse cx="50" cy="58" rx="26" ry="28" fill="${body}" stroke="#4a362c" stroke-width="3"/>
    <ellipse cx="42" cy="60" rx="16" ry="19" fill="${wing}" stroke="#4a362c" stroke-width="2.5"/>
    <circle cx="40" cy="34" r="18" fill="${body}" stroke="#4a362c" stroke-width="3"/>
    <ellipse cx="37" cy="30" rx="9" ry="10" fill="${accent}" opacity="0.65"/>
    <circle cx="44" cy="30" r="4.2" fill="#fff"/><circle cx="45.2" cy="30.6" r="2.4" fill="#333"/>
    <path d="M52 34 L64 38 L52 43 Z" fill="#f6b6a8" stroke="#7a4a40" stroke-width="2" stroke-linejoin="round"/>
    <ellipse cx="56" cy="42" rx="5.5" ry="4" fill="#fff6ef" stroke="#7a4a40" stroke-width="1.5"/>
    <path d="M46 84 L46 92 M52 84 L54 92" stroke="#e88d84" stroke-width="3.4" stroke-linecap="round"/>
  </svg>`;
}

/** v1.5: coloured rank pill for items (green = Common, blue = Rare, gold = Legendary). */
export function tierBadge(tier: ItemTier): string {
  const meta = ITEM_TIERS[tier];
  return `<span class="tier-badge tier-${tier}" title="${esc(meta.blurb)}">${meta.name}</span>`;
}

/** v1.5: rank pill for a catalog item id. */
export function itemTierBadge(itemId: string): string {
  return tierBadge(itemTier(itemId));
}

/** v1.5: short reward note for toast text, e.g. " (+5 XP, +1 RP)". */
export function rewardNote(r: { xpGained?: number; rpGained?: number }): string {
  const parts: string[] = [];
  if ((r.xpGained ?? 0) > 0) parts.push(`+${r.xpGained} XP`);
  if ((r.rpGained ?? 0) > 0) parts.push(`+${r.rpGained} RP`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}
