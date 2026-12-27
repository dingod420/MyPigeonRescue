import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * v1.35: fb builds have no service worker. Stub the PWA register module so main.ts still builds.
 * Real PWA registration stays on the web build only.
 */
function fbPwaStub(): Plugin {
  const id = 'virtual:pwa-register';
  const resolved = '\0virtual:pwa-register';
  return {
    name: 'mpr-fb-pwa-stub',
    resolveId(source) {
      return source === id ? resolved : null;
    },
    load(source) {
      return source === resolved ? 'export function registerSW() { return async () => {}; }' : null;
    },
  };
}

/**
 * v1.36: the Facebook build loads the Instant Games SDK 8.0 from Meta's CDN and drops the PWA manifest link.
 * The SDK must never be copied into the repo or the bundle.
 */
const FB_SDK_URL = 'https://connect.facebook.net/en_US/fbinstant.8.0.js';
function fbSdkHtml(): Plugin {
  return {
    name: 'mpr-fb-sdk',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return {
          html: html.replace(/\s*<link rel="manifest"[^>]*>/i, ''),
          // Head-prepend keeps the SDK tag ahead of the deferred game bundle in the built page.
          tags: [{ tag: 'script', attrs: { src: FB_SDK_URL }, injectTo: 'head-prepend' }],
        };
      },
    },
  };
}

/**
 * v1.36: the Facebook build swaps the support-link module for an empty stub, so no donation link,
 * outside organisation name or support call-to-action text can enter the Facebook bundle.
 */
function fbSupportStub(): Plugin {
  const resolved = '\0mpr-fb-support-stub';
  return {
    name: 'mpr-fb-support-stub',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './supportLinks' && importer && /(^|[\\/])src[\\/]data[\\/]about\.ts$/.test(importer)) return resolved;
      return null;
    },
    load(source) {
      return source === resolved
        ? 'export const SUPPORT_GROUPS_ALL = [];\nexport const ABOUT_SUPPORT_LEAD = "";\nexport const ABOUT_SUPPORT_HEADING = "";'
        : null;
    },
  };
}

export default defineConfig(({ mode }) => {
  // VITE_TARGET=fb (from .env.fb with `vite build --mode fb`) makes the Facebook Instant Games bundle.
  // `vite build --mode hostgator` makes the self-hosted web copy (privacy link /privacy, see .env.hostgator);
  // scripts/package-hostgator.mjs then patches the copied privacy page before zipping.
  // Anything else builds the standalone web PWA.
  const env = loadEnv(mode, '.', 'VITE_');
  const isFb = env.VITE_TARGET === 'fb';
  return {
    base: isFb ? './' : '/',
    plugins: [
      ...(isFb
        ? [fbSupportStub(), fbSdkHtml(), fbPwaStub()]
        : [VitePWA({
            registerType: 'prompt',
            injectRegister: false,
            manifest: false,
            includeAssets: ['icons/*.png', 'icons/*.svg', 'art/*', 'audio/*'],
            workbox: {
              globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,woff,woff2}'],
              navigateFallback: '/index.html',
              // v1.51: never answer the Privacy Policy page (/privacy) with the game shell.
              // v1.61: the same for the Terms of Service page (/terms).
              navigateFallbackDenylist: [/^\/privacy/, /^\/terms/],
              cleanupOutdatedCaches: true,
              // v1.3: explicit cache id so a deploy purges stale offline assets.
              cacheId: 'mpr-v1-3',
              clientsClaim: false,
              skipWaiting: false,
            },
          })]),
    ],
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: ['.agent37.app', '.style.dev'],
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 900,
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
    },
  } as any;
});
