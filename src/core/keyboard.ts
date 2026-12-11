/**
 * Keyboard layouts and what each key does. No browser needed, so it can be unit tested.
 *
 * Pages: 'abc' (English letters), 'cons' / 'vowel' / 'matra' (Devanagari) and 'num'.
 * Devanagari is written consonant first, then its vowel sign, so after a consonant the keyboard
 * moves by itself to the vowel-sign page, and back to consonants after the sign. That way he
 * never has to hunt for the right page.
 */
import { acceptWord, deleteLast, typeSpace } from './text';

export type KbPage = 'abc' | 'cons' | 'vowel' | 'matra' | 'num';

export interface Key {
  id: string;
  /** Written on the key. */
  label: string;
  /** What is typed ('' for a key that only changes the page). */
  insert: string;
  /** The page to show afterwards (omit to stay). */
  then?: KbPage;
}

export const KB_PAGES: KbPage[] = ['abc', 'cons', 'vowel', 'matra', 'num'];

export const PAGE_LABEL: Record<KbPage, string> = {
  abc: 'ABC',
  cons: 'क ख ग',
  vowel: 'अ आ',
  matra: 'का कि',
  num: '123',
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

// Consonants in varnamala order. The rarest ones (and the joined letters) come last, so the
// first page holds the letters needed most.
const CONSONANTS = [
  'क', 'ख', 'ग', 'घ',
  'च', 'छ', 'ज', 'झ',
  'ट', 'ठ', 'ड', 'ढ',
  'त', 'थ', 'द', 'ध', 'न',
  'प', 'फ', 'ब', 'भ', 'म',
  'य', 'र', 'ल', 'व',
  'श', 'स', 'ह',
  'ङ', 'ञ', 'ण', 'ष', 'क्ष', 'त्र', 'ज्ञ',
];
const VOWELS = ['अ', 'आ', 'इ', 'ई', 'उ', 'ऊ', 'ऋ', 'ए', 'ऐ', 'ओ', 'औ', 'अं', 'अः'];
// Vowel signs. Each key shows the sign on the letter क, the way Hindi readers learn them.
const SIGNS: [sign: string, then: KbPage][] = [
  ['ा', 'cons'], ['ि', 'cons'], ['ी', 'cons'], ['ु', 'cons'], ['ू', 'cons'], ['ृ', 'cons'],
  ['े', 'cons'], ['ै', 'cons'], ['ो', 'cons'], ['ौ', 'cons'],
  ['ं', 'cons'], ['ँ', 'cons'], ['ः', 'cons'],
  ['्', 'cons'], // halant: joins the next consonant
  ['़', 'matra'], // nukta: a sign may still follow
];
const NUM = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.', ',', '?', '!', "'", '-', ':', ';', '।'];

const BASE = 'क';

export const SKIP_ID = 'k:matra:skip';

export function keysFor(page: KbPage): Key[] {
  switch (page) {
    case 'abc':
      return [...LETTERS.map((l) => ({ id: `k:abc:${l}`, label: l, insert: l.toLowerCase() })), { id: "k:abc:'", label: "'", insert: "'" }];
    case 'cons':
      return CONSONANTS.map((c) => ({ id: `k:cons:${c}`, label: c, insert: c, then: 'matra' as const }));
    case 'vowel':
      return VOWELS.map((v) => ({ id: `k:vowel:${v}`, label: v, insert: v, then: 'cons' as const }));
    case 'matra':
      return [
        { id: SKIP_ID, label: '—', insert: '', then: 'cons' as const },
        ...SIGNS.map(([s, then]) => ({ id: `k:matra:${s.codePointAt(0)!.toString(16)}`, label: BASE + s, insert: s, then })),
      ];
    case 'num':
      return NUM.map((n) => ({ id: `k:num:${n}`, label: n, insert: n }));
  }
}

export interface KbState {
  text: string;
  page: KbPage;
}

export function pressKey(state: KbState, key: Key): KbState {
  return { text: state.text + key.insert, page: key.then ?? state.page };
}

export function pressSpace(state: KbState): KbState {
  // After a word the next thing is a new consonant.
  return { text: typeSpace(state.text), page: state.page === 'matra' ? 'cons' : state.page };
}

export function pressDelete(state: KbState): KbState {
  return { text: deleteLast(state.text), page: state.page };
}

export function pressWord(state: KbState, word: string): KbState {
  return { text: acceptWord(state.text, word), page: state.page === 'matra' ? 'cons' : state.page };
}

export function pressSentence(state: KbState, sentence: string): KbState {
  return { text: /[.?!।]$/.test(sentence) ? sentence : `${sentence} `, page: state.page === 'matra' ? 'cons' : state.page };
}

/** Pages he can reach with the page key, in order. */
export function nextPage(page: KbPage): KbPage {
  return KB_PAGES[(KB_PAGES.indexOf(page) + 1) % KB_PAGES.length];
}

export function firstPageFor(lang: 'en' | 'hi'): KbPage {
  return lang === 'hi' ? 'cons' : 'abc';
}

/** Cells for the key grid at each size: [columns, rows]. */
export const KB_GRID: Record<'large' | 'medium' | 'small', [number, number]> = {
  large: [4, 5],
  medium: [5, 6],
  small: [6, 6],
};
