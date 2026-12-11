import { describe, expect, it } from 'vitest';
import { KB_GRID, KB_PAGES, SKIP_ID, firstPageFor, keysFor, nextPage, pressDelete, pressKey, pressSentence, pressSpace, pressWord, type KbState } from './keyboard';
import { paginate } from './paginate';

const key = (page: Parameters<typeof keysFor>[0], label: string) => {
  const k = keysFor(page).find((x) => x.label === label || x.insert === label);
  if (!k) throw new Error(`no key ${label} on ${page}`);
  return k;
};

describe('layouts', () => {
  it('every key id is unique inside a page', () => {
    for (const p of KB_PAGES) {
      const ids = keysFor(p).map((k) => k.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('English has all 26 letters in order, typed in lower case, plus an apostrophe', () => {
    const k = keysFor('abc');
    expect(k.slice(0, 26).map((x) => x.label).join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(k.slice(0, 26).map((x) => x.insert).join('')).toBe('abcdefghijklmnopqrstuvwxyz');
    expect(k[26].insert).toBe("'");
  });
  it('Hindi has all 33 consonants and the three joined letters', () => {
    const c = keysFor('cons').map((x) => x.insert);
    expect(c.length).toBe(36);
    for (const must of ['क', 'ह', 'ज्ञ', 'त्र', 'क्ष', 'ङ', 'ञ']) expect(c).toContain(must);
  });
  it('vowel signs are shown on the letter क but type only the sign', () => {
    const m = keysFor('matra').filter((x) => x.id !== SKIP_ID);
    expect(m.length).toBe(15);
    expect(m.every((x) => x.label === 'क' + x.insert && x.insert.length === 1)).toBe(true);
    expect(m.map((x) => x.insert)).toContain('्'); // halant
    expect(m.map((x) => x.insert)).toContain('़'); // nukta
  });
  it('one page of letters fits the medium and small grids; larger keys use more pages', () => {
    const count = (size: keyof typeof KB_GRID, n: number) => {
      const [c, r] = KB_GRID[size];
      return paginate(Array.from({ length: n }, (_, i) => i), c * r, 0).length;
    };
    expect(count('medium', keysFor('abc').length)).toBe(1);
    expect(count('small', keysFor('abc').length)).toBe(1);
    expect(count('small', keysFor('cons').length)).toBe(1);
    expect(count('large', keysFor('abc').length)).toBe(2);
    expect(count('medium', keysFor('num').length)).toBe(1);
  });
});

describe('typing', () => {
  const start = (text = '', page: KbState['page'] = 'abc'): KbState => ({ text, page });

  it('letters are appended', () => {
    let s = start();
    for (const ch of 'hi') s = pressKey(s, key('abc', ch));
    expect(s).toEqual({ text: 'hi', page: 'abc' });
  });

  it('types नमस्ते by hand with the keyboard moving between pages by itself', () => {
    let s = start('', 'cons');
    const steps: [KbState['page'], string][] = [
      ['cons', 'न'], ['matra', SKIP_ID], ['cons', 'म'], ['matra', SKIP_ID], ['cons', 'स'], ['matra', '्'], ['cons', 'त'], ['matra', 'े'],
    ];
    for (const [page, what] of steps) {
      expect(s.page).toBe(page);
      const k = keysFor(page).find((x) => x.id === what || x.insert === what)!;
      s = pressKey(s, k);
    }
    expect(s.text).toBe('नमस्ते');
    expect(s.page).toBe('cons'); // ready for the next consonant
  });

  it('types पानी: consonant, ा, consonant, ी', () => {
    let s = start('', 'cons');
    s = pressKey(s, key('cons', 'प'));
    s = pressKey(s, key('matra', 'ा'));
    s = pressKey(s, key('cons', 'न'));
    s = pressKey(s, key('matra', 'ी'));
    expect(s.text).toBe('पानी');
  });

  it('the nukta keeps the vowel-sign page open (फ़ोन)', () => {
    let s = start('', 'cons');
    s = pressKey(s, key('cons', 'फ'));
    s = pressKey(s, key('matra', '़'));
    expect(s.page).toBe('matra');
    s = pressKey(s, key('matra', 'ो'));
    s = pressKey(s, key('cons', 'न'));
    expect(s.text.normalize('NFC')).toBe('फ़ोन'.normalize('NFC'));
  });

  it('a standalone vowel returns to consonants', () => {
    const s = pressKey(start('', 'vowel'), key('vowel', 'आ'));
    expect(s).toEqual({ text: 'आ', page: 'cons' });
  });

  it('space, delete, word and sentence', () => {
    expect(pressSpace(start('hi'))).toEqual({ text: 'hi ', page: 'abc' });
    expect(pressSpace(start('hi ')).text).toBe('hi ');
    expect(pressSpace(start('प', 'matra'))).toEqual({ text: 'प ', page: 'cons' });
    expect(pressDelete(start('hi')).text).toBe('h');
    expect(pressDelete(start('')).text).toBe('');
    expect(pressWord(start('I want wa'), 'water').text).toBe('I want water ');
    expect(pressSentence(start('I wa'), 'I want water.').text).toBe('I want water.');
    expect(pressSentence(start('I wa'), 'I want water').text).toBe('I want water ');
  });

  it('the page key cycles through every page and comes back', () => {
    let p = KB_PAGES[0];
    const seen = [p];
    for (let i = 0; i < KB_PAGES.length; i++) {
      p = nextPage(p);
      seen.push(p);
    }
    expect(seen[seen.length - 1]).toBe(KB_PAGES[0]);
    expect(new Set(seen).size).toBe(KB_PAGES.length);
  });

  it('opens on the page for the language', () => {
    expect(firstPageFor('en')).toBe('abc');
    expect(firstPageFor('hi')).toBe('cons');
  });
});
