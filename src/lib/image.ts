/**
 * Square-crops an image file and encodes it as a small JPEG data URL that fits the
 * server limit (set_my_avatar accepts ≤ 60 000 characters).
 */
export async function imageFileToAvatarDataUrl(
  file: Blob,
  size = 128,
  maxChars = 60_000,
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas-unavailable');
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
  } finally {
    bitmap.close();
  }
}
