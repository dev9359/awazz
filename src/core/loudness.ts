/**
 * Makes family recordings louder and more even, so they carry across a room.
 *
 * What this can do: a recording is decoded, its loudness is measured, and it is played through
 * a gain stage, a limiter and a soft clipper. A quiet recording is lifted a lot; one that is
 * already loud is left alone. Nothing can go above full scale, so it never crackles.
 *
 * What it cannot do: the phone's built-in voice (text to speech) is played by the phone itself,
 * and a web page is not allowed to amplify it. It always plays at the maximum the page may ask
 * for; after that only the phone's media volume changes it.
 */
import { sharedAudioContext } from './alarm';

import type { BoostLevel } from './types';

export type { BoostLevel };

export const BOOST: Record<BoostLevel, { maxGain: number; targetRms: number }> = {
  off: { maxGain: 1, targetRms: 0 },
  // Speech at about -16 dBFS RMS is clearly audible on a phone speaker; the limiter keeps the peaks in.
  louder: { maxGain: 3, targetRms: 0.16 },
  // About -12 dBFS RMS. Loud on purpose.
  loudest: { maxGain: 6, targetRms: 0.26 },
};

export interface Level {
  peak: number;
  rms: number;
}

/** Peak and average loudness of a clip (all channels together). */
export function measureLevel(channels: ArrayLike<number>[]): Level {
  let peak = 0;
  let sum = 0;
  let n = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i] ?? 0;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sum += v * v;
    }
    n += ch.length;
  }
  return { peak, rms: n ? Math.sqrt(sum / n) : 0 };
}

/** How much to lift a clip. Never below 1 (a loud clip is not turned down) and never above the level's cap. */
export function gainFor(level: Level, boost: BoostLevel): number {
  const { maxGain, targetRms } = BOOST[boost];
  if (boost === 'off' || level.rms < 1e-4) return 1;
  return Math.min(maxGain, Math.max(1, targetRms / level.rms));
}

/** Linear up to 0.8, then a smooth bend that never passes 1. */
export function softClip(x: number): number {
  const knee = 0.8;
  const a = Math.abs(x);
  if (a <= knee) return x;
  const room = 1 - knee;
  const y = knee + room * Math.tanh((a - knee) / room);
  return x < 0 ? -y : y;
}

function clipCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = softClip((i / (n - 1)) * 2 - 1);
  return curve;
}

export interface Chain {
  input: AudioNode;
  output: AudioNode;
}

/** gain -> limiter -> soft clipper. Works in a live or an offline audio context. */
export function buildChain(ctx: BaseAudioContext, gainValue: number): Chain {
  const gain = ctx.createGain();
  gain.gain.value = gainValue;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 3;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  const clip = ctx.createWaveShaper();
  clip.curve = clipCurve();
  clip.oversample = '2x';
  const out = ctx.createGain();
  out.gain.value = 0.98;
  gain.connect(limiter);
  limiter.connect(clip);
  clip.connect(out);
  return { input: gain, output: out };
}

/** Renders a boosted copy of a buffer (used by the tests and by anything that needs the result as data). */
export async function boostBuffer(buffer: AudioBuffer, boost: BoostLevel): Promise<{ buffer: AudioBuffer; gain: number }> {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const gain = gainFor(measureLevel(channels), boost);
  const off = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  const src = off.createBufferSource();
  src.buffer = buffer;
  const chain = buildChain(off, gain);
  src.connect(chain.input);
  chain.output.connect(off.destination);
  src.start();
  return { buffer: await off.startRendering(), gain };
}

// ---------- Playback ----------

let current: AudioBufferSourceNode | null = null;
let plain: HTMLAudioElement | null = null;

/** Stops a recording that is still playing. */
export function stopClip(): void {
  try {
    current?.stop();
  } catch {
    /* already stopped */
  }
  current = null;
  plain?.pause();
  plain = null;
}

async function playPlain(blob: Blob): Promise<boolean> {
  try {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = 1;
    audio.onended = () => URL.revokeObjectURL(url);
    audio.onerror = () => URL.revokeObjectURL(url);
    plain = audio;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

/** Plays a recording, lifted to the chosen level. Falls back to plain playback if the phone cannot decode it. */
export async function playClip(blob: Blob, boost: BoostLevel): Promise<boolean> {
  stopClip();
  const ctx = sharedAudioContext();
  if (boost === 'off' || !ctx) return playPlain(blob);
  try {
    if (ctx.state === 'suspended') await ctx.resume();
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    const chain = buildChain(ctx, gainFor(measureLevel(channels), boost));
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(chain.input);
    chain.output.connect(ctx.destination);
    src.onended = () => {
      try {
        src.disconnect();
        chain.output.disconnect();
      } catch {
        /* already gone */
      }
      if (current === src) current = null;
    };
    current = src;
    src.start();
    return true;
  } catch {
    return playPlain(blob);
  }
}

/** A short two-note chime that says "listen: I am about to speak". */
export async function playChime(): Promise<void> {
  const ctx = sharedAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
  const now = ctx.currentTime;
  const notes: [number, number][] = [
    [784, 0],
    [1047, 0.16],
  ];
  const chain = buildChain(ctx, 1);
  chain.output.connect(ctx.destination);
  for (const [freq, at] of notes) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, now + at);
    g.gain.exponentialRampToValueAtTime(0.8, now + at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.32);
    o.connect(g).connect(chain.input);
    o.start(now + at);
    o.stop(now + at + 0.34);
  }
}

/** How long the chime takes before the voice may start. */
export const CHIME_MS = 460;

/** If the chime is on: plays it and waits for it to finish. Otherwise returns at once. */
export async function announce(enabled: boolean): Promise<void> {
  if (!enabled) return;
  void playChime();
  await new Promise<void>((resolve) => window.setTimeout(resolve, CHIME_MS));
}
