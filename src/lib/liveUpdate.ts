import { App } from '@capacitor/app';
import { Capacitor, WebView } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { z } from 'zod';
import { getAppFlavor } from './appFlavor';

/**
 * Live updates for the Android/iOS app: the screens (HTML/JS/CSS) come from the site, so a
 * change reaches the installed app without a new APK.
 *
 * On start the app reads https://rontab.com/live/manifest.json (written by vite.config.ts).
 * If that build is newer and needs the same native plugins (`nativeLevel`), it downloads every
 * file, checks its sha-256, and switches to it the next time the app goes to the background,
 * using Capacitor's own WebView base path (kept across restarts; a newly installed APK always
 * starts from its built-in files). A bundle that keeps crashing in its first seconds is
 * rolled back to the built-in files and never tried again.
 */

const manifestSchema = z.object({
  version: z.string().min(1),
  nativeLevel: z.number().int(),
  files: z.array(z.object({ path: z.string(), size: z.number(), sha256: z.string() })),
});
export type LiveManifest = z.infer<typeof manifestSchema>;

const PENDING = 'fw-live-pending';
const BAD = 'fw-live-bad';
/** A switched-to bundle that ran this long is kept. */
const HEALTHY_AFTER_MS = 15_000;
/** Starts in a row that didn't reach HEALTHY_AFTER_MS before rolling back. */
const MAX_BOOTS = 3;
/** Wait after start so the download never slows the first screen. */
const CHECK_AFTER_MS = 5_000;

export function shouldDownload(
  manifest: LiveManifest,
  running: string,
  nativeLevel: number,
  bad: readonly string[],
): boolean {
  return (
    manifest.nativeLevel === nativeLevel &&
    manifest.version !== running &&
    !bad.includes(manifest.version) &&
    manifest.files.some((f) => f.path === 'index.html')
  );
}

/** Folder name for a version (it comes from the network: keep it to safe characters). */
export const bundleDir = (version: string) =>
  `live/${version.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64)}`;

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const { value } = await Preferences.get({ key });
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

const writeJson = (key: string, value: unknown) =>
  Preferences.set({ key, value: JSON.stringify(value) });

/** Back to the files inside the APK, for this run and the next starts. */
async function rollBack(): Promise<void> {
  await WebView.setServerAssetPath({ path: 'public' });
  // Persists "public", which is not a folder on disk, so the next start uses the built-in files.
  await WebView.persistServerBasePath();
}

/** Called in every start: was this bundle just switched to, and does it run? */
async function watchPendingBundle(): Promise<void> {
  const pending = await readJson<{ version: string; boots: number } | null>(PENDING, null);
  if (!pending) return;
  if (pending.version !== __BUNDLE_VERSION__) {
    // The switch didn't happen (or a new APK was installed): nothing to watch.
    await Preferences.remove({ key: PENDING });
    return;
  }
  const boots = pending.boots + 1;
  if (boots >= MAX_BOOTS) {
    const bad = await readJson<string[]>(BAD, []);
    await writeJson(BAD, [...bad, pending.version].slice(-5));
    await Preferences.remove({ key: PENDING });
    await rollBack();
    return;
  }
  await writeJson(PENDING, { version: pending.version, boots });
  window.setTimeout(() => {
    void Preferences.remove({ key: PENDING });
  }, HEALTHY_AFTER_MS);
}

async function download(base: string, manifest: LiveManifest): Promise<boolean> {
  const dir = bundleDir(manifest.version);
  const queue = [...manifest.files];
  let ok = true;
  const worker = async () => {
    for (let file = queue.shift(); file && ok; file = queue.shift()) {
      const res = await fetch(new URL(encodeURI(file.path), base).toString());
      const data = res.ok ? await res.arrayBuffer() : null;
      if (!data || data.byteLength !== file.size || (await sha256Hex(data)) !== file.sha256) {
        ok = false;
        return;
      }
      await Filesystem.writeFile({
        path: `${dir}/${file.path}`,
        data: toBase64(data),
        directory: Directory.Data,
        recursive: true,
      });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return ok;
}

/** Removes downloaded bundles other than the running one and `keep`. */
async function cleanUp(keep: string): Promise<void> {
  try {
    const { files } = await Filesystem.readdir({ path: 'live', directory: Directory.Data });
    const keepDirs = new Set([bundleDir(keep), bundleDir(__BUNDLE_VERSION__)]);
    for (const f of files) {
      const path = `live/${f.name}`;
      if (!keepDirs.has(path)) {
        await Filesystem.rmdir({ path, directory: Directory.Data, recursive: true });
      }
    }
  } catch {
    // nothing downloaded yet
  }
}

async function switchTo(version: string): Promise<void> {
  const { uri } = await Filesystem.getUri({ path: bundleDir(version), directory: Directory.Data });
  await writeJson(PENDING, { version, boots: 0 });
  await WebView.setServerBasePath({ path: decodeURIComponent(uri.replace(/^file:\/\//, '')) });
  await WebView.persistServerBasePath();
}

async function checkForUpdate(nativeLevel: number): Promise<void> {
  const base = (import.meta.env.VITE_PUBLIC_URL ?? '').trim();
  if (!/^https:\/\//.test(base)) return;
  const res = await fetch(new URL('live/manifest.json', base).toString(), { cache: 'no-store' });
  const manifest = manifestSchema.parse(await res.json());
  const bad = await readJson<string[]>(BAD, []);
  if (!shouldDownload(manifest, __BUNDLE_VERSION__, nativeLevel, bad)) return;
  await cleanUp(manifest.version);
  if (!(await download(base, manifest))) return;
  // Switch while the member isn't looking: now if the app is already in the background,
  // otherwise the next time it goes there.
  if (document.hidden) {
    await switchTo(manifest.version);
    return;
  }
  const listener = await App.addListener('pause', () => {
    void listener.remove();
    void switchTo(manifest.version);
  });
}

/** Call once at startup. Does nothing on the web and in test builds. */
export function startLiveUpdates(): void {
  if (!Capacitor.isNativePlatform()) return;
  void (async () => {
    const flavor = await getAppFlavor();
    if (flavor.nativeLevel === null) return;
    await watchPendingBundle().catch(() => undefined);
    window.setTimeout(() => {
      void checkForUpdate(flavor.nativeLevel ?? 0).catch(() => undefined);
    }, CHECK_AFTER_MS);
  })();
}
