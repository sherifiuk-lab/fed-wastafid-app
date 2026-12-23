/**
 * Post photos are shown like the big social apps' feeds: full width, in a frame between
 * portrait 4:5 and landscape 1.91:1. A photo whose shape is close to its frame fills it edge to
 * edge; one much taller or wider is shown whole inside the frame, on a blurred copy of itself,
 * so no writing on it is ever cut off (see `frameFit`).
 *
 * On upload the whole picture is kept (only a very long strip, past 9:16 or 3:1, is trimmed
 * evenly from both ends), scaled to 1080 px wide at most and sent as JPEG.
 */
export const PHOTO_WIDTH = 1080;
/** The feed frame's shape. */
export const MIN_RATIO = 4 / 5;
export const MAX_RATIO = 1.91;
/** Shapes kept on upload. */
export const KEEP_MIN_RATIO = 9 / 16;
export const KEEP_MAX_RATIO = 3;
/** The most of a photo that may be cut away to fill its frame edge to edge. */
export const MAX_CUT = 0.12;

export const clampRatio = (w: number, h: number): number =>
  w > 0 && h > 0 ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, w / h)) : 1;

export interface FrameFit {
  /** Width ÷ height of the frame in the feed. */
  ratio: number;
  /** `cover`: fills the frame (a thin slice at most is cut). `contain`: whole, on a blur. */
  fit: 'cover' | 'contain';
}

/** How a w×h photo sits in the feed. Unknown sizes get a square frame, filled. */
export function frameFit(w: number, h: number): FrameFit {
  if (!(w > 0 && h > 0)) return { ratio: 1, fit: 'cover' };
  const own = w / h;
  const ratio = clampRatio(w, h);
  const cut = 1 - Math.min(own / ratio, ratio / own);
  return { ratio, fit: cut <= MAX_CUT ? 'cover' : 'contain' };
}

/** Narrower than this (width ÷ height) a video is a real reel, shown tall. */
export const TALL_RATIO = 0.7;

/** A tall (9:16-like) video. Unknown sizes count as tall until the video says otherwise. */
export const isTall = (w: number, h: number): boolean => !(w > 0 && h > 0) || w / h < TALL_RATIO;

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
  const ratio = Math.min(KEEP_MAX_RATIO, Math.max(KEEP_MIN_RATIO, w / h));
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
