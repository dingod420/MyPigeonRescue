/**
 * v1.62: Branding for the stripped build (Coolmath Games, Kongregate).
 * vite.config.ts swaps src/data/branding.ts for this module when VITE_TARGET=stripped, so the
 * creator byline carries no domain or outside name in that bundle.
 */
export const APP_TITLE = 'My Pigeon Rescue';
export const APP_BYLINE = 'My Pigeon Rescue';
export const STUDIO_BADGE = '';
export const CREATOR_TAG = '';
/** Dark warm ink for sunny yellow and sky blue buttons (WCAG AA on bright fills). */
export const BRIGHT_BTN_INK = '#2B2129';
export const APP_VERSION = '1.0.0';
export const APP_DESCRIPTION =
  'A cozy cel-shaded pigeon rescue simulation. Scout the city, treat real pigeon ailments, decorate a sanctuary, and release healthy birds for reward draws.';
