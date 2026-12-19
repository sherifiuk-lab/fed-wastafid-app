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

export interface AvatarFiles {
  small: Blob;
  /** null when the source is no bigger than the thumbnail. */
  big: Blob | null;
  ext: 'webp' | 'jpg';
}

/** Side of the big copy: 512px, never more than the picture itself. */
export function avatarBigSide(width: number, height: number): number {
  return Math.min(512, Math.min(width, height));
}

/**
 * A profile photo as two square files: a 128px thumbnail for lists and a 512px copy for the
 * member page. WebP where the browser can write it (about a third lighter), JPEG elsewhere.
 */
export async function imageToAvatarFiles(source: Blob): Promise<AvatarFiles> {
  const bitmap = await createImageBitmap(source);
  try {
    const webp = await squareBlob(bitmap, 128, 'image/webp', 0.82);
    const ext = webp?.type === 'image/webp' ? 'webp' : 'jpg';
    const type = ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const small = ext === 'webp' ? webp : await squareBlob(bitmap, 128, type, 0.86);
    if (!small) throw new Error('image-unreadable');
    const side = avatarBigSide(bitmap.width, bitmap.height);
    const big = side > 128 ? await squareBlob(bitmap, side, type, 0.82) : null;
    return { small, big, ext };
  } finally {
    bitmap.close();
  }
}

function squareBlob(
  bitmap: ImageBitmap,
  size: number,
  type: string,
  quality: number,
): Promise<Blob | null> {
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // A see-through PNG would turn black in a JPEG.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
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
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}
