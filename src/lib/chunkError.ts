/** A page's code file is gone (a new version went live while the app was open). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|module script failed|loading chunk|ChunkLoadError|Unable to preload CSS/i.test(
    message,
  );
}
