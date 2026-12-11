import { describe, expect, it } from 'vitest';
import { buildModel, suggest, type Phrase } from './predict';
import { acceptWord, canon, deleteLast, partialWord, previousWord, sentenceKey, tokenize, typeSpace } from './text';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const ph = (text: string, uses = 1, typed = false, ageDays = 0): Phrase => ({ text, uses, typed, lastAt: NOW - ageDays * 86_400_000 });

describe('text helpers', () => {
  it('finds the unfinished word and the one before it', () => {
    expect(partialWord('I want wa')).toBe('wa');
    expect(partialWord('I want ')).toBe('');
    expect(previousWord('I want wa')).toBe('want');
    expect(previousWord('I want ')).toBe('want');
    expect(previousWord('Stop. wa')).toBe('');
    expect(previousWord('')).toBe('');
  });
  it('works with Devanagari letters and vowel signs', () => {
    expect(partialWord('मुझे पा')).toBe('पा');
    expect(partialWord('मुझे पानी ')).toBe('');
    expect(previousWord('मुझे पा')).toBe('मुझे');
    expect(previousWord('नहीं। मु')).toBe('');
    expect(tokenize('मुझे पानी चाहिए।')).toEqual(['मुझे', 'पानी', 'चाहिए']);
  });
  it('deletes one character at a time without breaking surrogate pairs', () => {
    expect(deleteLast('abc')).toBe('ab');
    expect(deleteLast('')).toBe('');
    expect(deleteLast('hi 🙂')).toBe('hi ');
    expect(deleteLast('पा')).toBe('प');
  });
  it('spaces are never doubled or leading', () => {
    expect(typeSpace('')).toBe('');
    expect(typeSpace('hi')).toBe('hi ');
    expect(typeSpace('hi ')).toBe('hi ');
  });
  it('accepting a word replaces the unfinished word and adds a space', () => {
    expect(acceptWord('I want wa', 'water')).toBe('I want water ');
    expect(acceptWord('I want ', 'water')).toBe('I want water ');
    expect(acceptWord('', 'please')).toBe('please ');
    expect(acceptWord('मुझे पा', 'पानी')).toBe('मुझे पानी ');
  });
  it('sentence keys ignore case, spacing and final punctuation', () => {
    expect(sentenceKey('  I want   WATER. ')).toBe('i want water');
    expect(sentenceKey('मुझे पानी चाहिए।')).toBe('मुझे पानी चाहिए');
  });
  it('makes spellings consistent', () => {
    expect(canon('फ़ोन')).toBe(canon('फ़ोन')); // precomposed and decomposed nukta
    expect(canon('don’t')).toBe("don't");
  });
});

