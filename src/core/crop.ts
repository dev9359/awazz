/**
 * Maths for the photo cropper. No browser code here, so it can be tested on its own.
 *
 * The picture sits on a "stage". A fixed frame (the crop box) is drawn on the stage.
 * The person moves and zooms the picture underneath the frame. The saved photo is
 * whatever is inside the frame.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `scale` is stage pixels per picture pixel. `ox`/`oy` is where the picture's top-left corner sits on the stage. */
export interface View {
  scale: number;
  ox: number;
  oy: number;
}

export type CropShape = 'square' | 'wide' | 'tall' | 'whole';

export const SHAPES: { id: CropShape; label: string }[] = [
  { id: 'square', label: 'Square' },
  { id: 'wide', label: 'Wide' },
  { id: 'tall', label: 'Tall' },
  { id: 'whole', label: 'Whole' },
];

/** How far past "just fills the frame" the person may zoom in. */
export const MAX_ZOOM = 5;

export function aspectOf(shape: CropShape, imageW: number, imageH: number): number {
  switch (shape) {
    case 'square':
      return 1;
    case 'wide':
      return 4 / 3;
    case 'tall':
      return 3 / 4;
    case 'whole':
      return imageW > 0 && imageH > 0 ? imageW / imageH : 1;
  }
}

/** The biggest frame of the wanted shape that fits on the stage, centred, with some air around it. */
export function frameFor(stageW: number, stageH: number, aspect: number, pad = 18): Rect {
  const availW = Math.max(40, stageW - pad * 2);
  const availH = Math.max(40, stageH - pad * 2);
  let w = availW;
  let h = w / aspect;
  if (h > availH) {
    h = availH;
    w = h * aspect;
  }
  return { x: (stageW - w) / 2, y: (stageH - h) / 2, w, h };
}

/** The smallest zoom at which the picture still covers the whole frame. */
export function minScale(imageW: number, imageH: number, frame: Rect): number {
  return Math.max(frame.w / imageW, frame.h / imageH);
}

/** Keeps the picture covering the frame and the zoom inside its limits. */
export function clampView(v: View, imageW: number, imageH: number, frame: Rect, maxZoom = MAX_ZOOM): View {
  const lo = minScale(imageW, imageH, frame);
  const scale = Math.min(lo * maxZoom, Math.max(lo, v.scale));
  const minOx = frame.x + frame.w - imageW * scale;
  const minOy = frame.y + frame.h - imageH * scale;
  return {
    scale,
    ox: Math.min(frame.x, Math.max(minOx, v.ox)),
    oy: Math.min(frame.y, Math.max(minOy, v.oy)),
  };
}

/** Zoomed out as far as it goes, centred on the frame. */
export function initialView(imageW: number, imageH: number, frame: Rect): View {
  const scale = minScale(imageW, imageH, frame);
  return clampView(
    {
      scale,
      ox: frame.x + frame.w / 2 - (imageW * scale) / 2,
      oy: frame.y + frame.h / 2 - (imageH * scale) / 2,
    },
    imageW,
    imageH,
    frame,
  );
}

export function panBy(v: View, dx: number, dy: number, imageW: number, imageH: number, frame: Rect): View {
  return clampView({ ...v, ox: v.ox + dx, oy: v.oy + dy }, imageW, imageH, frame);
}

/** Changes the zoom but keeps the picture point under `anchor` where it is. */
export function zoomAt(v: View, newScale: number, anchor: { x: number; y: number }, imageW: number, imageH: number, frame: Rect): View {
  const lo = minScale(imageW, imageH, frame);
  const scale = Math.min(lo * MAX_ZOOM, Math.max(lo, newScale));
  const px = (anchor.x - v.ox) / v.scale;
  const py = (anchor.y - v.oy) / v.scale;
  return clampView({ scale, ox: anchor.x - px * scale, oy: anchor.y - py * scale }, imageW, imageH, frame);
}

/** 1 = fully zoomed out, MAX_ZOOM = fully zoomed in. Drives the slider. */
export function zoomLevel(v: View, imageW: number, imageH: number, frame: Rect): number {
  return v.scale / minScale(imageW, imageH, frame);
}

/** The part of the picture inside the frame, in picture pixels. */
export function cropRect(v: View, imageW: number, imageH: number, frame: Rect): Rect {
  const x = Math.max(0, (frame.x - v.ox) / v.scale);
  const y = Math.max(0, (frame.y - v.oy) / v.scale);
  const w = Math.min(imageW - x, frame.w / v.scale);
  const h = Math.min(imageH - y, frame.h / v.scale);
  return { x, y, w: Math.max(1, w), h: Math.max(1, h) };
}

/** Size of the saved photo: the cut-out, shrunk so its longest side is at most `maxSide`. Never enlarged. */
export function outputSize(rect: Rect, maxSide: number): { w: number; h: number } {
  const k = Math.min(1, maxSide / Math.max(rect.w, rect.h));
  return { w: Math.max(1, Math.round(rect.w * k)), h: Math.max(1, Math.round(rect.h * k)) };
}
