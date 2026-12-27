import { describe, expect, it } from 'vitest';
import {
  ABOUT_DISCLAIMER,
  ABOUT_MISSION,
  ABOUT_PRIVACY_NOTE,
  ABOUT_SUPPORT_LEAD,
  FEEDBACK_URL,
  PRIVACY_POLICY_URL,
  SUPPORT_GROUPS,
  aboutSectionHtml,
  privacyPolicyHref,
  visibleCommunitySupporters,
  visibleSupportGroups,
  type CommunitySupporter,
} from '../src/data/about';
import { aboutSectionHtml as aboutStrippedHtml } from '../src/data/aboutStripped';
import { parseQaFlag, qaModeEnabled, resolveBuildTarget, resolvePwaFlag } from '../src/platform/target';

const VERSION = '1.0.0';

describe('About page and support data (v1.62)', () => {
  it('shows both Palomacy and PigeonLife.org on the web and portal builds with their labels and URLs', () => {
    for (const target of ['web', 'portal'] as const) {
      const groups = visibleSupportGroups(target);
      expect(groups.map((g) => g.id)).toEqual(['palomacy', 'pigeonlife']);
      expect(groups[0].name).toBe('Palomacy');
      expect(groups[0].url).toBe('https://pigeonrescue.org/donate');
      expect(groups[0].note).toMatch(/501\(c\)\(3\)/);
      expect(groups[0].note).toContain('does not collect or handle any funds');
      expect(groups[1].name).toBe('PigeonLife.org');
      expect(groups[1].url).toBe('https://pigeonlife.org/');
      expect(groups[1].blurb).toContain('Independent rescue care & education');
      expect(groups[1].note).toMatch(/not tax-deductible unless designated/i);
    }
    expect(SUPPORT_GROUPS).toHaveLength(2);
  });

  it('shows no support links, supporter list, privacy link, feedback link or anchors on the stripped build', () => {
    const html = aboutSectionHtml('stripped', {
      version: VERSION,
      supporters: [{ name: 'Test Friend' }],
      privacyUrl: 'https://example.org/privacy.html',
    });
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('href=');
    expect(html).not.toContain('http');
    expect(html).not.toMatch(/pigeonlife|pigeonrescue|github|\.org/i);
    expect(html).not.toContain('Support Real Pigeons');
    expect(html).not.toContain('Community Supporters');
    expect(html).not.toContain('Test Friend');
    expect(html).toContain(ABOUT_MISSION);
    expect(html).toContain(ABOUT_DISCLAIMER);
    expect(html).toContain('My Pigeon Rescue');
    expect(html).toContain(`Version ${VERSION}`);
  });

  it('the stripped About module is plain text only: title, mission, disclaimer, project name and version', () => {
    const html = aboutStrippedHtml('stripped', { version: VERSION });
    expect(html).toContain('About My Pigeon Rescue');
    expect(html).toContain('My Pigeon Rescue');
    expect(html).toContain(ABOUT_MISSION);
    expect(html).toContain(ABOUT_DISCLAIMER);
    expect(html).toContain(`Version ${VERSION}`);
    expect(html).not.toMatch(/<a\b|href=|https?:|mailto:|pigeonlife|pigeonrescue|github|ngdingo|gmail|freebuff/i);
  });

  it('shows mission, disclaimer, separate support cards, feedback link and privacy link on web and portal', () => {
    for (const target of ['web', 'portal'] as const) {
      const html = aboutSectionHtml(target, { version: VERSION });
      expect(html).toContain(ABOUT_MISSION);
      expect(html).toContain(ABOUT_DISCLAIMER);
      expect(html).toContain(ABOUT_SUPPORT_LEAD);
      expect(html).toContain('Support Real Pigeons');
      expect(html).toContain('href="https://pigeonrescue.org/donate"');
      expect(html).toContain('href="https://pigeonlife.org/"');
      expect(html).toContain('Donate directly to Palomacy');
      expect(html).toContain('Visit PigeonLife.org');
      expect(html).toContain('not tax-deductible unless designated');
      expect(html).toContain('By PigeonLife.org');
      expect(html).toContain(`href="${FEEDBACK_URL}"`);
      expect(html).toContain(`href="${PRIVACY_POLICY_URL}"`);
      expect(html).toContain(ABOUT_PRIVACY_NOTE);
      // Every anchor opens only on a click, in a new tab, with no opener.
      const anchors = html.match(/<a [^>]*>/g) ?? [];
      expect(anchors).toHaveLength(4);
      for (const anchor of anchors) {
        expect(anchor).toContain('target="_blank"');
        expect(anchor).toContain('rel="noopener noreferrer"');
      }
      expect(html).not.toMatch(/window\.open|location\.href|onload=/i);
      expect(html).toContain(`Version ${VERSION}`);
    }
  });

  it('states that support is optional, gives no in-game rewards, and the game handles no funds', () => {
    const html = aboutSectionHtml('web', { version: VERSION });
    expect(html).toContain('optional');
    expect(html).toContain('no in-game items or advantages');
    expect(html).toContain('The game never collects or handles funds.');
    expect(html).not.toMatch(/Donate to Charity/i);
    expect(html.match(/Donate directly to Palomacy/g)).toHaveLength(1);
    expect(html.match(/Visit PigeonLife\.org/g)).toHaveLength(1);
    expect(html).not.toMatch(/\bRP\b/);
    expect(html).not.toContain('Golden');
  });

  it('shows static Community Supporters on the full builds only when names exist', () => {
    const list: CommunitySupporter[] = [{ name: 'Ada & Co', note: 'Seed fund' }, { name: '   ' }];
    expect(visibleCommunitySupporters('web', list)).toEqual([{ name: 'Ada & Co', note: 'Seed fund' }]);
    expect(visibleCommunitySupporters('portal', list)).toEqual([{ name: 'Ada & Co', note: 'Seed fund' }]);
    expect(visibleCommunitySupporters('stripped', list)).toEqual([]);
    expect(aboutSectionHtml('web', { version: VERSION })).not.toContain('Community Supporters');
    const withNames = aboutSectionHtml('web', { version: VERSION, supporters: list });
    expect(withNames).toContain('Community Supporters');
    expect(withNames).toContain('Ada &amp; Co');
    expect(withNames).toContain('Seed fund');
    expect(withNames.match(/<a /g)).toHaveLength(4); // Palomacy, PigeonLife.org, Feedback, Privacy Policy; supporter credits are plain text
  });

  it('escapes supporter names', () => {
    const html = aboutSectionHtml('web', { version: VERSION, supporters: [{ name: '<b>Bad</b>' }] });
    expect(html).toContain('&lt;b&gt;Bad&lt;/b&gt;');
    expect(html).not.toContain('<b>Bad</b>');
  });

  it('accepts https privacy links on web and portal and site-relative paths on the web build only', () => {
    expect(privacyPolicyHref('web', 'https://example.org/privacy')).toBe('https://example.org/privacy');
    expect(privacyPolicyHref('portal', 'https://example.org/privacy')).toBe('https://example.org/privacy');
    expect(privacyPolicyHref('stripped', 'https://example.org/privacy')).toBe('');
    expect(privacyPolicyHref('web', '/privacy.html')).toBe('/privacy.html');
    expect(privacyPolicyHref('portal', '/privacy.html')).toBe('');
    expect(privacyPolicyHref('web', 'javascript:alert(1)')).toBe('');
    expect(privacyPolicyHref('web', '')).toBe('');
    const web = aboutSectionHtml('web', { version: VERSION, privacyUrl: '/privacy.html' });
    expect(web).toContain('href="/privacy.html"');
    const portal = aboutSectionHtml('portal', { version: VERSION, privacyUrl: '/privacy.html' });
    expect(portal).not.toContain('href="/privacy.html"');
    expect(portal).not.toContain('📄 Privacy Policy');
    expect(aboutSectionHtml('portal', { version: VERSION })).toContain(`href="${PRIVACY_POLICY_URL}"`);
  });

  it('links the live privacy policy and feedback page on the full builds', () => {
    expect(PRIVACY_POLICY_URL).toBe('https://my-pigeon-rescue-bdy930.freebuff.site/privacy');
    for (const target of ['web', 'portal'] as const) {
      const html = aboutSectionHtml(target, { version: VERSION });
      expect(html).toContain(`href="${PRIVACY_POLICY_URL}"`);
      expect(html).toContain('📄 Privacy Policy');
      expect(html).toMatch(/target="_blank" rel="noopener noreferrer">📄 Privacy Policy<\/a>/);
      expect(html).toContain(FEEDBACK_URL);
    }
  });
});

