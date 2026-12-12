import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { MAX_MOVE_PX, isValidTap } from '../core/confirm';
import { buzz } from '../core/device';
import { tick } from '../core/alarm';
import { registerScanTarget } from '../core/scanRegistry';
import { t } from '../core/i18n';
import { toneVars } from '../core/palette';
import type { Lang } from '../core/types';
import { useConfirm, type HandleOptions } from './ConfirmContext';
import { Icon, type IconName } from './icons';

/** How a tile is painted: a calm tint of its colour, a quiet neutral, or one of the two solid colours. */
export type TileTone = 'tint' | 'neutral' | 'danger' | 'accent';

export interface TileSpec {
  id: string;
  label: string;
  /** Small second-language label. */
  alt?: string;
  emoji?: string;
  /** A line icon. Wins over the emoji. */
  icon?: IconName;
  swatch?: string;
  imageUrl?: string;
  /** Base colour. Tinted tiles are made from it. */
  color: string;
  tone?: TileTone;
  variant?: 'normal' | 'nav' | 'help' | 'action' | 'key';
  confirm?: HandleOptions;
  onActivate: () => void;
}

interface Props {
  spec: TileSpec;
  uiLang: Lang;
  armSound: boolean;
}

interface Down {
  x: number;
  y: number;
  t: number;
  epoch: number;
  multi: boolean;
  moved: number;
  pointerId: number;
}

export function Tile({ spec, uiLang, armSound }: Props) {
  const c = useConfirm();
  const down = useRef<Down | null>(null);
  const holdTimer = useRef<number | undefined>(undefined);
  const el = useRef<HTMLButtonElement>(null);
  const activateForScan = useRef<() => void>(() => undefined);
  const [pressed, setPressed] = useState(false);
  const [holding, setHolding] = useState(false);
  const [flash, setFlash] = useState(false);
  const armed = c.armedId === spec.id;
  const holdMode = c.mode === 'hold' && !spec.confirm?.single;

  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  // Scanning picks this tile straight away; the scan highlight is the confirmation.
  useEffect(() => (el.current ? registerScanTarget(spec.id, el.current, () => activateForScan.current()) : undefined), [spec.id]);

  const stopHold = () => {
    window.clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
    setHolding(false);
  };

  const run = (action: 'ignore' | 'arm' | 'activate') => {
    if (action === 'arm') {
      buzz(18);
      if (armSound) tick('arm');
    } else if (action === 'activate') {
      buzz([40]);
      setFlash(true);
      window.setTimeout(() => setFlash(false), 450);
      spec.onActivate();
    }
  };

  activateForScan.current = () => run('activate');

  const onDown = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* some browsers refuse; not needed for correctness */
    }
    down.current = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      epoch: c.epoch(),
      multi: c.activePointers() > 1,
      moved: 0,
      pointerId: e.pointerId,
    };
    setPressed(true);
    if (holdMode) {
      setHolding(true);
      holdTimer.current = window.setTimeout(() => {
        const d = down.current;
        holdTimer.current = undefined;
        if (!d || d.multi || d.epoch !== c.epoch() || d.moved > MAX_MOVE_PX) return;
        setHolding(false);
        down.current = null;
        setPressed(false);
        run(c.handle(spec.id, 'hold', spec.confirm));
      }, c.holdMs);
    }
  };

  const onMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = down.current;
    if (!d || d.pointerId !== e.pointerId) return;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
    if (d.moved > MAX_MOVE_PX && holdTimer.current !== undefined) stopHold();
  };

  const finish = (e: RPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const d = down.current;
    if (!d || d.pointerId !== e.pointerId) return;
    down.current = null;
    setPressed(false);
    stopHold();
    if (cancelled || holdMode) return;
    const g = {
      pointerCount: d.multi ? 2 : 1,
      movedPx: d.moved,
      durationMs: performance.now() - d.t,
      multiTouchSeen: d.multi || d.epoch !== c.epoch(),
    };
    if (!isValidTap(g)) return;
    run(c.handle(spec.id, 'tap', spec.confirm));
  };

  const variant = spec.variant ?? 'normal';
  const tone = spec.tone ?? 'tint';
  const style = {
    ...(tone === 'tint' ? toneVars(spec.color) : {}),
    '--hold-ms': `${c.holdMs}ms`,
    '--window-ms': `${c.windowMs}ms`,
  } as CSSProperties;
  const long = spec.label.length > 13;
  const otherLang: Lang = uiLang === 'hi' ? 'en' : 'hi';

  return (
    <button
      ref={el}
      type="button"
      className={`tile tile-${variant} tone-${tone}${spec.imageUrl ? ' has-img' : ''}${pressed ? ' pressed' : ''}${armed ? ' armed' : ''}${flash ? ' flash' : ''}${holding ? ' holding' : ''}`}
      style={style}
      data-tile={spec.id}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => e.preventDefault()}
      aria-label={spec.label}
    >
      {spec.imageUrl ? (
        <img className="tile-img" src={spec.imageUrl} alt="" draggable={false} />
      ) : spec.swatch ? (
        <span className="tile-swatch" style={{ background: spec.swatch }} />
      ) : spec.icon ? (
        <Icon name={spec.icon} size={44} className="tile-icon" />
      ) : spec.emoji ? (
        <span className="tile-emoji" aria-hidden="true">
          {spec.emoji}
        </span>
      ) : null}
      <span className={`tile-label${long ? ' long' : ''}`} lang={uiLang}>
        {spec.label}
      </span>
      {spec.alt ? (
        <span className="tile-alt" lang={otherLang}>
          {spec.alt}
        </span>
      ) : null}
      {armed && c.mode === 'double' ? (
        <>
          <span className="tile-hint">{t(uiLang, 'tile.tapAgain')}</span>
          <span className="tile-timer" />
        </>
      ) : null}
      {holding ? <span className="tile-ring" /> : null}
    </button>
  );
}
