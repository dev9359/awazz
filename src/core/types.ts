export type Lang = 'en' | 'hi';
export const LANGS: Lang[] = ['en', 'hi'];
export type Localized = Record<Lang, string>;

export type SyncKind = 'category' | 'item' | 'option' | 'media';

export type ItemKind = 'word' | 'phrase' | 'choice' | 'person' | 'system';

export interface Category {
  id: string;
  names: Localized;
  color: string;
  emoji?: string;
  position: number;
  hidden: boolean;
  updatedAt: number;
}

export interface Item {
  id: string;
  categoryId: string;
  kind: ItemKind;
  labels: Localized;
  /** What is spoken, per language. */
  speak: Localized;
  /** Optional family recordings: media id per language. */
  audio: Partial<Record<Lang, string>>;
  mediaId?: string;
  /** Shown on the tile when there is no photo. */
  emoji?: string;
  pinned: boolean;
  position: number;
  hidden: boolean;
  updatedAt: number;
  meta?: Record<string, unknown>;
}

export interface ItemOption {
  id: string;
  itemId: string;
  labels: Localized;
  speak: Localized;
  audio: Partial<Record<Lang, string>>;
  mediaId?: string;
  /** CSS colour shown when the option has no photo yet. */
  swatch?: string;
  position: number;
  updatedAt: number;
}

export interface MediaRow {
  id: string;
  kind: 'image' | 'audio';
  mime: string;
  blob: Blob;
  updatedAt: number;
}

export interface UsageEvent {
  id?: number;
  itemId: string;
  optionId?: string;
  at: number;
}

export type ConfirmMode = 'double' | 'hold' | 'single';
export type Theme = 'dark' | 'light' | 'auto';
export type KeyboardSize = 'large' | 'medium' | 'small';
export type ScanMode = 'off' | 'auto';
export type BoostLevel = 'off' | 'louder' | 'loudest';

export interface Settings {
  /** Active language for labels and speech. */
  uiLang: Lang;
  showSecondLabel: boolean;
  confirmMode: ConfirmMode;
  /** Double-tap: time allowed between the two taps. */
  doubleWindowMs: number;
  /** Hold: time the tile must be held. */
  holdMs: number;
  /** After a tile speaks, all tiles ignore touches for this long. */
  lockoutMs: number;
  cols: number;
  rows: number;
  likelyCount: number;
  speechRate: number;
  /** 'same' uses the confirm mode above with a longer window; 'single' needs one tap. */
  helpConfirm: 'same' | 'single';
  /** Back and More tiles react to a single tap (they only change the page). */
  navSingleTap: boolean;
  /** Short soft beep when the first tap of a double-tap is registered. */
  armSound: boolean;
  theme: Theme;
  pinHash: string | null;
  setupDone: boolean;
  /** null until first run. 'family' phones show alerts and editing, not the big patient screen. */
  deviceMode: 'patient' | 'family' | null;
  /** Show the Type tile that opens the keyboard. */
  keyboardEnabled: boolean;
  keyboardSize: KeyboardSize;
  /** 'single': one tap types a key. 'same': keys follow the confirm mode above (slower, fewer accidents). */
  keyboardConfirm: 'single' | 'same';
  /** Word and sentence suggestions above the keys. */
  predictions: boolean;
  /** 'auto': a highlight moves over the tiles by itself and any tap picks the highlighted one. */
  scanMode: ScanMode;
  /** How long the scan highlight stays on each tile. */
  scanMs: number;
  /** Lifts quiet family recordings (see loudness.ts). The phone's own voice cannot be lifted. */
  recordingBoost: BoostLevel;
  /** A short chime before the voice speaks, so people nearby look up. */
  attentionChime: boolean;
}
