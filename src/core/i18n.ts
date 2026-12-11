import en from '../locales/en.json';
import hi from '../locales/hi.json';
import type { Lang } from './types';

export type StringKey = keyof typeof en;

const tables: Record<Lang, Record<string, string>> = { en, hi };

/** Looks up an interface string. Falls back to English, then to the key. */
export function t(lang: Lang, key: StringKey): string {
  return tables[lang][key] ?? tables.en[key] ?? key;
}

export const LANGUAGE_NAMES: Record<Lang, { native: string; english: string }> = {
  en: { native: 'English', english: 'English' },
  hi: { native: 'हिन्दी', english: 'Hindi' },
};

/** Like t(), with {name}-style placeholders filled in. */
export function tf(lang: Lang, key: StringKey, vars: Record<string, string>): string {
  return t(lang, key).replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}
