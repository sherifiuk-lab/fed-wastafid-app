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
export async function reloadFresh(): Promise<void> {
  try {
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
