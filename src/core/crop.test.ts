import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, aspectOf, clampView, cropRect, frameFor, initialView, minScale, outputSize, panBy, zoomAt, zoomLevel } from './crop';

const IW = 4000;
const IH = 3000;

describe('frameFor', () => {
  it('fits a square frame inside a tall stage, centred', () => {
    const f = frameFor(400, 600, 1, 20);
    expect(f.w).toBeCloseTo(360);
    expect(f.h).toBeCloseTo(360);
    expect(f.x).toBeCloseTo(20);
    expect(f.y).toBeCloseTo(120);
  });
  it('fits a wide frame in a short stage by height', () => {
    const f = frameFor(800, 300, 4 / 3, 20);
    expect(f.h).toBeCloseTo(260);
    expect(f.w).toBeCloseTo((260 * 4) / 3);
    expect(f.x + f.w / 2).toBeCloseTo(400);
  });
  it('always keeps the requested shape', () => {
    for (const a of [1, 4 / 3, 3 / 4, 0.4, 2.5]) {
      const f = frameFor(390, 520, a);
      expect(f.w / f.h).toBeCloseTo(a, 5);
      expect(f.w).toBeLessThanOrEqual(390);
      expect(f.h).toBeLessThanOrEqual(520);
    }
  });
});

describe('aspectOf', () => {
  it('knows the four shapes', () => {
    expect(aspectOf('square', IW, IH)).toBe(1);
    expect(aspectOf('wide', IW, IH)).toBeCloseTo(4 / 3);
    expect(aspectOf('tall', IW, IH)).toBeCloseTo(3 / 4);
    expect(aspectOf('whole', IW, IH)).toBeCloseTo(4 / 3);
  });
});

describe('view', () => {
  const frame = frameFor(400, 500, 1, 20);

  it('starts zoomed out and centred, and the picture covers the frame', () => {
    const v = initialView(IW, IH, frame);
    expect(v.scale).toBeCloseTo(minScale(IW, IH, frame));
    expect(v.ox).toBeLessThanOrEqual(frame.x + 1e-6);
    expect(v.ox + IW * v.scale).toBeGreaterThanOrEqual(frame.x + frame.w - 1e-6);
    expect(v.oy).toBeCloseTo(frame.y);
  });

  it('cannot be dragged so far that the frame shows empty space', () => {
    const v0 = initialView(IW, IH, frame);
    const v = panBy(v0, 5000, 5000, IW, IH, frame);
    expect(v.ox).toBeLessThanOrEqual(frame.x);
    expect(v.oy).toBeLessThanOrEqual(frame.y);
    const w = panBy(v0, -5000, -5000, IW, IH, frame);
    expect(w.ox + IW * w.scale).toBeGreaterThanOrEqual(frame.x + frame.w - 1e-6);
    expect(w.oy + IH * w.scale).toBeGreaterThanOrEqual(frame.y + frame.h - 1e-6);
  });

  it('cannot zoom out past the frame or in past the limit', () => {
    const v0 = initialView(IW, IH, frame);
    const lo = minScale(IW, IH, frame);
    expect(clampView({ ...v0, scale: lo * 0.1 }, IW, IH, frame).scale).toBeCloseTo(lo);
    expect(clampView({ ...v0, scale: lo * 99 }, IW, IH, frame).scale).toBeCloseTo(lo * MAX_ZOOM);
  });

  it('keeps the point under the finger still while zooming', () => {
    const v0 = initialView(IW, IH, frame);
    const anchor = { x: frame.x + frame.w * 0.7, y: frame.y + frame.h * 0.4 };
    const before = { px: (anchor.x - v0.ox) / v0.scale, py: (anchor.y - v0.oy) / v0.scale };
    const v1 = zoomAt(v0, v0.scale * 2.5, anchor, IW, IH, frame);
    const after = { px: (anchor.x - v1.ox) / v1.scale, py: (anchor.y - v1.oy) / v1.scale };
    expect(after.px).toBeCloseTo(before.px, 3);
    expect(after.py).toBeCloseTo(before.py, 3);
    expect(zoomLevel(v1, IW, IH, frame)).toBeCloseTo(2.5);
  });
});

describe('cropRect', () => {
  const frame = frameFor(400, 500, 1, 20);

  it('zoomed out, a square frame takes the middle of a wide picture', () => {
    const r = cropRect(initialView(IW, IH, frame), IW, IH, frame);
    expect(r.h).toBeCloseTo(IH);
    expect(r.w).toBeCloseTo(IH); // square
    expect(r.x).toBeCloseTo((IW - IH) / 2);
    expect(r.y).toBeCloseTo(0);
  });

  it('zoomed in 2x, it takes half as much of the picture', () => {
    const v = zoomAt(initialView(IW, IH, frame), minScale(IW, IH, frame) * 2, { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 }, IW, IH, frame);
    const r = cropRect(v, IW, IH, frame);
    expect(r.w).toBeCloseTo(IH / 2);
    expect(r.h).toBeCloseTo(IH / 2);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(IW + 1e-6);
  });

  it('"Whole" keeps the entire picture', () => {
    const whole = frameFor(400, 500, aspectOf('whole', IW, IH), 20);
    const r = cropRect(initialView(IW, IH, whole), IW, IH, whole);
    expect(r.x).toBeCloseTo(0);
    expect(r.y).toBeCloseTo(0);
    expect(r.w).toBeCloseTo(IW);
    expect(r.h).toBeCloseTo(IH);
  });

  it('never reaches outside the picture, wherever it is dragged', () => {
    let v = initialView(IW, IH, frame);
    v = zoomAt(v, v.scale * 3, { x: 200, y: 250 }, IW, IH, frame);
    for (const [dx, dy] of [[900, 0], [0, 900], [-900, -900], [300, -200]] as const) {
      v = panBy(v, dx, dy, IW, IH, frame);
      const r = cropRect(v, IW, IH, frame);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(IW + 1e-6);
      expect(r.y + r.h).toBeLessThanOrEqual(IH + 1e-6);
    }
  });
});

describe('outputSize', () => {
  it('shrinks to the longest-side limit and keeps the shape', () => {
    expect(outputSize({ x: 0, y: 0, w: 3000, h: 3000 }, 720)).toEqual({ w: 720, h: 720 });
    expect(outputSize({ x: 0, y: 0, w: 4000, h: 3000 }, 720)).toEqual({ w: 720, h: 540 });
  });
  it('never makes a small cut-out bigger', () => {
    expect(outputSize({ x: 0, y: 0, w: 300, h: 200 }, 720)).toEqual({ w: 300, h: 200 });
  });
});
