import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { resolveBuildTarget, resolvePwaFlag, type BuildTarget } from './src/platform/target';

/** Absolute path of a file under src/ (no Node imports needed in this config). */
const srcFile = (relativePath: string): string =>
  decodeURIComponent(new URL(`./src/${relativePath}`, import.meta.url).pathname);

/**
 * v1.62: three clean build modes, driven by VITE_TARGET=web|portal|stripped and VITE_PWA=1|0.
 * - web      (npm run build:web): standalone PWA with manifest and service worker, full About page.
 * - portal   (npm run build:portal): itch.io / Newgrounds / Game Jolt / Mayavoo. Relative paths, no
 *            service worker, no PWA prompts, full About page with click links only.
 * - stripped (npm run build:stripped): Coolmath Games / Kongregate. No links, URLs, domains, email
 *            addresses or free-text inputs; no cloud SDK chunk and no network fetches.
 * Every build uses base './' and sourcemap: false.
 */

/** Non-PWA builds have no service worker. Stub the PWA register module so main.ts still builds. */
function pwaRegisterStub(): Plugin {
  const id = 'virtual:pwa-register';
  const resolved = '\0virtual:pwa-register';
  return {
    name: 'mpr-pwa-register-stub',
    resolveId(source) {
      return source === id ? resolved : null;
    },
    load(source) {
      return source === resolved ? 'export function registerSW() { return async () => {}; }' : null;
    },
  };
}

/**
 * Stripped build: swap modules that carry links, domains, the cloud SDK, free-text inputs or fetch().
 * Rollup then bundles only the plain replacements, so none of the original code is in the output.
 */
const STRIPPED_SWAPS: Record<string, string> = {
  about: 'src/data/aboutStripped.ts',
  branding: 'src/data/brandingStripped.ts',
  cloudSave: 'src/systems/cloudSaveStub.ts',
  textInputs: 'src/ui/textInputsStripped.ts',
  customMusic: 'src/engine/customMusicStub.ts',
};

function strippedModules(): Plugin {
  return {
    name: 'mpr-stripped-modules',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !/[\\/]src[\\/]/.test(importer)) return null;
      const match = source.match(/(?:^|\/)(about|branding|cloudSave|textInputs|customMusic)$/);
      if (!match) return null;
      return srcFile(STRIPPED_SWAPS[match[1]].replace(/^src\//, ''));
    },
  };
}

/** Portal build: accounts are parked, so leave the Supabase SDK chunk out of the shared portal ZIP. */
function portalModules(): Plugin {
  const resolved = srcFile('systems/cloudSaveStub.ts');
  return {
    name: 'mpr-portal-modules',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !/[\\/]src[\\/]/.test(importer)) return null;
      return /(?:^|\/)cloudSave$/.test(source) ? resolved : null;
    },
  };
}

/**
 * Portal and stripped builds: rewrite http:// (and https:// on stripped) inside JS string literals to
 * escaped slashes. The runtime strings stay identical (three.js needs its w3.org SVG namespace), but
 * the bundle text holds no insecure http:// URL and the stripped bundle holds no URL at all.
 */
function escapeUrlLiterals(stripHttps: boolean): Plugin {
  return {
    name: 'mpr-escape-url-literals',
    enforce: 'post',
    // generateBundle runs after esbuild minification, so the escapes survive into the written files.
    generateBundle(_options, bundle) {
      const pattern = stripHttps ? /https?:\/\//g : /http:\/\//g;
      const escape = (text: string): string => text.replace(pattern, (m) => m.replace(/\//g, '\\x2f'));
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk') item.code = escape(item.code);
        else if (typeof item.source === 'string' && /\.(css|html)$/.test(item.fileName)) item.source = escape(item.source);
      }
    },
  };
}

/**
 * HTML per build target:
 * - all builds: root-relative href/src become relative ('./'), because base is './'.
 * - portal and stripped: no PWA manifest link, <html class="embed-root"> for iframe-safe CSS.
 * - stripped: plain title, no author meta, no PigeonLife.org byline.
 */
function htmlForTarget(target: BuildTarget): Plugin {
  return {
    name: 'mpr-html-target',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        let out = html.replace(/(href|src)="\/(?!\/)/g, '$1="./');
        if (target !== 'web') {
          out = out.replace(/\s*<link rel="manifest"[^>]*>/i, '');
          out = out.replace('<html lang="en">', '<html lang="en" class="embed-root">');
        }
        if (target === 'stripped') {
          out = out.replace(/<title>[^<]*<\/title>/, '<title>My Pigeon Rescue</title>');
          out = out.replace(/\s*<meta name="author"[^>]*>/i, '');
          out = out.replace(
            /<meta name="description" content="[^"]*"/,
            '<meta name="description" content="My Pigeon Rescue — a cozy cel-shaded pigeon rescue game. Scout, rescue, treat, decorate, and release."',
          );
          out = out.replace('<p class="pl-byline">By PigeonLife.org</p>', '<p class="pl-byline">A cozy pigeon rescue game</p>');
        }
        return out;
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  // `vite build --mode web` (.env.web: VITE_TARGET=web, VITE_PWA=1) is the standalone PWA.
  // `--mode portal` (.env.portal) and `--mode stripped` (.env.stripped) are the portal builds (VITE_PWA=0).
  // `--mode hostgator` (.env.hostgator) keeps the default web target and PWA.
  const env = loadEnv(mode, '.', 'VITE_');
  const target = resolveBuildTarget(env.VITE_TARGET);
  const pwa = resolvePwaFlag(env.VITE_PWA, target);
  const plugins: Plugin[] = [htmlForTarget(target)];
  if (target === 'stripped') plugins.push(strippedModules());
  else if (target === 'portal') plugins.push(portalModules());
  if (target !== 'web') plugins.push(escapeUrlLiterals(target === 'stripped'));
  if (pwa) {
    const pwaPlugins = VitePWA({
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
    }) as unknown;
    const flatPwa = (Array.isArray(pwaPlugins) ? pwaPlugins : [pwaPlugins]).flat(Infinity) as Plugin[];
    plugins.push(...flatPwa);
  } else {
    plugins.push(pwaRegisterStub());
  }
  return {
    base: './',
    plugins,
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
      // Portal and stripped builds must not ship Vite's modulepreload fetch polyfill.
      modulePreload: pwa ? undefined : { polyfill: false },
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
    },
  } as any;
});
