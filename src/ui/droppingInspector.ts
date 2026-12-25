import {
  DROPPINGS,
  DROPPING_IDS,
  DROPPING_ICON_GLYPHS,
  DROPPING_SHAPE_GLYPHS,
  TIDY_SWEEP_MARKER,
  droppingFor,
  isDroppingTypeId,
} from '../data/droppings';
import type { DroppingTypeId, Mess } from '../state/types';

/**
 * v1.12: Stylized Droppings ("Poo") Inspector cards.
 * - Abstract cel-shaded SVG diagrams only: rounded shapes, high-contrast ink outlines, zero photorealism.
 * - Colorblind-safe: every card pairs its color with a distinct shape badge, overlay icon glyph and short label.
 * - All data here is static catalogue content (no user text), so markup is built from trusted constants.
 */

const INK = '#2B2129';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function droppingShapeGlyph(typeId: DroppingTypeId): string {
  const def = droppingFor(typeId);
  return DROPPING_SHAPE_GLYPHS[def.shapeTag] ?? '●';
}

export function droppingIconGlyph(typeId: DroppingTypeId): string {
  const def = droppingFor(typeId);
  return DROPPING_ICON_GLYPHS[def.iconId] ?? '•';
}

/** Abstract cel-shaded SVG diagram for one stylized dropping clue card. */
export function droppingDiagramSvg(typeId: DroppingTypeId): string {
  const def = droppingFor(typeId);
  let art = '';
  switch (typeId) {
    case 'healthy_firm':
      art = `
        <ellipse cx="60" cy="71" rx="34" ry="7" fill="#e7dcc9" opacity="0.75"/>
        <path d="M27 62c0-15 12-25 27-25 8 0 12-7 22-7 11 0 19 8 19 19 0 17-15 25-35 25S27 74 27 62Z" fill="${def.color}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M42 56c4-8 12-10 20-8 7 2 12 0 16-4 6 4 8 10 6 16-4 8-13 12-24 12-11 0-18-6-18-16Z" fill="#a7b596"/>
        <ellipse cx="78" cy="36" rx="13" ry="7" fill="${def.accent}" stroke="${INK}" stroke-width="4.5" transform="rotate(-12 78 36)"/>
        <path d="M40 62l7 7 13-16" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'bright_emerald_starved':
      art = `
        <ellipse cx="60" cy="61" rx="44" ry="21" fill="${def.accent}" stroke="${INK}" stroke-width="4.5"/>
        <circle cx="60" cy="58" r="21" fill="none" stroke="${INK}" stroke-width="12"/>
        <circle cx="60" cy="58" r="21" fill="none" stroke="${def.color}" stroke-width="7.5"/>
        <ellipse cx="48" cy="48" rx="9" ry="3.5" fill="#ffffff" opacity="0.9" transform="rotate(-18 48 48)"/>`;
      break;
    case 'foamy_yellow_mustard':
      art = `
        <path d="M18 64c0-12 11-23 26-23 8 0 12-6 22-6 15 0 34 9 34 23 0 12-17 18-41 18-23 0-41-2-41-12Z" fill="${def.color}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
        <circle cx="42" cy="48" r="8" fill="${def.accent}" stroke="${INK}" stroke-width="4"/>
        <circle cx="63" cy="39" r="10" fill="${def.accent}" stroke="${INK}" stroke-width="4"/>
        <circle cx="84" cy="52" r="6" fill="${def.accent}" stroke="${INK}" stroke-width="4"/>
        <circle cx="60" cy="63" r="5" fill="${def.accent}" stroke="${INK}" stroke-width="3.5"/>`;
      break;
    case 'loose_rust_reddish':
      art = `
        <path d="M24 62c-4-12 5-22 18-22 7-8 20-10 29-4 7-3 17 1 20 9 5 8 3 15-3 18 2 6-4 11-13 11-6 4-18 4-24 0-9 2-16 0-19-4-4 0-7-3-8-8Z" fill="${def.color}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
        <circle cx="48" cy="52" r="5" fill="#d97a52"/>
        <circle cx="74" cy="58" r="4" fill="#d97a52"/>
        <path d="M99 18l4.5 9.5L113 32l-9.5 4.5L99 46l-4.5-9.5L85 32l9.5-4.5z" fill="${def.accent}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
      break;
    case 'stringy_coil_specks':
      art = `
        <ellipse cx="60" cy="58" rx="41" ry="27" fill="${def.color}" stroke="${INK}" stroke-width="5"/>
        <path d="M34 50a7 7 0 1 1 7 7" fill="none" stroke="${def.accent}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M62 36a6 6 0 1 1 6 6" fill="none" stroke="${def.accent}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M83 49a7 7 0 1 1 7 7" fill="none" stroke="${def.accent}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M47 67a6 6 0 1 1 6 6" fill="none" stroke="${def.accent}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M72 68a5 5 0 1 1 5 5" fill="none" stroke="${def.accent}" stroke-width="4" stroke-linecap="round"/>`;
      break;
    case 'excess_watery_clear':
      art = `
        <ellipse cx="60" cy="62" rx="47" ry="22" fill="${def.color}" opacity="0.6" stroke="${INK}" stroke-width="4.5"/>
        <path d="M28 57c8-5 19-5 27 0s19 5 27 0" fill="none" stroke="${def.accent}" stroke-width="5" stroke-linecap="round"/>
        <path d="M36 68c7-4 15-4 22 0s15 4 22 0" fill="none" stroke="${def.accent}" stroke-width="4" stroke-linecap="round"/>
        <path d="M47 43c6-4 12-4 18 0" fill="none" stroke="${def.accent}" stroke-width="4" stroke-linecap="round"/>`;
      break;
    case 'undigested_whole_seed':
      art = `
        <ellipse cx="60" cy="60" rx="41" ry="27" fill="${def.color}" stroke="${INK}" stroke-width="5"/>
        <ellipse cx="41" cy="51" rx="8" ry="5" fill="${def.accent}" stroke="${INK}" stroke-width="3.5" transform="rotate(-20 41 51)"/>
        <ellipse cx="66" cy="43" rx="8" ry="5" fill="${def.accent}" stroke="${INK}" stroke-width="3.5" transform="rotate(15 66 43)"/>
        <ellipse cx="83" cy="57" rx="8" ry="5" fill="${def.accent}" stroke="${INK}" stroke-width="3.5" transform="rotate(-10 83 57)"/>
        <ellipse cx="56" cy="69" rx="8" ry="5" fill="${def.accent}" stroke="${INK}" stroke-width="3.5" transform="rotate(10 56 69)"/>
        <ellipse cx="35" cy="67" rx="7" ry="4.5" fill="${def.accent}" stroke="${INK}" stroke-width="3.5" transform="rotate(-25 35 67)"/>`;
      break;
    default:
      art = `<circle cx="60" cy="46" r="22" fill="${def.color}" stroke="${INK}" stroke-width="5"/>`;
  }
  return `<svg class="drop-svg" viewBox="0 0 120 92" aria-hidden="true" focusable="false">${art}</svg>`;
}

