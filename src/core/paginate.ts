/**
 * Splits items into pages for a fixed grid. Nothing scrolls: when there is more
 * than one page, the last cell of every page is a 'More' tile that cycles.
 *
 * `cells`    total cells in the grid
 * `reserved` cells always used by fixed tiles (for example a Back tile)
 */
export function paginate<T>(items: T[], cells: number, reserved = 0): T[][] {
  const single = Math.max(1, cells - reserved);
  if (items.length <= single) return [items];
  const perPage = Math.max(1, single - 1);
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}
