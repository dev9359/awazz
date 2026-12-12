import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MAX_ZOOM, SHAPES, aspectOf, cropRect, frameFor, initialView, minScale, panBy, zoomAt, zoomLevel, type CropShape, type View } from '../../core/crop';
import { cutAndSqueeze, loadWorking, rotateRight, type Squeezed } from '../../core/image';
import { Icon } from '../icons';

interface Props {
  file: Blob;
  onCancel: () => void;
  onDone: (result: Squeezed) => void;
}

/**
 * Full-screen cropper. The picture moves under a fixed box; what is inside the box is saved.
 * Drag to move, pinch or use the slider to zoom, "Turn" for a quarter turn.
 */
export function CropDialog({ file, onCancel, onDone }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLCanvasElement>(null);
  const [work, setWork] = useState<HTMLCanvasElement | null>(null);
  const [shape, setShape] = useState<CropShape>('square');
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ scale: 1, ox: 0, oy: 0 });
  const viewRef = useRef(view);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Open the picture.
  useEffect(() => {
    let cancelled = false;
    setWork(null);
    loadWorking(file)
      .then((c) => !cancelled && setWork(c))
      .catch((e) => !cancelled && setErr(e instanceof Error ? e.message : 'This picture could not be opened.'));
    return () => {
      cancelled = true;
    };
  }, [file]);

  // Measure the stage.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Show the picture.
  useEffect(() => {
    const c = shown.current;
    if (!c || !work) return;
    c.width = work.width;
    c.height = work.height;
    c.getContext('2d')?.drawImage(work, 0, 0);
  }, [work]);

  const iw = work?.width ?? 1;
  const ih = work?.height ?? 1;
  const aspect = aspectOf(shape, iw, ih);
  const frame = useMemo(() => frameFor(stage.w, stage.h, aspect), [stage.w, stage.h, aspect]);

  const put = useCallback((next: View) => {
    viewRef.current = next;
    setView(next);
  }, []);

  // New picture, new shape or new size: start zoomed out and centred.
  useEffect(() => {
    if (work && stage.w > 0) put(initialView(iw, ih, frame));
  }, [work, iw, ih, frame, stage.w, put]);

  // ----- Touch and mouse -----
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinchDist = useRef(0);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stageRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  const pair = () => {
    const [a, b] = [...pts.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, local(e));
    if (pts.current.size === 2) pinchDist.current = pair().dist;
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev || !work) return;
    const cur = local(e);
    pts.current.set(e.pointerId, cur);
    if (pts.current.size === 1) {
      put(panBy(viewRef.current, cur.x - prev.x, cur.y - prev.y, iw, ih, frame));
    } else if (pts.current.size === 2) {
      const { dist, mid } = pair();
      const k = pinchDist.current > 0 ? dist / pinchDist.current : 1;
      pinchDist.current = dist;
      const panned = panBy(viewRef.current, (cur.x - prev.x) / 2, (cur.y - prev.y) / 2, iw, ih, frame);
      put(zoomAt(panned, panned.scale * k, mid, iw, ih, frame));
    }
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    pts.current.delete(e.pointerId);
    pinchDist.current = 0;
  };
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!work) return;
    put(zoomAt(viewRef.current, viewRef.current.scale * Math.exp(-e.deltaY * 0.0015), local(e), iw, ih, frame));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 24;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const m = moves[e.key];
    const centre = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
    if (m) put(panBy(viewRef.current, m[0], m[1], iw, ih, frame));
    else if (e.key === '+' || e.key === '=') put(zoomAt(viewRef.current, viewRef.current.scale * 1.15, centre, iw, ih, frame));
    else if (e.key === '-') put(zoomAt(viewRef.current, viewRef.current.scale / 1.15, centre, iw, ih, frame));
    else if (e.key === 'Escape') onCancel();
    else return;
    e.preventDefault();
  };

  const level = work ? zoomLevel(view, iw, ih, frame) : 1;
  const setLevel = (l: number) => {
    if (!work) return;
    put(zoomAt(viewRef.current, minScale(iw, ih, frame) * l, { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 }, iw, ih, frame));
  };

  const save = async () => {
    if (!work || busy) return;
    setBusy(true);
    setErr('');
    try {
      onDone(await cutAndSqueeze(work, cropRect(viewRef.current, iw, ih, frame)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save the photo.');
      setBusy(false);
    }
  };

  return (
    <div className="crop" role="dialog" aria-modal="true" aria-label="Crop the photo">
      <div className="crop-head">
        <h2>Crop the photo</h2>
        <p>Drag to move it. Pinch or use the slider to zoom. The bright box is what gets saved.</p>
      </div>

      <div
        ref={stageRef}
        className="crop-stage"
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        onKeyDown={onKey}
        data-testid="crop-stage"
      >
        {work ? <canvas ref={shown} className="crop-img" style={{ transform: `translate(${view.ox}px, ${view.oy}px) scale(${view.scale})` }} /> : null}
        {work && stage.w > 0 ? <div className="crop-frame" data-testid="crop-frame" style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }} /> : null}
      </div>

      <div className="crop-controls">
        <div className="seg" role="group" aria-label="Shape of the photo">
          {SHAPES.map((s) => (
            <button key={s.id} type="button" className={`segbtn${s.id === shape ? ' on' : ''}`} aria-pressed={s.id === shape} onClick={() => setShape(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="slider">
          <Icon name="crop" size={20} />
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={level} onChange={(e) => setLevel(Number(e.target.value))} aria-label="Zoom" />
        </div>
        {err ? <span className="warn">{err}</span> : null}
        <div className="row between">
          <button type="button" className="btn" onClick={() => work && setWork(rotateRight(work))} disabled={!work || busy}>
            <Icon name="rotate" size={20} />
            Turn
          </button>
          <div className="row">
            <button type="button" className="btn" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn primary" onClick={() => void save()} disabled={!work || busy}>
              {busy ? 'Saving…' : 'Use photo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