/** Inner markup shared by tray sample card, compare-strip pick buttons, bird card and Field Guide chart. */
export function droppingCardInnerHtml(typeId: DroppingTypeId, opts: { showMeaning?: boolean } = {}): string {
  const def = DROPPINGS[typeId];
  const showMeaning = opts.showMeaning !== false;
  const glyph = droppingShapeGlyph(typeId);
  const icon = droppingIconGlyph(typeId);
  return `<span class="drop-art" aria-hidden="true">${droppingDiagramSvg(typeId)}</span>
    <span class="drop-meta">
      <span class="drop-badges">
        <span class="drop-shape" title="Shape badge: ${esc(def.shapeTag)}" aria-label="Shape badge ${esc(def.shapeTag)}">${glyph}</span>
        <span class="drop-icon" title="Overlay icon: ${esc(def.iconId)}" aria-label="Overlay icon ${esc(def.iconId)}">${icon}</span>
      </span>
      <strong class="drop-label">${esc(def.label)}</strong>
      ${showMeaning ? `<small class="drop-meaning">${esc(def.meaning)}</small>` : ''}
    </span>`;
}

/** Non-interactive stylized card (tray sample, bird card clue, Field Guide chart). */
export function droppingCardHtml(typeId: DroppingTypeId, opts: { compact?: boolean } = {}): string {
  const def = DROPPINGS[typeId];
  return `<div class="drop-card${opts.compact ? ' compact' : ''}" data-drop-type="${typeId}" data-shape="${esc(def.shapeTag)}" data-icon="${esc(def.iconId)}">${droppingCardInnerHtml(typeId)}</div>`;
}

