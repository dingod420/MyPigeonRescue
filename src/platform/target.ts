/**
 * v1.35: Build target and QA gate.
 * - web: the standalone PWA (default).
 * - fb: the Facebook Instant Games build (`npm run build:fb`, which loads .env.fb with VITE_TARGET=fb).
 */
export type BuildTarget = 'web' | 'fb';

/** Anything other than "fb" (ignoring case and spaces) is the web build. */
export function resolveBuildTarget(value: unknown): BuildTarget {
  return String(value ?? '').trim().toLowerCase() === 'fb' ? 'fb' : 'web';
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
export const IS_FB_BUILD = BUILD_TARGET === 'fb';

/**
 * QA tools (Settings → Testing and the window.__mpr debug hook) show in local dev
 * and with ?qa=1 on a built web copy. They never show in the Facebook build.
 */
export function qaModeEnabled(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
  dev: boolean = readEnv().DEV === true,
): boolean {
  if (IS_FB_BUILD) return false;
  return dev || parseQaFlag(search);
}
