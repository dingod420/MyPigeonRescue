import { MEDS, MED_IDS, type MedId } from '../data/meds';

/**
 * Colorblind-safe Med Cabinet shelf markup.
 * Every bottle pairs its color with a distinct silhouette class (tube / roll / dropper / mix / square / round / spray),
 * an emoji icon, its generic title, a 1-line symptom tag and a charge badge.
 * Callers pass plain data; strings here are static catalogue values plus clamped numbers, so no user input is injected.
 */
export interface MedShelfModel {
  selectedId: MedId | null;
  /** extra bottles to highlight (e.g. Mite Mist as a wild-bird co-treatment). */
  selectedIds?: MedId[];
  charges: Record<MedId, number>;
  sampleAvailable: (id: MedId) => boolean;
  /** ids to show; defaults to every bottle. */
  ids?: MedId[];
  /** v1.5 fix: current RP. When set, empty bottles get a Buy button so the Care Bench can restock on the spot. */
  rp?: number;
}

const SILHOUETTE_GLYPH: Record<string, string> = {
  tube: '▭',
  roll: '◎',
  dropper: '▽',
  mix: '◈',
  dropper_square: '□',
  dropper_round: '○',
  spray: '✦',
  dropper_tall: '⌇',
};

export function chargeBadge(id: MedId, model: MedShelfModel): string {
  const n = Math.max(0, Math.floor(model.charges[id] ?? 0));
  if (n > 0) return `x${n}`;
  if (model.sampleAvailable(id)) return 'Clinic Sample: Free';
  return `Empty · ${MEDS[id].price} RP`;
}

export function medShelfHtml(model: MedShelfModel): string {
  const ids = model.ids ?? MED_IDS;
  return `<div class="med-shelf" role="listbox" aria-label="Med Cabinet shelf">${ids
    .map((id) => {
      const m = MEDS[id];
      const picked = model.selectedId === id || (model.selectedIds?.includes(id) ?? false);
      const badge = chargeBadge(id, model);
      // Empty = no charges left AND no free Clinic Sample Dose. With RP shown, the player can buy a bottle right here.
      const empty = (model.charges[id] ?? 0) <= 0 && !model.sampleAvailable(id);
      const canBuy = empty && model.rp != null;
      const canAfford = canBuy && (model.rp ?? 0) >= m.price;
      const card = `<button type="button" class="med-card sil-${m.silhouette} ${picked ? 'selected' : ''} ${empty ? 'empty' : ''}" data-med="${id}" role="option" aria-selected="${picked ? 'true' : 'false'}">
        <span class="med-bottle" style="--bottle:${m.color}" aria-hidden="true"><span class="med-bottle-cap"></span><span class="med-bottle-icon">${m.emoji}</span></span>
        <span class="med-info">
          <strong>${SILHOUETTE_GLYPH[m.silhouette] ?? '●'} ${m.name}</strong>
          <small class="med-tag">${m.symptomTag}</small>
          <small class="med-blurb">${m.blurb}</small>
        </span>
        <span class="med-side"><span class="med-charge ${empty ? 'out' : ''}">${badge}</span><span class="med-radio">${picked ? '●' : '○'}</span></span>
      </button>`;
      if (!canBuy) return card;
      return `<div class="med-slot" role="none">${card}<button type="button" class="btn btn-buy med-buy" data-buy-med="${id}" ${canAfford ? '' : 'disabled'}>Buy · ${m.price} RP</button></div>`;
    })
    .join('')}</div>`;
}