describe('build target, PWA flag and QA gate (v1.62)', () => {
  it('resolves web, portal and stripped targets and defaults anything else to web', () => {
    expect(resolveBuildTarget(undefined)).toBe('web');
    expect(resolveBuildTarget('')).toBe('web');
    expect(resolveBuildTarget('web')).toBe('web');
    expect(resolveBuildTarget('portal')).toBe('portal');
    expect(resolveBuildTarget(' PORTAL ')).toBe('portal');
    expect(resolveBuildTarget('stripped')).toBe('stripped');
    expect(resolveBuildTarget(' Stripped ')).toBe('stripped');
    expect(resolveBuildTarget('fb')).toBe('web');
    expect(resolveBuildTarget('facebook')).toBe('web');
  });

  it('keeps the PWA on by default for web only and lets VITE_PWA override it', () => {
    expect(resolvePwaFlag(undefined, 'web')).toBe(true);
    expect(resolvePwaFlag(undefined, 'portal')).toBe(false);
    expect(resolvePwaFlag(undefined, 'stripped')).toBe(false);
    expect(resolvePwaFlag('1', 'portal')).toBe(true);
    expect(resolvePwaFlag('0', 'web')).toBe(false);
    expect(resolvePwaFlag('false', 'web')).toBe(false);
    expect(resolvePwaFlag('true', 'stripped')).toBe(true);
    expect(resolvePwaFlag('', 'web')).toBe(true);
  });

  it('turns QA on with ?qa=1 and off with ?qa=0 or no flag', () => {
    expect(parseQaFlag('?qa=1')).toBe(true);
    expect(parseQaFlag('?foo=bar&qa=1')).toBe(true);
    expect(parseQaFlag('?qa')).toBe(true);
    expect(parseQaFlag('?qa=0')).toBe(false);
    expect(parseQaFlag('?qa=false')).toBe(false);
    expect(parseQaFlag('?qa=off')).toBe(false);
    expect(parseQaFlag('')).toBe(false);
    expect(parseQaFlag('?xqa=1')).toBe(false);
  });

  it('shows QA tools in local dev and with ?qa=1 on a built web copy', () => {
    expect(qaModeEnabled('', true)).toBe(true);
    expect(qaModeEnabled('', false)).toBe(false);
    expect(qaModeEnabled('?qa=1', false)).toBe(true);
    expect(qaModeEnabled('?qa=0', false)).toBe(false);
  });
});
