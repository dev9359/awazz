/**
 * Speech. Order of preference:
 *   1. a family recording attached to the item (not yet, added in Milestone B)
 *   2. the phone's own text-to-speech voice for the language
 *
 * Android Chrome can quietly speak Hindi text with an English voice when Hindi
 * voice data is not installed, so the app checks for a Hindi voice on first run.
 */
import type { Lang } from './types';

const LOCALES: Record<Lang, string[]> = {
  en: ['en-IN', 'en-GB', 'en-US', 'en'],
  hi: ['hi-IN', 'hi'],
};

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function listVoices(): SpeechSynthesisVoice[] {
  return speechSupported() ? window.speechSynthesis.getVoices() : [];
}

/** Voices load asynchronously on Chrome. Resolves when the list is non-empty or after a timeout. */
export function waitForVoices(timeoutMs = 2500): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (!speechSupported()) return resolve([]);
    const now = listVoices();
    if (now.length > 0) return resolve(now);
    const synth = window.speechSynthesis;
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      clearTimeout(timer);
      resolve(listVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener('voiceschanged', done);
  });
}

export function matchesLang(voice: Pick<SpeechSynthesisVoice, 'lang'>, lang: Lang): boolean {
  const v = voice.lang.replace('_', '-').toLowerCase();
  return LOCALES[lang].some((l) => {
    const want = l.toLowerCase();
    return want.length === 2 ? v === want || v.startsWith(`${want}-`) : v === want;
  });
}

export function pickVoice(lang: Lang, voices: SpeechSynthesisVoice[] = listVoices()): SpeechSynthesisVoice | undefined {
  for (const locale of LOCALES[lang]) {
    const exact = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === locale.toLowerCase());
    if (exact.length > 0) {
      // Prefer an on-device voice: it works without internet.
      return exact.find((v) => v.localService) ?? exact[0];
    }
  }
  return voices.find((v) => matchesLang(v, lang));
}

export function hasVoiceFor(lang: Lang, voices: SpeechSynthesisVoice[] = listVoices()): boolean {
  return voices.some((v) => matchesLang(v, lang));
}

export interface SpeakOptions {
  rate?: number;
  volume?: number;
  onEnd?: () => void;
}

let current: SpeechSynthesisUtterance | null = null;

export function cancelSpeech(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
  current = null;
}

/** Speaks text in the given language. Returns false when speech is not available. */
export function speak(text: string, lang: Lang, opts: SpeakOptions = {}): boolean {
  if (!speechSupported() || !text.trim()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(lang);
  u.lang = voice?.lang ?? (lang === 'hi' ? 'hi-IN' : 'en-IN');
  if (voice) u.voice = voice;
  u.rate = opts.rate ?? 0.9;
  u.pitch = 1;
  u.volume = opts.volume ?? 1;
  const finish = () => {
    if (current === u) current = null;
    opts.onEnd?.();
  };
  u.onend = finish;
  u.onerror = finish;
  current = u;
  // A tiny delay after cancel() avoids Chrome dropping the new utterance.
  setTimeout(() => synth.speak(u), 20);
  return true;
}

/** Plays silence so the first real utterance starts without delay. Call on the first user tap. */
export function primeSpeech(): void {
  if (!speechSupported()) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

export function isSpeaking(): boolean {
  return speechSupported() && window.speechSynthesis.speaking;
}
