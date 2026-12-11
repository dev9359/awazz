/**
 * Small text helpers for the keyboard. Everything works on code points (not UTF-16 units) so
 * Devanagari letters, vowel signs and the nukta are never cut in half.
 */

/** Letters, combining marks (Devanagari vowel signs, virama, nukta) and the apostrophe make a word. */
const TAIL_WORD = /[\p{L}\p{M}']+$/u;
const WORD = /[\p{L}\p{M}']+/gu;

/** One consistent spelling for comparisons: composed form, straight apostrophes. */
export function canon(text: string): string {
  return text.normalize('NFC').replace(/[‘’ʼ]/g, "'");
}

/** Lower-cases only for scripts that have case. */
export function lower(text: string): string {
  return canon(text).toLocaleLowerCase('en');
}

export function tokenize(text: string): string[] {
  return canon(text).match(WORD) ?? [];
}

/** The unfinished word at the end of the text ('' when the text ends with a space or is empty). */
export function partialWord(text: string): string {
  return canon(text).match(TAIL_WORD)?.[0] ?? '';
}

/** The last finished word before the unfinished one, or '' at the start of a sentence. */
export function previousWord(text: string): string {
  const t = canon(text);
  const partial = partialWord(t);
  const head = partial ? t.slice(0, t.length - partial.length) : t;
  // A sentence end clears the context.
  if (/[.?!।]\s*$/.test(head)) return '';
  const words = head.match(WORD);
  return words ? words[words.length - 1] : '';
}

/** Removes the last character (code point). */
export function deleteLast(text: string): string {
  const chars = Array.from(text);
  chars.pop();
  return chars.join('');
}

/** Types one character. */
export function typeChar(text: string, ch: string): string {
  return text + ch;
}

/** Adds one space, never two in a row and never at the very start. */
export function typeSpace(text: string): string {
  if (text === '' || /\s$/.test(text)) return text;
  return text + ' ';
}

/** Puts a suggested word in place of the unfinished word and adds a space after it. */
export function acceptWord(text: string, word: string): string {
  const partial = partialWord(text);
  const head = partial ? text.slice(0, text.length - partial.length) : text;
  return `${head}${word} `;
}

/** A key for comparing sentences: no case, no extra spaces, no final punctuation. */
export function sentenceKey(text: string): string {
  return lower(text)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.?!।\s]+$/u, '');
}

/** What to say: trimmed, single-spaced. */
export function cleanSpoken(text: string): string {
  return canon(text).replace(/\s+/g, ' ').trim();
}
