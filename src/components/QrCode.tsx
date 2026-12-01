import { useEffect, useState } from 'react';

/** A QR image of `value`, drawn on the device (the library loads only when needed). */
export function QrCode({
  value,
  size = 200,
  label,
}: {
  value: string;
  size?: number;
  label: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void import('qrcode').then(({ toDataURL }) =>
      toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M' }).then((url) => {
        if (alive) setSrc(url);
      }),
    );
    return () => {
      alive = false;
    };
  }, [value, size]);
  return src ? (
    <img src={src} alt={label} width={size} height={size} className="rounded-chip bg-white" />
  ) : (
    <div style={{ width: size, height: size }} className="animate-pulse rounded-chip bg-chip" />
  );
}
