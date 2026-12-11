import { describe, expect, it } from 'vitest';
import { paginate } from './paginate';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('paginate', () => {
  it('keeps everything on one page when it fits', () => {
    expect(paginate(range(6), 6, 0)).toEqual([range(6)]);
    expect(paginate(range(5), 6, 1)).toEqual([range(5)]);
  });

  it('reserves one cell for More when there are several pages', () => {
    const pages = paginate(range(9), 6, 0);
    expect(pages.map((p) => p.length)).toEqual([5, 4]);
    expect(pages.flat()).toEqual(range(9));
  });

  it('accounts for a reserved Back tile', () => {
    const pages = paginate(range(10), 6, 1);
    expect(pages.map((p) => p.length)).toEqual([4, 4, 2]);
    expect(pages.flat()).toEqual(range(10));
  });

  it('never makes a page with no room for items', () => {
    const pages = paginate(range(5), 2, 1);
    expect(pages.length).toBe(5);
    expect(pages.flat()).toEqual(range(5));
  });

  it('handles an empty list', () => {
    expect(paginate([], 6, 1)).toEqual([[]]);
  });
});
