/**
 * Square-crops an image file and encodes it as a JPEG data URL of `size` pixels that fits
 * `maxChars` (set_my_avatar accepts ≤ 60 000 characters for the thumbnail).
 */
export async function imageFileToAvatarDataUrl(
  file: Blob,
  size = 128,
  maxChars = 60_000,
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    return squareJpeg(bitmap, size, maxChars);
  } finally {
    bitmap.close();
  }
}

/**
 * The two copies of a profile photo: a 128px thumbnail that lists carry, and a 512px copy
 * (≤ 200 000 characters) shown only on the member page and the full-screen viewer.
 */
export async function imageFileToAvatarPair(file: Blob): Promise<{ small: string; big: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    const small = squareJpeg(bitmap, 128, 60_000);
    const side = Math.min(bitmap.width, bitmap.height);
    // Never upscale: a small source gets a copy of its own size (still sharper than 128px).
    const bigSize = Math.max(128, Math.min(512, side));
    let big = '';
    try {
      big = squareJpeg(bitmap, bigSize, 200_000);
    } catch {
      big = '';
    }
    return { small, big };
  } finally {
    bitmap.close();
  }
}

function squareJpeg(bitmap: ImageBitmap, size: number, maxChars: number): string {
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  for (let quality = 0.86; quality >= 0.3; quality -= 0.08) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= maxChars) return url;
  }
  throw new Error('image-too-large');
}
