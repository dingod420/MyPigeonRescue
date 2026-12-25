/**
 * v1.36: Web-only support groups and their links, kept in their own module.
 * The Facebook build swaps this module for an empty stub (vite.config.ts), so no donation
 * link or outside organisation name ever enters the Facebook bundle.
 */

export const ABOUT_SUPPORT_LEAD =
  'Want to help real birds in need? Supporting outside organizations is completely optional and grants no in-game items or advantages.';

export const ABOUT_SUPPORT_HEADING = '💛 Support Real Pigeons';

export interface SupportGroup {
  id: string;
  name: string;
  blurb: string;
  url: string;
  cta: string;
  /** false keeps the entry in this file but off the About page until the site is live. */
  enabled: boolean;
  note: string;
}

export const SUPPORT_GROUPS_ALL: SupportGroup[] = [
  {
    id: 'palomacy',
    name: 'Palomacy',
    blurb: 'Independent pigeon & dove rescue',
    url: 'https://pigeonrescue.org/donate/',
    cta: 'Donate directly to Palomacy',
    enabled: true,
    note: 'Palomacy Pigeon & Dove Adoptions is a registered 501(c)(3) nonprofit (EIN 87-2836252). Your gift goes directly to Palomacy on its own website. This game does not collect or handle any funds.',
  },
  {
    id: 'pigeonlife',
    name: 'PigeonLife.org',
    blurb: 'Independent rescue care & free educational resources',
    url: 'https://pigeonlife.org/',
    cta: 'Support PigeonLife.org',
    // v1.35: hidden until the site is live (its address did not resolve yet). Check its legal status before turning it on.
    enabled: false,
    note: 'PigeonLife.org is an independent rescue project. Check its website for how gifts are used.',
  },
];
