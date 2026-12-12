import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import cascadeLayers from '@csstools/postcss-cascade-layers';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin as PostcssPlugin } from 'postcss';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Live updates for the Android/iOS app (src/lib/liveUpdate.ts): every build has a version (the
 * git commit when known) and writes live/manifest.json listing its files with their sha-256.
 * The installed app downloads a newer build from the site when its native level matches.
 */
const BUNDLE_VERSION =
  process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA ?? `local-${Date.now().toString(36)}`;
const NATIVE_LEVEL = (
  JSON.parse(readFileSync(new URL('./native-level.json', import.meta.url), 'utf8')) as {
    level: number;
  }
).level;
// Site-only files the app never needs.
const NOT_IN_APP =
  /^(live\/|sw\.js$|workbox-|registerSW|\.well-known\/|_headers$|_redirects$|privacy\/|terms\/|delete-account\/|og-image)/;

function liveManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'fw-live-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files: { path: string; size: number; sha256: string }[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) {
            walk(full);
            continue;
          }
          const path = relative(outDir, full).split(sep).join('/');
          if (NOT_IN_APP.test(path)) continue;
          const data = readFileSync(full);
          files.push({
            path,
            size: data.length,
            sha256: createHash('sha256').update(data).digest('hex'),
          });
        }
      };
      walk(outDir);
      files.sort((a, b) => a.path.localeCompare(b.path));
      mkdirSync(join(outDir, 'live'), { recursive: true });
      writeFileSync(
        join(outDir, 'live', 'manifest.json'),
        JSON.stringify({ version: BUNDLE_VERSION, nativeLevel: NATIVE_LEVEL, files }),
      );
    },
  };
}

/**
 * Older Android WebView (the Facebook and WhatsApp in-app browsers, not updated like Chrome)
 * misreads parts of Tailwind 4's CSS. Rewrite the built CSS so it still looks right there; on
 * current browsers it renders the same:
 * - `@layer` (WebView < 99 drops every rule inside it: a page with no styles at all) becomes
 *   plain rules with the same priority.
 * - Gradients `… in oklab` (WebView < 111 drops the whole background: white text on the
 *   level card, points and wallet headers became invisible) interpolate in sRGB instead.
 * - `dvh` (WebView < 108) gets a `vh` value just before it.
 */
const oldWebViewFixes: PostcssPlugin = {
  postcssPlugin: 'fw-old-webview',
  Declaration(decl) {
    if (decl.prop === '--tw-gradient-position' && /\bin oklab\b/.test(decl.value)) {
      decl.value = decl.value.replace(/\s*\bin oklab\b/, '').trim() || 'to bottom';
    }
    if (/\d(dvh)\b/.test(decl.value) && !decl.prop.startsWith('--')) {
      const fallback = decl.value.replace(/(\d)dvh\b/g, '$1vh');
      const prev = decl.prev();
      if (!(prev?.type === 'decl' && prev.prop === decl.prop && prev.value === fallback)) {
        decl.cloneBefore({ value: fallback });
      }
    }
  },
};

// `base` is relative so the same build works on GitHub Pages (sub-path) and inside Capacitor.
export default defineConfig({
  base: './',
  define: {
    __BUNDLE_VERSION__: JSON.stringify(BUNDLE_VERSION),
  },
  plugins: [
    liveManifest(),
    react(),
    tailwindcss(),
    VitePWA({
      // Registered from src/pwa.ts, and only on the web (not inside the native app).
      injectRegister: false,
      // A new version waits for «حدّث دلوقتي» (src/features/install/WebUpdateBanner.tsx).
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'og-image-v3.jpg'],
      manifest: {
        id: './',
        name: 'فيد واستفيد - مجتمع العروض والمكافآت',
        short_name: 'فيد واستفيد',
        description: 'شارك العروض مع أصحابك واكسب نقاطاً وهدايا مجانية',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0CC13A',
        theme_color: '#008069',
        dir: 'rtl',
        lang: 'ar',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // App shell only. Supabase (another origin) is never cached: points and draws are live.
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: 'index.html',
        // Cloudflare Functions and App Links files are never the app shell.
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/\.well-known\//,
          /^\/(privacy|terms|delete-account)(\/|$)/,
          /^\/app\.apk$/,
        ],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
  css: {
    // Runs on Tailwind's output before the file gets its hashed name.
    postcss: { plugins: [cascadeLayers(), oldWebViewFixes] },
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: ['es2020', 'chrome80', 'safari14'],
    rolldownOptions: {
      output: {
        // Long-lived vendor chunks: app updates don't re-download the libraries.
        codeSplitting: {
          groups: [
            { name: 'supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ },
            {
              name: 'react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/,
            },
            { name: 'capacitor', test: /[\\/]node_modules[\\/]@capacitor[\\/]/ },
            { name: 'radix', test: /[\\/]node_modules[\\/]@radix-ui[\\/]/ },
            {
              name: 'libs',
              test: /[\\/]node_modules[\\/](i18next|react-i18next|zod|react-hook-form|@hookform|@tanstack|zustand)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
