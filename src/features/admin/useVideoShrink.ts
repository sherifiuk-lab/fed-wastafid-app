import { useRef, useState } from 'react';
import type { CompressOptions } from './compressVideo';

/**
 * State of the in-browser video shrink (compressVideo) for an upload form: the progress to show
 * and a way to cancel it.
 */
export function useVideoShrink() {
  const [progress, setProgress] = useState<number | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  return {
    /** 0..1 while shrinking, null otherwise. */
    progress,
    /** Options for prepareAdUpload(); call once per upload. */
    begin: (): CompressOptions => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      return {
        signal: c.signal,
        onProgress: (p) => {
          if (!c.signal.aborted) setProgress(p);
        },
      };
    },
    end: () => {
      ctrl.current = null;
      setProgress(null);
    },
    cancel: () => {
      ctrl.current?.abort();
    },
  };
}
