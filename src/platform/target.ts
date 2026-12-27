/**
 * v1.62: Build target and QA gate.
 * - web: the standalone PWA (default; Cloudflare Pages / Freebuff / HostGator). Saves in the browser,
 *   keeps the manifest and the service worker, and shows the full About page with links.
 * - portal: the shared HTML5 portal build for itch.io, Newgrounds, Game Jolt and Mayavoo. Relative
 *   paths, no service worker, full About page with clickable links only.
 * - stripped: the portal build for Coolmath Games and Kongregate. No outside links, no URLs, no
 *   free-text name inputs and no network code.
 *
 * VITE_TARGET picks the target; VITE_PWA=1|0 turns the PWA on or off (unset keeps it on for web only).
 */
export type BuildTarget = 'web' | 'portal' | 'stripped';

export function resolveBuildTarget(value: unknown): BuildTarget {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'portal') return 'portal';
  if (v === 'stripped') return 'stripped';
  return 'web';
}

/** VITE_PWA=1|0 wins. When unset, the PWA stays on for the web target and off for portal and stripped. */
export function resolvePwaFlag(value: unknown, target: BuildTarget = 'web'): boolean {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return true;
  if (v === '0' || v === 'false' || v === 'off' || v === 'no') return false;
  return target === 'web';
}

/** True when the page address carries ?qa=1 (or bare ?qa). ?qa=0 turns it off. */
export function parseQaFlag(search: string): boolean {
  const raw = String(search ?? '').replace(/^\?/, '');
  if (!raw || !new URLSearchParams(raw).has('qa')) return false;
  const value = (new URLSearchParams(raw).get('qa') ?? '').trim().toLowerCase();
  return value !== '0' && value !== 'false' && value !== 'off';
}

type EnvLike = Record<string, unknown>;

function readEnv(): EnvLike {
  try {
    return ((import.meta as unknown as { env?: EnvLike }).env ?? {}) as EnvLike;
  } catch {
    return {};
  }
}

export const BUILD_TARGET: BuildTarget = resolveBuildTarget(readEnv().VITE_TARGET);
export const IS_WEB_BUILD = BUILD_TARGET === 'web';
export const IS_PORTAL_BUILD = BUILD_TARGET === 'portal';
export const IS_STRIPPED_BUILD = BUILD_TARGET === 'stripped';
export const PWA_ENABLED = resolvePwaFlag(readEnv().VITE_PWA, BUILD_TARGET);

/**
 * QA tools (Settings → Testing and the window.__mpr debug hook) show in local dev
 * and with ?qa=1 on a built web copy. They never show in the portal or stripped builds.
 */
export function qaModeEnabled(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
  dev: boolean = readEnv().DEV === true,
): boolean {
  if (BUILD_TARGET !== 'web') return false;
  return dev || parseQaFlag(search);
}
