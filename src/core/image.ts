/**
 * Photo handling: shrink and squeeze every photo so the app stays light and fast, and so
 * syncing between family phones is quick on a poor connection.
 *
 * Every photo ends up as a JPEG, at most 720 pixels on its long side, aiming for 90 KB or less.
 * (JPEG, not WebP: some phones cannot encode WebP.)
 */
import { outputSize, type Rect } from './crop';

export const PHOTO_MAX_SIDE = 720;
export const PHOTO_TARGET_BYTES = 90 * 1024;
/** Pictures are shrunk to this before cropping so a 12-megapixel photo does not fill the phone's memory. */
export const WORKING_MAX_SIDE = 2000;
const MIN_SIDE = 360;
const QUALITIES = [0.86, 0.8, 0.74, 0.68, 0.62, 0.56];

export interface Attempt {
  w: number;
  h: number;
  quality: number;
}

/** The sizes and qualities to try, best looking first. Each step is smaller than the one before. */
export function attemptsFor(w: number, h: number, minSide = MIN_SIDE): Attempt[] {
  const out: Attempt[] = [];
  let cw = w;
  let ch = h;
  for (let round = 0; round < 6; round++) {
    for (const q of QUALITIES) out.push({ w: cw, h: ch, quality: q });
    const nw = Math.round(cw * 0.8);
    const nh = Math.round(ch * 0.8);
    if (Math.max(nw, nh) < minSide) break;
    cw = nw;
    ch = nh;
  }
  return out;
}

export type Encoder = (w: number, h: number, quality: number) => Promise<Blob>;

export interface Squeezed {
  blob: Blob;
  width: number;
  height: number;
  quality: number;
}

/** Tries the ladder until the picture is small enough. If none is, returns the smallest one tried. */
export async function squeeze(w: number, h: number, encode: Encoder, target = PHOTO_TARGET_BYTES): Promise<Squeezed> {
  let best: Squeezed | null = null;
  for (const a of attemptsFor(w, h)) {
    const blob = await encode(a.w, a.h, a.quality);
    const candidate = { blob, width: a.w, height: a.h, quality: a.quality };
    if (!best || blob.size < best.blob.size) best = candidate;
    if (blob.size <= target) return candidate;
  }
  return best as Squeezed;
}

function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the picture.'))), 'image/jpeg', quality));
}

/** Opens a picture the right way up (camera rotation applied) and shrinks it to a working size. */
export async function loadWorking(file: Blob, maxSide = WORKING_MAX_SIDE): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not a picture.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This picture could not be opened. Try a JPEG or PNG photo.');
  }
  try {
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = newCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot work with pictures.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/** A copy of the picture turned a quarter turn clockwise. */
export function rotateRight(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = newCanvas(src.height, src.width);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('This browser cannot work with pictures.');
  ctx.translate(out.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return out;
}

/** Cuts the chosen part out of the picture, shrinks it and compresses it. */
export async function cutAndSqueeze(src: HTMLCanvasElement, rect: Rect, target = PHOTO_TARGET_BYTES): Promise<Squeezed> {
  const size = outputSize(rect, PHOTO_MAX_SIDE);
  // Cut once at full output size, then only scale that down if the picture is still too big.
  const base = newCanvas(size.w, size.h);
  const bctx = base.getContext('2d');
  if (!bctx) throw new Error('This browser cannot work with pictures.');
  bctx.fillStyle = '#ffffff';
  bctx.fillRect(0, 0, size.w, size.h);
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(src, rect.x, rect.y, rect.w, rect.h, 0, 0, size.w, size.h);
  return squeeze(
    size.w,
    size.h,
    async (w, h, q) => {
      if (w === size.w && h === size.h) return toJpeg(base, q);
      const c = newCanvas(w, h);
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('This browser cannot work with pictures.');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(base, 0, 0, w, h);
      return toJpeg(c, q);
    },
    target,
  );
}

/** Compresses a whole picture without cropping (used when nobody crops). */
export async function compressWhole(file: Blob): Promise<Squeezed> {
  const work = await loadWorking(file);
  return cutAndSqueeze(work, { x: 0, y: 0, w: work.width, h: work.height });
}

export function formatKb(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
