/**
 * Local HELP alarm. It works with no internet and no account:
 * a loud two-tone siren from the phone speaker, vibration, and a spoken request
 * that repeats until the patient (or a carer) presses "I am here" for two seconds.
 *
 * It cannot place a phone call by itself. A web app is not allowed to.
 * Keep a physical call bell as the primary alarm. See SAFETY.md.
 */
import type { Lang } from './types';
import { cancelSpeech, speak } from './speak';

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let osc: OscillatorNode | null = null;
let gain: GainNode | null = null;
let sirenTimer: number | undefined;
let speechTimer: number | undefined;
let vibeTimer: number | undefined;
let running = false;

export const HELP_PHRASE: Record<Lang, string> = {
  en: 'I need help. Please come now.',
  hi: 'मुझे मदद चाहिए। कृपया अभी आइए।',
};

/** The one audio context shared by the siren, beeps and the voice booster. */
export function sharedAudioContext(): Ctx | null {
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

/** Call from a user gesture (the 'Tap to start' screen) so the alarm can sound later. */
export function unlockAudio(): void {
  // iOS 17+: play as "media" so the sound follows the media volume and ignores the silent switch.
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
  } catch {
    /* not supported */
  }
  const c = sharedAudioContext();
  if (c && c.state === 'suspended') void c.resume();
}

export function isAlarmRunning(): boolean {
  return running;
}

export function startAlarm(lang: Lang, rate = 0.9): void {
  if (running) return;
  running = true;
  const c = sharedAudioContext();
  if (c) {
    if (c.state === 'suspended') void c.resume();
    osc = c.createOscillator();
    gain = c.createGain();
    osc.type = 'square';
    osc.frequency.value = 880;
    gain.gain.value = 0.9;
    osc.connect(gain).connect(c.destination);
    osc.start();
    let high = true;
    sirenTimer = window.setInterval(() => {
      if (!osc || !ctx) return;
      osc.frequency.setValueAtTime(high ? 660 : 990, ctx.currentTime);
      high = !high;
    }, 450);
  }

  const speakNow = () => speak(HELP_PHRASE[lang], lang, { rate, volume: 1 });
  // Short siren burst first, then the spoken request every 7 seconds.
  window.setTimeout(speakNow, 1200);
  speechTimer = window.setInterval(speakNow, 7000);

  const buzz = () => navigator.vibrate?.([500, 200, 500, 200, 500]);
  buzz();
  vibeTimer = window.setInterval(buzz, 2600);
}

export function stopAlarm(): void {
  if (!running) return;
  running = false;
  window.clearInterval(sirenTimer);
  window.clearInterval(speechTimer);
  window.clearInterval(vibeTimer);
  try {
    osc?.stop();
    osc?.disconnect();
    gain?.disconnect();
  } catch {
    /* already stopped */
  }
  osc = null;
  gain = null;
  navigator.vibrate?.(0);
  cancelSpeech();
}

/** A short beep used when a tile is armed or activated. */
export function tick(kind: 'arm' | 'go' = 'arm'): void {
  const c = sharedAudioContext();
  if (!c || c.state !== 'running') return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.value = kind === 'go' ? 880 : 520;
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.09);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.1);
}
