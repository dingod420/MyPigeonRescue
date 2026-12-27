import { esc } from './helpers';

/**
 * v1.62: text-input-free UI for the stripped build (Coolmath Games, Kongregate).
 * vite.config.ts swaps src/ui/textInputs.ts for this module when VITE_TARGET=stripped.
 * Bird renaming is hidden, and the reset confirmation uses two buttons instead of a typed word,
 * so no <input type="text"> field exists anywhere in the stripped bundle.
 */

/** No rename UI in the stripped build. */
export function birdRenameSectionHtml(_name: string): string {
  return '';
}

/** No rename button in the close-up inspect bar. */
export function inspectRenameButtonHtml(_id: string, _name: string): string {
  return '';
}

/** Fallback rename bar without any input (never opened: the rename button is hidden). */
export function inspectRenameHtml(name: string): string {
  return `<div class="inspect-bar-text"><div class="inspect-bar-title">🔍 ${esc(name)}</div></div><div class="inspect-bar-actions"><button type="button" data-inspect-rename-cancel>Back</button></div>`;
}

/** Settings → Reset all progress: start button (step 0) or a two-button confirmation (step 1). */
export function resetSectionHtml(step: number): string {
  if (step !== 1) {
    return `<button type="button" class="btn btn-danger-outline btn-full" data-reset-start>Reset all progress…</button>`;
  }
  return `<div class="confirm-box danger"><strong>Delete everything and start over?</strong><span>This clears all birds, names, unlocks, RP, Golden Tokens and decor. This cannot be undone.</span><div class="card-action-row"><button type="button" class="btn btn-secondary" data-reset-cancel>Keep my sanctuary</button><button type="button" class="btn btn-danger" data-reset-yes>Reset everything</button></div></div>`;
}
