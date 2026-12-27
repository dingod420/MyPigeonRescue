import { APP_TITLE } from './branding';

/**
 * v1.62: About section for the stripped build (Coolmath Games, Kongregate).
 * vite.config.ts swaps src/data/about.ts for this module when VITE_TARGET=stripped, so no URL,
 * support link, GitHub address or PigeonLife.org text can enter the stripped bundle.
 * Plain text only: game title, mission, vet disclaimer, project name and version.
 */

export const ABOUT_MISSION =
  'My Pigeon Rescue is a cozy educational game created to highlight common challenges faced by city flocks — including stringfoot, injuries, illnesses, and captive-bred event-release rescues — and to encourage safe, informed pigeon care.';

export const ABOUT_DISCLAIMER =
  'All treatments and measurements in this game are stylized for play. Real sick, injured, or native wild birds require evaluation by a licensed avian veterinarian or wildlife rehabilitator.';

export interface AboutHtmlOptions {
  version: string;
}

function escHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

/** Plain-text About section: no anchors, no links, no domains. */
export function aboutSectionHtml(_target: unknown, opts: AboutHtmlOptions): string {
  return `<section class="settings-section about-section">
          <h3>ℹ️ About My Pigeon Rescue</h3>
          <p class="about-byline">${escHtml(APP_TITLE)}</p>
          <p class="settings-copy">${escHtml(ABOUT_MISSION)}</p>
          <p class="settings-note"><strong>Disclaimer:</strong> ${escHtml(ABOUT_DISCLAIMER)}</p>
          <div class="about-foot">
            <span class="settings-note">Version ${escHtml(opts.version)}</span>
          </div>
        </section>`;
}
