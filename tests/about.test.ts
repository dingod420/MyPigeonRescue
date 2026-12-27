import { describe, expect, it } from 'vitest';
import {
  ABOUT_DISCLAIMER,
  ABOUT_MISSION,
  ABOUT_SUPPORT_LEAD,
  PRIVACY_POLICY_URL,
  SUPPORT_GROUPS,
  aboutSectionHtml,
  privacyPolicyHref,
  visibleCommunitySupporters,
  visibleSupportGroups,
  type CommunitySupporter,
} from '../src/data/about';
import { parseQaFlag, qaModeEnabled, resolveBuildTarget } from '../src/platform/target';

const VERSION = '1.0.0';

describe('About page and support data (v1.35)', () => {
  it('keeps Palomacy on with its official donation page and hides PigeonLife.org until it is live', () => {
    const web = visibleSupportGroups('web');
    expect(web.map((g) => g.id)).toEqual(['palomacy']);
    expect(web[0].name).toBe('Palomacy');
    expect(web[0].url).toBe('https://pigeonrescue.org/donate/');
    const life = SUPPORT_GROUPS.find((g) => g.id === 'pigeonlife');
    expect(life?.enabled).toBe(false);
    expect(life?.url.startsWith('https://')).toBe(true);
  });

  it('shows no support links, supporter list, privacy link or anchors on the fb build', () => {
    const html = aboutSectionHtml('fb', {
      version: VERSION,
      supporters: [{ name: 'Test Friend' }],
      privacyUrl: 'https://example.org/privacy.html',
    });
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('href=');
    expect(html).not.toContain('Support Real Pigeons');
    expect(html).not.toContain('Community Supporters');
    expect(html).not.toContain('Test Friend');
    expect(html).not.toContain('pigeonrescue');
    expect(html).toContain(ABOUT_MISSION);
    expect(html).toContain(ABOUT_DISCLAIMER);
    expect(html).toContain(`Version ${VERSION}`);
  });

  it('shows mission, disclaimer, one separate Palomacy card and version on the web build', () => {
    const html = aboutSectionHtml('web', { version: VERSION });
    expect(html).toContain(ABOUT_MISSION);
    expect(html).toContain(ABOUT_DISCLAIMER);
    expect(html).toContain(ABOUT_SUPPORT_LEAD);
    expect(html).toContain('Support Real Pigeons');
    expect(html).toContain('href="https://pigeonrescue.org/donate/"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('Donate directly to Palomacy');
    // v1.59: PigeonLife.org is the creator byline (plain text), but its support card stays hidden until the site is live.
    expect(html).toContain('By PigeonLife.org');
    expect(html).not.toContain('Support PigeonLife.org');
    expect(html).not.toMatch(/href="[^"]*pigeonlife/i);
    expect(html).toContain(`Version ${VERSION}`);
  });

  it('states that support is optional and gives no in-game rewards, with no generic charity button', () => {
    const html = aboutSectionHtml('web', { version: VERSION });
    expect(html).toContain('optional');
    expect(html).toContain('no in-game items or advantages');
    expect(html).not.toMatch(/Donate to Charity/i);
    expect(html.match(/Donate directly to Palomacy/g)).toHaveLength(1);
    expect(html).not.toContain('rp');
    expect(html).not.toContain('Golden');
  });

  it('shows static Community Supporters on the web build only when names exist', () => {
    const list: CommunitySupporter[] = [{ name: 'Ada & Co', note: 'Seed fund' }, { name: '   ' }];
    expect(visibleCommunitySupporters('web', list)).toEqual([{ name: 'Ada & Co', note: 'Seed fund' }]);
    expect(visibleCommunitySupporters('fb', list)).toEqual([]);
    expect(aboutSectionHtml('web', { version: VERSION })).not.toContain('Community Supporters');
    const withNames = aboutSectionHtml('web', { version: VERSION, supporters: list });
    expect(withNames).toContain('Community Supporters');
    expect(withNames).toContain('Ada &amp; Co');
    expect(withNames).toContain('Seed fund');
    expect(withNames.match(/<a /g)).toHaveLength(2); // the Palomacy button and the Privacy Policy button; supporter credits are plain text
  });

  it('escapes supporter names', () => {
    const html = aboutSectionHtml('web', { version: VERSION, supporters: [{ name: '<b>Bad</b>' }] });
    expect(html).toContain('&lt;b&gt;Bad&lt;/b&gt;');
    expect(html).not.toContain('<b>Bad</b>');
  });

  it('accepts https privacy links on both builds and site-relative paths on the web build only', () => {
    expect(privacyPolicyHref('web', 'https://example.org/privacy')).toBe('https://example.org/privacy');
    expect(privacyPolicyHref('fb', 'https://example.org/privacy')).toBe('https://example.org/privacy');
    expect(privacyPolicyHref('web', '/privacy.html')).toBe('/privacy.html');
    expect(privacyPolicyHref('fb', '/privacy.html')).toBe('');
    expect(privacyPolicyHref('web', 'javascript:alert(1)')).toBe('');
    expect(privacyPolicyHref('web', '')).toBe('');
    const web = aboutSectionHtml('web', { version: VERSION, privacyUrl: '/privacy.html' });
    expect(web).toContain('href="/privacy.html"');
    const fb = aboutSectionHtml('fb', { version: VERSION, privacyUrl: 'https://example.org/privacy' });
    expect(fb).toContain('Privacy Policy: https://example.org/privacy');
    expect(fb).not.toContain('<a ');
  });

  it('links the live privacy policy on the web build and shows its address as plain text on the fb build', () => {
    expect(PRIVACY_POLICY_URL).toBe('https://my-pigeon-rescue-bdy930.freebuff.site/privacy');
    const web = aboutSectionHtml('web', { version: VERSION });
    expect(web).toContain(`href="${PRIVACY_POLICY_URL}"`);
    expect(web).toContain('📄 Privacy Policy');
    expect(web).toMatch(/target="_blank" rel="noopener noreferrer">📄 Privacy Policy<\/a>/);
    expect(web.match(/<a /g)).toHaveLength(2);
    const fb = aboutSectionHtml('fb', { version: VERSION });
    expect(fb).toContain(`Privacy Policy: ${PRIVACY_POLICY_URL}`);
    expect(fb).not.toContain('<a ');
    expect(fb).not.toContain('href=');
  });
});

describe('build target and QA gate (v1.35)', () => {
  it('defaults to the web build and accepts fb', () => {
    expect(resolveBuildTarget(undefined)).toBe('web');
    expect(resolveBuildTarget('')).toBe('web');
    expect(resolveBuildTarget('web')).toBe('web');
    expect(resolveBuildTarget('fb')).toBe('fb');
    expect(resolveBuildTarget(' FB ')).toBe('fb');
    expect(resolveBuildTarget('facebook')).toBe('web');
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
