import type { BuildTarget } from '../platform/target';
import { ABOUT_SUPPORT_HEADING, ABOUT_SUPPORT_LEAD, SUPPORT_GROUPS_ALL, type SupportGroup } from './supportLinks';
import { APP_BYLINE, APP_TITLE } from './branding';

/**
 * v1.35: About page copy and outside support links.
 * Everything players read here lives in this one file, so wording and links are easy to check.
 * v1.62: full About page on the web and portal builds (Palomacy, PigeonLife.org, static Community
 * Supporters, GitHub feedback link, Privacy Policy link). The stripped build swaps this module for
 * aboutStripped.ts, so no link, URL, email or domain enters the stripped bundle.
 */

export { ABOUT_SUPPORT_LEAD };
export type { SupportGroup };

export const ABOUT_MISSION =
  'My Pigeon Rescue is a cozy educational game created to highlight common challenges faced by city flocks — including stringfoot, injuries, illnesses, and captive-bred event-release rescues — and to encourage safe, informed pigeon care.';

export const ABOUT_DISCLAIMER =
  'All treatments and measurements in this game are stylized for play. Real sick, injured, or native wild birds require evaluation by a licensed avian veterinarian or wildlife rehabilitator.';

export const ABOUT_PRIVACY_NOTE = 'No accounts and no tracking. Your sanctuary is saved on this device.';

export const FEEDBACK_URL = 'https://github.com/dingod420/MyPigeonRescue/issues';
export const FEEDBACK_LABEL = '💬 Feedback & bug reports';

export const SUPPORT_GROUPS: SupportGroup[] = SUPPORT_GROUPS_ALL;

export interface CommunitySupporter {
  name: string;
  note?: string;
}

/** Static, tracker-free supporter credits. Add names here; they show on the full About page only. */
export const COMMUNITY_SUPPORTERS: CommunitySupporter[] = [];

/**
 * Live public Privacy Policy page (public/privacy.html, served at /privacy by the web host).
 * VITE_PRIVACY_URL overrides the address (the HostGator copy sets /privacy, so its Privacy Policy
 * button stays on its own subdomain). The default stays the live Freebuff site.
 */
export const PRIVACY_POLICY_URL =
  (typeof import.meta.env.VITE_PRIVACY_URL === 'string' ? import.meta.env.VITE_PRIVACY_URL.trim() : '') ||
  'https://my-pigeon-rescue-bdy930.freebuff.site/privacy';

function escHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

/** Groups shown on a build: enabled https links on the web and portal builds, none on stripped. */
export function visibleSupportGroups(target: BuildTarget, groups: readonly SupportGroup[] = SUPPORT_GROUPS): SupportGroup[] {
  if (target === 'stripped') return [];
  return groups.filter((g) => g.enabled && /^https:\/\//i.test(g.url));
}

/** Static credits shown on the web and portal builds only, and only when a name is present. */
export function visibleCommunitySupporters(target: BuildTarget, list: readonly CommunitySupporter[] = COMMUNITY_SUPPORTERS): CommunitySupporter[] {
  if (target === 'stripped') return [];
  return list.filter((s) => s.name.trim().length > 0);
}

/** https links on web and portal; site-relative paths (/privacy) on the web build only. */
export function privacyPolicyHref(target: BuildTarget, url: string = PRIVACY_POLICY_URL): string {
  const u = url.trim();
  if (!u) return '';
  if (/^https:\/\//i.test(u)) return target === 'stripped' ? '' : u;
  if (target === 'web' && u.startsWith('/') && !u.startsWith('//')) return u;
  return '';
}

export interface AboutHtmlOptions {
  version: string;
  supportGroups?: readonly SupportGroup[];
  supporters?: readonly CommunitySupporter[];
  privacyUrl?: string;
  feedbackUrl?: string;
}

/** Plain-text About section for the stripped build: title, mission, disclaimer, project name and version only. */
export function strippedAboutSectionHtml(version: string, title: string): string {
  return `<section class="settings-section about-section">
          <h3>ℹ️ About My Pigeon Rescue</h3>
          <p class="about-byline">${escHtml(title)}</p>
          <p class="settings-copy">${escHtml(ABOUT_MISSION)}</p>
          <p class="settings-note"><strong>Disclaimer:</strong> ${escHtml(ABOUT_DISCLAIMER)}</p>
          <div class="about-foot">
            <span class="settings-note">Version ${escHtml(version)}</span>
          </div>
        </section>`;
}

/**
 * Settings → About section.
 * Full build: mission, disclaimer, support cards (Palomacy and PigeonLife.org), static supporter list,
 * feedback link and Privacy Policy link. Every link opens only on a click, with target="_blank"
 * rel="noopener noreferrer". The stripped build gets plain text with no links at all.
 */
export function aboutSectionHtml(target: BuildTarget, opts: AboutHtmlOptions): string {
  if (target === 'stripped') return strippedAboutSectionHtml(opts.version, APP_TITLE);
  const groups = visibleSupportGroups(target, opts.supportGroups ?? SUPPORT_GROUPS);
  const supporters = visibleCommunitySupporters(target, opts.supporters ?? COMMUNITY_SUPPORTERS);
  const privacyHref = privacyPolicyHref(target, opts.privacyUrl ?? PRIVACY_POLICY_URL);
  const feedback = (opts.feedbackUrl ?? FEEDBACK_URL).trim();
  const privacy = privacyHref
    ? `<a class="btn btn-secondary btn-full" href="${escHtml(privacyHref)}" target="_blank" rel="noopener noreferrer">📄 Privacy Policy</a>`
    : '';
  const feedbackHtml = feedback
    ? `<a class="btn btn-secondary btn-full" href="${escHtml(feedback)}" target="_blank" rel="noopener noreferrer">${escHtml(FEEDBACK_LABEL)}</a>`
    : '';
  const support = groups.length
    ? `<div class="about-block">
          <h4>${escHtml(ABOUT_SUPPORT_HEADING)}</h4>
          <p class="settings-copy">${escHtml(ABOUT_SUPPORT_LEAD)}</p>
          ${groups.map((g) => `<div class="about-support-card">
            <strong>${escHtml(g.name)}</strong>
            <span class="about-support-blurb">${escHtml(g.blurb)}</span>
            <a class="btn btn-secondary btn-full" href="${escHtml(g.url)}" target="_blank" rel="noopener noreferrer">${escHtml(g.cta)}</a>
            <small>${escHtml(g.note)}</small>
          </div>`).join('')}
        </div>`
    : '';
  const supporterBlock = supporters.length
    ? `<div class="about-block">
          <h4>🌿 Community Supporters</h4>
          <ul class="about-supporters">${supporters.map((p) => `<li><strong>${escHtml(p.name.trim())}</strong>${p.note && p.note.trim() ? ` — ${escHtml(p.note.trim())}` : ''}</li>`).join('')}</ul>
        </div>`
    : '';
  return `<section class="settings-section about-section">
          <h3>ℹ️ About My Pigeon Rescue</h3>
          <p class="about-byline">${escHtml(APP_BYLINE)}</p>
          <p class="settings-copy">${escHtml(ABOUT_MISSION)}</p>
          <p class="settings-note"><strong>Disclaimer:</strong> ${escHtml(ABOUT_DISCLAIMER)}</p>
          ${support}
          ${supporterBlock}
          <div class="about-foot">
            <span class="settings-note">Version ${escHtml(opts.version)}</span>
            <span class="settings-note">${escHtml(ABOUT_PRIVACY_NOTE)}</span>
            ${feedbackHtml}
            ${privacy}
          </div>
        </section>`;
}
