import { describe, expect, it } from 'vitest';
import en from '../locales/en.json';
import hi from '../locales/hi.json';
import { t } from './i18n';

describe('locales', () => {
  it('Hindi has every English key and vice versa', () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
  });
  it('no empty strings', () => {
    for (const [k, v] of [...Object.entries(en), ...Object.entries(hi)]) expect(v.trim().length, k).toBeGreaterThan(0);
  });
  it('t() returns the right language', () => {
    expect(t('en', 'nav.back')).toBe('Back');
    expect(t('hi', 'nav.back')).toBe('वापस');
  });
});
