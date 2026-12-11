import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AwaazDB } from './db';
import { clearTyped, loadTyped, recordTyped, scriptLang } from './typed';

let database: AwaazDB;
beforeEach(() => {
  database = new AwaazDB(`typed-${Math.random()}`);
});

describe('typed history', () => {
  it('detects the language from the letters', () => {
    expect(scriptLang('hello', 'hi')).toBe('en');
    expect(scriptLang('नमस्ते', 'en')).toBe('hi');
    expect(scriptLang('Meena को पानी', 'en')).toBe('hi');
    expect(scriptLang('123', 'hi')).toBe('hi');
  });

  it('remembers a sentence and counts repeats, ignoring case and final punctuation', async () => {
    await recordTyped('Bring my glasses.', 'en', database, 1000);
    await recordTyped('  bring my  glasses ', 'en', database, 2000);
    const rows = await loadTyped('en', database);
    expect(rows).toEqual([{ text: 'bring my glasses', uses: 2, lastAt: 2000, typed: true }]);
  });

  it('keeps English and Hindi apart', async () => {
    await recordTyped('Hello', 'en', database, 1000);
    await recordTyped('नमस्ते', 'hi', database, 1000);
    expect((await loadTyped('en', database)).map((r) => r.text)).toEqual(['Hello']);
    expect((await loadTyped('hi', database)).map((r) => r.text)).toEqual(['नमस्ते']);
  });

  it('ignores nothing-sentences and very long ones', async () => {
    await recordTyped(' ', 'en', database);
    await recordTyped('a', 'en', database);
    await recordTyped('x'.repeat(400), 'en', database);
    expect(await database.typed.count()).toBe(0);
  });

  it('keeps only the most recent 300', async () => {
    for (let i = 0; i < 305; i++) await recordTyped(`sentence number ${i}`, 'en', database, 1000 + i);
    expect(await database.typed.count()).toBe(300);
    const texts = (await loadTyped('en', database)).map((r) => r.text);
    expect(texts).not.toContain('sentence number 0');
    expect(texts).toContain('sentence number 304');
  });

  it('can be cleared', async () => {
    await recordTyped('Hello there', 'en', database);
    await clearTyped(database);
    expect(await database.typed.count()).toBe(0);
  });
});
