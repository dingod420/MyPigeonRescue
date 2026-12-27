/**
 * v1.62: Support groups and their links for the full About page (web and portal builds).
 * The stripped build swaps the About module for aboutStripped.ts, so no donation link,
 * outside organisation name or domain ever enters the stripped bundle.
 */

export const ABOUT_SUPPORT_LEAD =
  'Want to help real birds in need? Supporting outside organizations is completely optional and grants no in-game items or advantages. The game never collects or handles funds.';

export const ABOUT_SUPPORT_HEADING = '💛 Support Real Pigeons';

export interface SupportGroup {
  id: string;
  name: string;
  blurb: string;
  url: string;
  cta: string;
  /** false keeps the entry in this file but off the About page. */
  enabled: boolean;
  note: string;
}

export const SUPPORT_GROUPS_ALL: SupportGroup[] = [
  {
    id: 'palomacy',
    name: 'Palomacy',
    blurb: 'Independent pigeon & dove rescue',
    url: 'https://pigeonrescue.org/donate',
    cta: 'Donate directly to Palomacy',
    enabled: true,
    note: 'Palomacy Pigeon & Dove Adoptions is a registered 501(c)(3) nonprofit (EIN 87-2836252). Your gift goes directly to Palomacy on its own website. This game does not collect or handle any funds and gives no in-game items or advantages for a gift.',
  },
  {
    id: 'pigeonlife',
    name: 'PigeonLife.org',
    blurb: 'Independent rescue care & education',
    url: 'https://pigeonlife.org/',
    cta: 'Visit PigeonLife.org',
    enabled: true,
    note: 'PigeonLife.org is an independent rescue care and education project. It is not a tax-exempt charity: gifts are not tax-deductible unless designated for a tax-exempt purpose. This game never handles funds.',
  },
];
