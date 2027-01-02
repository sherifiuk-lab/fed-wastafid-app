import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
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
  /^(live\/|sw\.js$|push-sw\.js$|workbox-|registerSW|\.well-known\/|_headers$|_redirects$|privacy\/|terms\/|delete-account\/|og-image|sounds\/|404\.html$)/;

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
 * A page loaded on demand may need only its own file besides the ones the app starts with, so
 * `loadPage` (src/lib/chunkError.ts) can replace a file that arrived wrong. Add anything two
 * such pages share to the `shared` group below.
 */
function onePageOneFile(): Plugin {
  return {
    name: 'fw-one-page-one-file',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((f) => f.type === 'chunk');
      const imports = new Map(chunks.map((c) => [c.fileName, c.imports]));
      const start = new Set<string>();
      const add = (file: string) => {
        if (start.has(file)) return;
        start.add(file);
        imports.get(file)?.forEach(add);
      };
      chunks
        .filter((c) => c.isEntry)
        .forEach((c) => {
          add(c.fileName);
        });
      for (const c of chunks) {
        if (!c.isDynamicEntry || !c.name.endsWith('Page')) continue;
        const extra = c.imports.filter((f) => !start.has(f));
        if (extra.length) this.error(`${c.fileName} also needs ${extra.join(', ')}`);
      }
    },
  };
}

// `base` is relative so the same build works on GitHub Pages (sub-path) and inside Capacitor.
export default defineConfig({
  base: './',
  define: {
    __BUNDLE_VERSION__: JSON.stringify(BUNDLE_VERSION),
  },
  plugins: [
    liveManifest(),
    onePageOneFile(),
    react(),
    tailwindcss(),
    VitePWA({
      // Registered from src/pwa.ts, and only on the web (not inside the native app).
      injectRegister: false,
      // A new version waits for «حدّث دلوقتي» (src/features/install/WebUpdateBanner.tsx).
      registerType: 'prompt',
      // Precached for offline use. Link-preview pictures and the 512 px store icons are only
      // read by other apps, so they stay out (the browser fetches the manifest icons itself).
      includeAssets: ['favicon.svg', 'favicon-32.png', 'icon-192.png'],
      includeManifestIcons: false,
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
        theme_color: '#06302a',
        dir: 'rtl',
        lang: 'ar',
        // The installed site (Android) in the phone's share list: src/state/shareIn.ts.
        share_target: {
          action: './',
          method: 'GET',
          params: { title: 'share_title', text: 'share_text', url: 'share_url' },
        },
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
        // The first visit downloads all of this in the background, next to the first ad
        // video, so only what the member screens need offline is listed.
        globPatterns: ['**/*.{js,css,html,svg,webmanifest}'],
        globIgnores: [
          // The admin screen (≈110 KB) is for the owner's phone only; it loads when opened.
          '**/AdminPage-*.js',
          // Video shrinking (≈780 KB): only for advertisers uploading a video.
          '**/mediabunny-*.js',
          // Writes AAC where the phone can't (≈1.1 MB): only for a video with an added sound.
          '**/aac-encoder-*.js',
          // Only the site's server answers with it.
          '404.html',
          // Part of the service worker itself.
          'push-sw.js',
          // Static legal pages are served by the site, never by the app shell.
          'privacy/**',
          'terms/**',
          'sounds/**',
          'delete-account/**',
        ],
        navigateFallback: 'index.html',
        // Cloudflare Functions and App Links files are never the app shell.
        navigateFallbackDenylist: [
          /^\/api\//,
          // Shared links: the installed copy opened them as an empty page.
          /^\/(p|l)\//,
          /^\/\.well-known\//,
          /^\/(privacy|terms|delete-account|sounds)(\/|$)/,
          /^\/app\.apk$/,
        ],
        // Notifications on the site: public/push-sw.js.
        importScripts: ['push-sw.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: ['es2020', 'chrome80', 'safari14'],
    rolldownOptions: {
      output: {
        // 10 characters: new names for every file, so the wrong copies saved at Cloudflare under the
        // old 8-character names are never asked for again.
        entryFileNames: 'assets/[name]-[hash:10].js',
        chunkFileNames: 'assets/[name]-[hash:10].js',
        // Long-lived vendor chunks: app updates don't re-download the libraries.
        codeSplitting: {
          groups: [
            { name: 'supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ },
            {
              name: 'react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/,
            },
            {
              // Code that two on-demand pages share (≈20 KB), loaded when the app starts, so each page
              // needs only its own file (onePageOneFile checks that).
              name: 'shared',
              test: /[\\/]src[\\/](features[\\/]khawater[\\/](PostCard|MoreOnScroll)|features[\\/]rewards[\\/](queries|JoinSheet|PrizeSheet|Wheel|status|useReveal|useJoinDraw|celebrate|certificate|format|pointsValue)|features[\\/]wallet[\\/]money|features[\\/]live[\\/](useLive|shareLive|reactions|GiftFans|LiveLinks|useMyCoupons)|api[\\/](draws|live|sounds)|lib[\\/]wheel)\.tsx?$/,
            },
            { name: 'capacitor', test: /[\\/]node_modules[\\/]@capacitor[\\/]/ },
            { name: 'radix', test: /[\\/]node_modules[\\/]@radix-ui[\\/]/ },
            // Video shrinking before upload (features/admin/compressVideo.ts): loaded only when
            // an advertiser uploads a video, and kept out of the precache below.
            { name: 'mediabunny', test: /[\\/]node_modules[\\/]mediabunny[\\/]/ },
            { name: 'aac-encoder', test: /[\\/]node_modules[\\/]@mediabunny[\\/]/ },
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
