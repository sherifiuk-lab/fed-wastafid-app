/**
 * Post photos are shown like the big social apps' feeds: full width, between portrait 4:5 and
 * landscape 1.91:1 (anything in between keeps its shape). Taller or wider photos are cut
 * evenly from both sides, then scaled to 1080 px wide at most and sent as JPEG.
 */
export const PHOTO_WIDTH = 1080;
export const MIN_RATIO = 4 / 5;
export const MAX_RATIO = 1.91;

export const clampRatio = (w: number, h: number): number =>
  w > 0 && h > 0 ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, w / h)) : 1;

export interface PhotoCrop {
  /** Part of the source to keep. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Size of the result. */
  width: number;
  height: number;
}

export function photoCrop(w: number, h: number, max = PHOTO_WIDTH): PhotoCrop {
  const ratio = clampRatio(w, h);
  let sw = w;
  let sh = h;
  if (w / h > ratio) sw = Math.round(h * ratio);
  else if (w / h < ratio) sh = Math.round(w / ratio);
  const width = Math.min(max, sw);
  return {
    sx: Math.round((w - sw) / 2),
    sy: Math.round((h - sh) / 2),
    sw,
    sh,
    width,
    height: Math.round(width / ratio),
  };
}

export class PhotoProblem extends Error {
  constructor() {
    super('bad-photo');
  }
}

export interface PreparedPhoto {
  blob: Blob;
  width: number;
  height: number;
}

/** Crops and scales a picked picture for a post (see above). */
export async function preparePostPhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith('image/')) throw new PhotoProblem();
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoProblem();
  }
  try {
    const c = photoCrop(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = c.width;
    canvas.height = c.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PhotoProblem();
    // A see-through PNG would turn black in a JPEG.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bitmap, c.sx, c.sy, c.sw, c.sh, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.82);
    });
    if (!blob) throw new PhotoProblem();
    return { blob, width: c.width, height: c.height };
  } finally {
    bitmap.close();
  }
}
