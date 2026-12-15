import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Reader = (v: HTMLVideoElement) => Promise<string | null>;

interface NativeDetector {
  detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}

/** The browser's own QR reader when it has one (Android Chrome), otherwise jsQR (loaded on demand). */
async function makeReader(): Promise<Reader> {
  const Native = (
    globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => NativeDetector }
  ).BarcodeDetector;
  if (Native) {
    try {
      const d = new Native({ formats: ['qr_code'] });
      return async (v) => (await d.detect(v))[0]?.rawValue ?? null;
    } catch {
      // No QR support in this browser's detector: use jsQR.
    }
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return (v) => {
    if (!ctx) return Promise.resolve(null);
    const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return Promise.resolve(
      jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })?.data ??
        null,
    );
  };
}

/**
 * The back camera inside a frame. Calls `onCode` for each QR it reads; the same code is
 * ignored for a few seconds so holding the phone still doesn't send it again.
 */
export function QrScanner({ onCode, paused }: { onCode: (code: string) => void; paused: boolean }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const onCodeRef = useRef(onCode);
  const pausedRef = useRef(paused);
  useEffect(() => {
    onCodeRef.current = onCode;
    pausedRef.current = paused;
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    const run = { alive: true };
    const isAlive = () => run.alive;
    let last = { code: '', at: 0 };

    void (async () => {
      // Missing on plain-http pages and some old WebViews.
      if (!(navigator.mediaDevices as MediaDevices | undefined)) {
        setError(t('advertiser.scan.noCamera'));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        if (run.alive) setError(t('advertiser.scan.denied'));
        return;
      }
      const v = video.current;
      if (!run.alive || !v) {
        stream.getTracks().forEach((tr) => {
          tr.stop();
        });
        return;
      }
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const read = await makeReader();

      const tick = async () => {
        if (!run.alive) return;
        if (!pausedRef.current && v.readyState >= 2 && v.videoWidth) {
          const code = (await read(v).catch(() => null))?.trim();
          const now = Date.now();
          if (isAlive() && code && (code !== last.code || now - last.at > 4000)) {
            last = { code, at: now };
            onCodeRef.current(code);
          }
        }
        timer = window.setTimeout(() => void tick(), 200);
      };
      void tick();
    })();

    return () => {
      run.alive = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((tr) => {
        tr.stop();
      });
    };
  }, [t]);

  return (
    <div className="relative overflow-hidden rounded-chip bg-black">
      {error ? (
        <p role="alert" className="p-4 text-center text-sm font-semibold text-white">
          {error}
        </p>
      ) : (
        <>
          <video
            ref={video}
            muted
            playsInline
            className="aspect-square w-full object-cover"
            aria-label={t('advertiser.scan.camera')}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-[18%] rounded-chip border-4 border-white/80"
          />
        </>
      )}
    </div>
  );
}
