/**
 * Validation and clean-up of rows that come from outside the app: backup files and
 * the sync server. Nothing from outside is trusted. Text is clipped, colours and
 * types are checked, unknown fields are dropped.
 */
import type { Category, Item, ItemOption, Lang } from './types';

export class DataError extends Error {}

export const IMAGE_MIME = /^image\/(jpeg|png|webp|gif)$/;
export const AUDIO_MIME = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-m4a|aac|x-wav)(;.*)?$/;
export const COLOR = /^#[0-9a-fA-F]{6}$/;

export const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isLoc = (v: unknown): v is { en: string; hi: string } =>
  !!v && typeof v === 'object' && typeof (v as { en?: unknown }).en === 'string' && typeof (v as { hi?: unknown }).hi === 'string';

export function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) : s;
}

export function cleanAudio(v: unknown): Partial<Record<Lang, string>> {
  const out: Partial<Record<Lang, string>> = {};
  if (v && typeof v === 'object') {
    for (const l of ['en', 'hi'] as Lang[]) {
      const id = (v as Record<string, unknown>)[l];
      if (isStr(id)) out[l] = id;
    }
  }
  return out;
}

export function cleanCategory(raw: unknown, index = 0, now = Date.now()): Category {
  const r = (raw ?? {}) as Partial<Category>;
  if (!isStr(r.id) || !isLoc(r.names)) throw new DataError('damaged');
  return {
    id: r.id,
    names: { en: clip(r.names.en, 80), hi: clip(r.names.hi, 80) },
    color: typeof r.color === 'string' && COLOR.test(r.color) ? r.color : '#455a64',
    emoji: typeof r.emoji === 'string' ? clip(r.emoji, 8) : undefined,
    position: isNum(r.position) ? r.position : index,
    hidden: r.hidden === true,
    updatedAt: isNum(r.updatedAt) ? r.updatedAt : now,
  };
}

const KINDS = ['word', 'phrase', 'choice', 'person', 'system'];

export function cleanItem(raw: unknown, index = 0, now = Date.now()): Item {
  const r = (raw ?? {}) as Partial<Item>;
  if (!isStr(r.id) || !isStr(r.categoryId) || !isLoc(r.labels) || !isLoc(r.speak)) throw new DataError('damaged');
  return {
    id: r.id,
    categoryId: r.categoryId,
    kind: KINDS.includes(r.kind as string) ? (r.kind as Item['kind']) : 'phrase',
    labels: { en: clip(r.labels.en, 120), hi: clip(r.labels.hi, 120) },
    speak: { en: clip(r.speak.en, 500), hi: clip(r.speak.hi, 500) },
    audio: cleanAudio(r.audio),
    mediaId: isStr(r.mediaId) ? r.mediaId : undefined,
    emoji: typeof r.emoji === 'string' ? clip(r.emoji, 8) : undefined,
    pinned: r.pinned === true,
    position: isNum(r.position) ? r.position : index,
    hidden: r.hidden === true,
    updatedAt: isNum(r.updatedAt) ? r.updatedAt : now,
    meta: r.meta && typeof r.meta === 'object' && !Array.isArray(r.meta) ? (r.meta as Record<string, unknown>) : undefined,
  };
}

export function cleanOption(raw: unknown, index = 0, now = Date.now()): ItemOption {
  const r = (raw ?? {}) as Partial<ItemOption>;
  if (!isStr(r.id) || !isStr(r.itemId) || !isLoc(r.labels) || !isLoc(r.speak)) throw new DataError('damaged');
  return {
    id: r.id,
    itemId: r.itemId,
    labels: { en: clip(r.labels.en, 120), hi: clip(r.labels.hi, 120) },
    speak: { en: clip(r.speak.en, 500), hi: clip(r.speak.hi, 500) },
    audio: cleanAudio(r.audio),
    mediaId: isStr(r.mediaId) ? r.mediaId : undefined,
    swatch: typeof r.swatch === 'string' && COLOR.test(r.swatch) ? r.swatch : undefined,
    position: isNum(r.position) ? r.position : index,
    updatedAt: isNum(r.updatedAt) ? r.updatedAt : now,
  };
}

export interface MediaMeta {
  kind: 'image' | 'audio';
  mime: string;
}

export function cleanMediaMeta(raw: unknown): MediaMeta {
  const r = (raw ?? {}) as Partial<MediaMeta>;
  const kind = r.kind === 'audio' ? 'audio' : 'image';
  if (typeof r.mime !== 'string') throw new DataError('damaged');
  if (kind === 'image' ? !IMAGE_MIME.test(r.mime) : !AUDIO_MIME.test(r.mime)) throw new DataError('unsupported');
  return { kind, mime: r.mime };
}
