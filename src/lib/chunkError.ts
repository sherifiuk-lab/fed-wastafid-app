import { reportClientError } from './errorLog';

/** A page's code file is gone (a new version went live while the app was open). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  // Safari words it "'text/html' is not a valid JavaScript MIME type": the file was answered
  // with the site's page instead of code.
  return /dynamically imported module|module script failed|loading chunk|ChunkLoadError|Unable to preload CSS|valid JavaScript MIME type/i.test(
    message,
  );
}

/**
 * Reloads without the offline copy: a code file saved while a new version was going live can
 * hold the site's page instead of code, and would break the same page on every reload.
 */
export async function reloadFresh(error?: unknown): Promise<void> {
  try {
    // The browser's own cache can hold the wrong answer too, and a reload would reuse it.
    const file = failedFile(error);
    if (file) await fetch(file, { cache: 'reload' }).catch(() => undefined);
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Reloading is still the best we can do.
  }
  window.location.reload();
}

/** The code file named in the browser's error (Chrome and Firefox name it, Safari does not). */
export function failedFile(error: unknown): string | null {
  const url = /https?:\/\/\S+\/assets\/[\w.-]+\.js/.exec(
    error instanceof Error ? error.message : '',
  )?.[0];
  return url && new URL(url).origin === window.location.origin ? url : null;
}

/**
 * Loads a page's code. When its file fails, asks once more under an address no cache has seen
 * (`?r=…`): a Cloudflare location near the member can keep answering with a wrong saved copy,
 * which reloading the page never fixes.
 */
export async function loadPage<T>(
  load: () => Promise<T>,
  importUrl: (url: string) => Promise<T> = (url) => import(/* @vite-ignore */ url) as Promise<T>,
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    const file = isChunkLoadError(error) ? failedFile(error) : null;
    if (!file) throw error;
    let page: T;
    try {
      page = await importUrl(`${file}?r=${Date.now().toString(36)}`);
    } catch {
      throw error;
    }
    // The member sees nothing, but we still hear that a saved copy is wrong.
    void reportClientError(new Error(`Recovered page file: ${file}`));
    return page;
  }
}
