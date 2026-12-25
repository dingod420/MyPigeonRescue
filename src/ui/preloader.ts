/**
 * Preloader controller for the inline loading screen in index.html.
 * It eases the percent bar toward the latest loading milestone, then fades the screen out.
 */

// v1.34: hold the screen a little longer so the short intro (bird fly-in, logo bounce) can finish even on fast loads.
// With reduced motion there is no intro to watch, so the screen closes sooner.
const MIN_VISIBLE_MS = 1800;
const REDUCED_MOTION_MIN_MS = 900;
const FADE_MS = 460;

export interface PreloaderController {
  /** Set the loading milestone (0-100) and optional short phase line. */
  setProgress(pct: number, phase?: string): void;
  /** The game is ready: ease to 100% and fade the preloader away. */
  finish(): void;
  /** Remove the preloader at once (used when the game cannot start). */
  hideNow(): void;
  /** Wait for the hero image and display fonts, capped so a slow asset never blocks boot. */
  waitForAssets(maxWaitMs?: number): Promise<void>;
}

const NOOP: PreloaderController = {
  setProgress() {},
  finish() {},
  hideNow() {},
  async waitForAssets() {},
};

export function initPreloader(): PreloaderController {
  const root = document.getElementById('preloader');
  if (!root) return NOOP;

  const pctEl = document.getElementById('preloader-pct');
  const barEl = document.getElementById('preloader-bar');
  const fillEl = document.getElementById('preloader-fill');
  const phaseEl = document.getElementById('preloader-phase');
  const heroImg = root.querySelector<HTMLImageElement>('.pl-hero-art');
  const appEl = document.getElementById('app');
  const startedAt = performance.now();
  const reduceMotion =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let shown = 6;
  let target = 6;
  let finishing = false;
  let hidden = false;
  let rafId = 0;
  let lastTs = 0;
  let fadeTimer = 0;
  let lastBumpAt = 0;

  appEl?.setAttribute('inert', '');
  appEl?.setAttribute('aria-hidden', 'true');

  function render(): void {
    const value = Math.max(0, Math.min(100, Math.round(shown)));
    if (pctEl) pctEl.textContent = `${value}%`;
    if (barEl) {
      barEl.setAttribute('aria-valuenow', String(value));
      barEl.setAttribute('aria-valuetext', `${value} percent loaded`);
      barEl.style.setProperty('--p', String(value));
    }
    if (fillEl) fillEl.style.width = `${shown}%`;
  }

  function bump(): void {
    if (!pctEl || reduceMotion) return;
    const now = performance.now();
    if (now - lastBumpAt < 150) return;
    lastBumpAt = now;
    pctEl.classList.add('pl-bump');
    window.setTimeout(() => pctEl.classList.remove('pl-bump'), 170);
  }

  function tick(now: number): void {
    rafId = 0;
    if (hidden) return;
    const dt = Math.min(0.06, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    if (shown < target) {
      const remaining = target - shown;
      const rate = Math.max(22, remaining * 3.4);
      shown = Math.min(target, shown + rate * dt);
      render();
    }
    if (finishing && shown >= 99.95) {
      shown = 100;
      render();
      const hold = Math.max(0, (reduceMotion ? REDUCED_MOTION_MIN_MS : MIN_VISIBLE_MS) - (now - startedAt));
      fadeTimer = window.setTimeout(close, hold);
      return;
    }
    if (shown < target || finishing) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function ensureTicking(): void {
    if (rafId || hidden) return;
    lastTs = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  function revealApp(): void {
    appEl?.removeAttribute('inert');
    appEl?.removeAttribute('aria-hidden');
  }

  function close(): void {
    if (hidden) return;
    hidden = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    root?.classList.add('pl-done');
    root?.setAttribute('aria-hidden', 'true');
    revealApp();
    window.setTimeout(() => {
      root?.classList.add('pl-gone');
      root?.remove();
    }, reduceMotion ? 60 : FADE_MS);
  }

  function hideNow(): void {
    if (hidden) return;
    hidden = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (fadeTimer) window.clearTimeout(fadeTimer);
    rafId = 0;
    revealApp();
    root?.remove();
  }

  function setProgress(pct: number, phase?: string): void {
    if (hidden) return;
    const next = Math.max(0, Math.min(100, pct));
    if (next > target) target = next;
    if (phase && phaseEl && phaseEl.textContent !== phase) phaseEl.textContent = phase;
    bump();
    render();
    ensureTicking();
  }

  function finish(): void {
    if (hidden || finishing) return;
    finishing = true;
    target = 100;
    if (phaseEl) phaseEl.textContent = 'Opening the sanctuary…';
    bump();
    ensureTicking();
  }

  async function waitForAssets(maxWaitMs = 1600): Promise<void> {
    const waits: Promise<unknown>[] = [];
    try {
      const fonts = document.fonts;
      if (fonts && typeof fonts.load === 'function') {
        waits.push(fonts.load('700 44px Fredoka', 'My Pigeon RESCUE'));
        waits.push(fonts.load('500 20px Fredoka', 'Loading resources'));
        waits.push(fonts.load('700 16px Nunito', 'Loading resources'));
        waits.push(fonts.load('400 16px Nunito', 'Loading resources'));
        waits.push(fonts.ready);
      }
    } catch {
      // Font loading API is unavailable: keep booting.
    }
    if (heroImg) {
      if (typeof heroImg.decode === 'function') {
        waits.push(heroImg.decode().catch(() => undefined));
      } else if (!heroImg.complete) {
        waits.push(
          new Promise<void>((resolve) => {
            heroImg.addEventListener('load', () => resolve(), { once: true });
            heroImg.addEventListener('error', () => resolve(), { once: true });
          }),
        );
      }
    }
    if (!waits.length) return;
    await Promise.race([
      Promise.allSettled(waits),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, maxWaitMs);
      }),
    ]);
  }

  render();
  return { setProgress, finish, hideNow, waitForAssets };
}
