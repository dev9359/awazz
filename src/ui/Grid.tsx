import { useEffect, useMemo, useState } from 'react';
import { paginate } from '../core/paginate';
import { t } from '../core/i18n';
import type { Lang } from '../core/types';
import { Tile, type TileSpec } from './Tile';

/** After a tile that only changes the screen, touches are ignored for just this long. */
export const NAV_LOCKOUT_MS = 400;

interface Props {
  tiles: TileSpec[];
  cols: number;
  rows: number;
  uiLang: Lang;
  armSound: boolean;
  navSingleTap: boolean;
  /** Present on every screen except Home: adds a Back tile in the first cell. */
  onBack?: () => void;
  /** Changing this resets to page 1. */
  resetKey: string;
  className?: string;
}

export function Grid({ tiles, cols, rows, uiLang, armSound, navSingleTap, onBack, resetKey, className }: Props) {
  const cells = cols * rows;
  const reserved = onBack ? 1 : 0;
  const pages = useMemo(() => paginate(tiles, cells, reserved), [tiles, cells, reserved]);
  const [page, setPage] = useState(0);

  useEffect(() => setPage(0), [resetKey]);
  const index = Math.min(page, pages.length - 1);
  const multi = pages.length > 1;
  const nav = navSingleTap ? { single: true, lockoutMs: NAV_LOCKOUT_MS } : { lockoutMs: NAV_LOCKOUT_MS };

  const list: TileSpec[] = [];
  if (onBack) {
    list.push({
      id: 'nav:back',
      label: t(uiLang, 'nav.back'),
      icon: 'back',
      color: '#37474f',
      tone: 'neutral',
      variant: 'nav',
      confirm: nav,
      onActivate: onBack,
    });
  }
  list.push(...(pages[index] ?? []));
  if (multi) {
    // Pad so More sits in the last cell.
    while (list.length < cells - 1) list.push({ id: `pad:${list.length}`, label: '', color: 'transparent', variant: 'normal', onActivate: () => {} });
    list.push({
      id: 'nav:more',
      label: `${t(uiLang, 'nav.more')} ${index + 1}/${pages.length}`,
      icon: 'more',
      color: '#37474f',
      tone: 'neutral',
      variant: 'nav',
      confirm: nav,
      onActivate: () => setPage((p) => (p + 1) % pages.length),
    });
  }

  return (
    <div
      className={`grid ${className ?? ''}`}
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
    >
      {list.map((spec) =>
        spec.id.startsWith('pad:') ? (
          <div key={spec.id} className="tile-pad" aria-hidden="true" />
        ) : (
          <Tile key={spec.id} spec={spec} uiLang={uiLang} armSound={armSound} />
        ),
      )}
    </div>
  );
}