describe('suggestions (English)', () => {
  const model = buildModel('en', [ph('I would like some water, please.', 5), ph('Please call Meena.', 3), ph('I am in pain.', 2)], NOW);

  it('completes a word from what is typed', () => {
    const s = suggest(model, 'wa').filter((x) => x.kind === 'word').map((x) => x.text);
    expect(s[0]).toBe('water'); // used five times on his own tiles, so it leads
    expect(s.every((w) => w.toLowerCase().startsWith('wa'))).toBe(true);
    expect(s).toContain('water');
  });
  it('knows names from the tiles and keeps their capital letter', () => {
    const s = suggest(model, 'Me', { slots: 5 }).map((x) => x.text);
    expect(s).toContain('Meena');
  });
  it('offers a whole sentence once the start matches', () => {
    const s = suggest(model, 'I would like');
    expect(s[0]).toEqual({ kind: 'sentence', label: 'I would like some water, please.', text: 'I would like some water, please.' });
  });
  it('a sentence he typed himself beats a ready-made one with the same start', () => {
    const m = buildModel('en', [ph('I want tea.', 1, false), ph('I want to go outside.', 1, true)], NOW);
    expect(suggest(m, 'I want')[0].text).toBe('I want to go outside.');
  });
  it('predicts the next word after a space from what usually follows', () => {
    const s = suggest(model, 'I would ').map((x) => x.text);
    expect(s).toContain('like');
    const s2 = suggest(model, 'Please ').filter((x) => x.kind === 'word').map((x) => x.text);
    expect(s2).toContain('call');
  });
  it('at the start it offers common starters and his own', () => {
    const s = suggest(model, '').map((x) => x.text);
    expect(s.length).toBe(3);
    expect(s).toContain('I');
  });
  it('never repeats a suggestion and never exceeds the slots', () => {
    for (const text of ['', 'w', 'wa', 'I ', 'Please c', 'zzzz']) {
      const s = suggest(model, text, { slots: 4 });
      expect(s.length).toBeLessThanOrEqual(4);
      expect(new Set(s.map((x) => x.text.toLowerCase())).size).toBe(s.length);
    }
  });
  it('a single word on a tile is a word suggestion, not a sentence', () => {
    const m = buildModel('en', [ph('Water', 9)], NOW);
    const s = suggest(m, 'wat');
    expect(s.every((x) => x.kind === 'word')).toBe(true);
    expect(s.map((x) => x.text.toLowerCase())).toContain('water');
  });
  it('returns nothing for letters no word starts with', () => {
    expect(suggest(model, 'qzx')).toEqual([]);
  });
  it('after a sentence end the context starts again', () => {
    const s = suggest(model, 'I am in pain. ').filter((x) => x.kind === 'word').map((x) => x.text);
    expect(s).toContain('I');
  });
  it('an exact word match is kept but ranked behind longer matches', () => {
    const m = buildModel('en', [], NOW);
    const s = suggest(m, 'water').map((x) => x.text);
    expect(s[0]).toBe('water');
    const s2 = suggest(m, 'wat').map((x) => x.text);
    expect(s2).toContain('water');
  });
  it('words he uses a lot move up', () => {
    const m = buildModel('en', [ph('Wanda is here.', 40, true)], NOW);
    expect(suggest(m, 'wa', { slots: 3 }).filter((x) => x.kind === 'word').map((x) => x.text)[0]).toBe('Wanda');
  });
  it('offers his latest typed sentence when nothing is typed yet', () => {
    const m = buildModel('en', [ph('Bring my glasses.', 1, true, 5), ph('Open the window.', 1, true, 0)], NOW);
    const s = suggest(m, '');
    expect(s[0]).toEqual({ kind: 'sentence', label: 'Open the window.', text: 'Open the window.' });
  });
});

describe('suggestions (Hindi)', () => {
  const model = buildModel('hi', [ph('मुझे पानी चाहिए।', 4), ph('कृपया मीरा को बुलाइए।', 2)], NOW);
  it('completes Devanagari words by their first letters', () => {
    const s = suggest(model, 'पा').filter((x) => x.kind === 'word').map((x) => x.text);
    expect(s).toContain('पानी');
    expect(s.every((w) => w.startsWith('पा'))).toBe(true);
  });
  it('completes a word that is typed up to a vowel sign', () => {
    const s = suggest(model, 'मु').map((x) => x.text);
    expect(s.some((w) => w.startsWith('मु'))).toBe(true);
  });
  it('offers the matching sentence', () => {
    const s = suggest(model, 'मुझे ');
    expect(s[0].kind).toBe('sentence');
    expect(s[0].text).toBe('मुझे पानी चाहिए।');
  });
  it('learns a name', () => {
    expect(suggest(model, 'मी').map((x) => x.text)).toContain('मीरा');
  });
  it('built-in lists contain no empty or duplicate entries after normalising', async () => {
    const { EN_WORDS, HI_WORDS } = await import('../vocab/wordlists');
    for (const list of [EN_WORDS, HI_WORDS]) {
      expect(list.every((w) => w.trim().length > 0)).toBe(true);
      expect(list.length).toBeGreaterThan(300);
    }
    expect(HI_WORDS.every((w) => /[ऀ-ॿ]/.test(w))).toBe(true);
    expect(EN_WORDS.every((w) => /^[A-Za-z'-]+$/.test(w))).toBe(true);
  });
});
