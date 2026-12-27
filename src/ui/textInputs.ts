import { esc } from './helpers';

/**
 * v1.62: free-text markup for bird naming and the typed RESET confirmation.
 * Used by the web and portal builds. The stripped build swaps this module for textInputsStripped.ts,
 * which hides the rename UI and asks for a button press instead of a typed word, so no
 * <input type="text"> field exists in the stripped bundle (Coolmath Games rule).
 */

/** Bird card "Name" section: text input + Save button. */
export function birdRenameSectionHtml(name: string): string {
  return `<div class="card-section">
          <h4>📝 Name</h4>
          <div class="rename-row">
            <input type="text" class="text-input" data-rename-input maxlength="16" value="${esc(name)}" aria-label="Bird name" />
            <button type="button" class="btn btn-secondary" data-rename-save>Save</button>
          </div>
        </div>`;
}

/** Close-up inspect bar: small rename (pencil) button. */
export function inspectRenameButtonHtml(id: string, name: string): string {
  return `<button type="button" class="inspect-rename-btn" data-inspect-rename="${esc(id)}" aria-label="Rename ${esc(name)}" title="Rename">✏️</button>`;
}

/** Close-up inspect bar: rename mode with a text input, Save and Cancel. */
export function inspectRenameHtml(name: string): string {
  return `<div class="inspect-bar-text"><div class="inspect-bar-title">✏️ Rename ${esc(name)}</div><div class="inspect-bar-hint">Pick a short name. Up to 16 letters.</div></div><div class="inspect-bar-actions"><input type="text" class="text-input inspect-rename-input" data-inspect-rename-input maxlength="16" value="${esc(name)}" aria-label="Bird name" autocomplete="off" /><button type="button" class="inspect-done" data-inspect-rename-save>Save</button><button type="button" data-inspect-rename-cancel>Cancel</button></div>`;
}

/** Settings → Reset all progress: start button (step 0) or the typed RESET confirmation (step 1). */
export function resetSectionHtml(step: number): string {
  if (step !== 1) {
    return `<button type="button" class="btn btn-danger-outline btn-full" data-reset-start>Reset all progress…</button>`;
  }
  return `<div class="confirm-box danger"><strong>Delete everything and start over?</strong><span>Type <b>RESET</b> below to confirm. This clears all birds, names, unlocks, RP, Golden Tokens and decor. This cannot be undone.</span><input type="text" class="code-input reset-input" data-reset-input placeholder="Type RESET" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Type RESET to confirm" /><div class="card-action-row"><button type="button" class="btn btn-secondary" data-reset-cancel>Keep my sanctuary</button><button type="button" class="btn btn-danger" data-reset-yes disabled>Reset everything</button></div></div>`;
}