/** Interactive 3-card Compare Strip button for the Care Bench Tray Magnifier (>= 44px touch target). */
export function trayPickButtonHtml(
  typeId: DroppingTypeId,
  opts: { disabled?: boolean; wrong?: boolean; correct?: boolean; showMeaning?: boolean } = {},
): string {
  const def = DROPPINGS[typeId];
  const cls = `${opts.wrong ? ' wrong' : ''}${opts.correct ? ' correct' : ''}`;
  return `<button type="button" class="drop-card drop-pick${cls}" data-tray-pick="${typeId}" data-shape="${esc(def.shapeTag)}" data-icon="${esc(def.iconId)}" aria-label="Match ${esc(def.label)}"${opts.disabled ? ' disabled' : ''}>${droppingCardInnerHtml(typeId, { showMeaning: opts.showMeaning })}</button>`;
}

/** Field Guide: Stylized Droppings Quick Chart (all 7 cards with shape badge + icon + label + meaning). */
export function droppingChartHtml(): string {
  return `<div class="drop-chart-grid">${DROPPING_IDS.map((id) => droppingCardHtml(id)).join('')}</div>`;
}

export interface FloorDroppingView {
  /** What the 3D floor should draw: stylized droplet, neutral tidy sweep spot, splash ring or cloudy spill. */
  render: 'droplet' | 'tidy' | 'splash' | 'cloudy';
  /** Exact clue type for droplets (null when the floor view is neutral). */
  typeId: DroppingTypeId | null;
  color: string;
  iconId: string;
  shapeTag: string;
  label: string;
}

/**
 * Floor render payload for a mess.
 * - showFloorDroppings ON: pellet messes render as tiny cel-shaded droplets in the matching stylized color + micro-icon.
 * - showFloorDroppings OFF: every floor mess renders as a neutral tidy sparkle-towel sweep marker (zero floor-poop visuals),
 *   while the Care Bench Tray Magnifier still resolves the bird's exact DroppingTypeId from lastDroppingSample / ailment cue.
 */
export function floorDroppingView(mess: Pick<Mess, 'kind' | 'droppingType'>, showFloorDroppings: boolean): FloorDroppingView {
  if (!showFloorDroppings) {
    return {
      render: 'tidy',
      typeId: null,
      color: TIDY_SWEEP_MARKER.color,
      iconId: TIDY_SWEEP_MARKER.iconId,
      shapeTag: TIDY_SWEEP_MARKER.shapeTag,
      label: TIDY_SWEEP_MARKER.label,
    };
  }
  if (mess.kind === 'pellet') {
    const typeId = mess.droppingType && isDroppingTypeId(mess.droppingType) ? mess.droppingType : 'healthy_firm';
    const def = DROPPINGS[typeId];
    return { render: 'droplet', typeId, color: def.color, iconId: def.iconId, shapeTag: def.shapeTag, label: def.label };
  }
  if (mess.kind === 'splash') {
    return { render: 'splash', typeId: null, color: '#9fe3ef', iconId: 'water-wave', shapeTag: 'splash-ring', label: 'Splash ring' };
  }
  return { render: 'cloudy', typeId: null, color: '#f1f6f4', iconId: 'cloud', shapeTag: 'cloudy-spill', label: 'Cloudy spill' };
}

/** Small legend chip for the neutral tidy sweep marker (used in Settings / Field Guide). */
export function tidyMarkerChipHtml(): string {
  return `<span class="drop-chip" aria-hidden="true"><span class="drop-chip-glyph">${TIDY_SWEEP_MARKER.glyph}</span>${esc(TIDY_SWEEP_MARKER.label)}</span>`;
}
