import { describe, expect, it } from 'vitest';
import { buildStarter, DEFAULT_PINNED, STARTER_ORDER } from './starter';

const DEVANAGARI = /[ऀ-ॿ]/;
const LATIN = /[A-Za-z]/;

describe('starter vocabulary', () => {
  const { categories, items, options } = buildStarter(0);

  it('has unique ids', () => {
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    const catIds = categories.map((c) => c.id);
    expect(new Set(catIds).size).toBe(catIds.length);
    const optIds = options.map((o) => o.id);
    expect(new Set(optIds).size).toBe(optIds.length);
  });

  it('every item belongs to a category and has text in both languages', () => {
    const catIds = new Set(categories.map((c) => c.id));
    for (const i of items) {
      expect(catIds.has(i.categoryId), i.id).toBe(true);
      expect(i.labels.en.trim().length, `${i.id} en label`).toBeGreaterThan(0);
      expect(i.labels.hi.trim().length, `${i.id} hi label`).toBeGreaterThan(0);
      expect(i.speak.en.trim().length, `${i.id} en speak`).toBeGreaterThan(0);
      expect(i.speak.hi.trim().length, `${i.id} hi speak`).toBeGreaterThan(0);
    }
  });

  it('Hindi text is Devanagari and English text is Latin', () => {
    for (const i of items) {
      expect(DEVANAGARI.test(i.labels.hi), `${i.id} hi label`).toBe(true);
      expect(DEVANAGARI.test(i.speak.hi), `${i.id} hi speak`).toBe(true);
      expect(LATIN.test(i.labels.en), `${i.id} en label`).toBe(true);
      expect(LATIN.test(i.speak.en), `${i.id} en speak`).toBe(true);
      // Spoken Hindi must not be Latin-only, or the Hindi voice would read it badly.
      expect(/^[\x00-\x7F\s.,!?'-]+$/.test(i.speak.hi), `${i.id} hi speak`).toBe(false);
    }
  });

  it('options belong to choice items and have both languages', () => {
    const choiceIds = new Set(items.filter((i) => i.kind === 'choice').map((i) => i.id));
    expect(choiceIds.size).toBeGreaterThanOrEqual(4);
    for (const o of options) {
      expect(choiceIds.has(o.itemId), o.id).toBe(true);
      expect(DEVANAGARI.test(o.speak.hi), o.id).toBe(true);
      expect(LATIN.test(o.speak.en), o.id).toBe(true);
    }
    for (const id of choiceIds) {
      expect(options.filter((o) => o.itemId === id).length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it('starter order and pinned ids exist', () => {
    const ids = new Set(items.map((i) => i.id));
    for (const id of [...STARTER_ORDER, ...DEFAULT_PINNED]) expect(ids.has(id), id).toBe(true);
    expect(STARTER_ORDER.length).toBe(20);
  });

  it('has at least 70 phrases and the urgent category', () => {
    expect(items.filter((i) => i.kind !== 'choice').length).toBeGreaterThanOrEqual(70);
    expect(categories.some((c) => c.id === 'urgent')).toBe(true);
  });
});
