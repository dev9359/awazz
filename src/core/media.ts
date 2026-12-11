/** Photos and voice recordings, all handled on the phone. */

export const PHOTO_MAX_SIDE = 640;

/** Shrinks a photo so it loads fast and uses little storage. Applies the camera rotation. */
export async function resizeImage(file: Blob, maxSide = PHOTO_MAX_SIDE, quality = 0.82): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not a picture.');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot resize pictures.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality));
    if (!blob) throw new Error('Could not prepare the picture.');
    return blob;
  } finally {
    bitmap.close();
  }
}

// ---------- Recording ----------

export const MAX_RECORD_MS = 20_000;

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export function pickRecordingMime(isSupported: (m: string) => boolean = (m) => MediaRecorder.isTypeSupported(m)): string | undefined {
  return MIME_CANDIDATES.find((m) => isSupported(m));
}

export interface Recorder {
  /** Stops and returns the clip. */
  stop: () => Promise<Blob>;
  /** Stops and throws the clip away. */
  cancel: () => void;
}

export function describeMicError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'The microphone is blocked. Allow it for this site in the browser settings. Recording only works on the installed or https version.';
  }
  if (name === 'NotFoundError') return 'No microphone was found.';
  if (name === 'NotReadableError') return 'The microphone is in use by another app.';
  return 'Could not start recording.';
}

/** Starts recording. Stops itself after 20 seconds. */
export async function startRecording(onAutoStop?: () => void): Promise<Recorder> {
  if (!recordingSupported()) throw new Error('This browser cannot record sound.');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = pickRecordingMime();
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
  const release = () => stream.getTracks().forEach((t) => t.stop());
  let timer: number | undefined;

  const done = new Promise<Blob>((resolve, reject) => {
    rec.onstop = () => {
      window.clearTimeout(timer);
      release();
      const type = rec.mimeType || mime || 'audio/webm';
      resolve(new Blob(chunks, { type }));
    };
    rec.onerror = () => {
      window.clearTimeout(timer);
      release();
      reject(new Error('Recording failed.'));
    };
  });

  rec.start();
  timer = window.setTimeout(() => {
    if (rec.state === 'recording') {
      rec.stop();
      onAutoStop?.();
    }
  }, MAX_RECORD_MS);

  return {
    stop: () => {
      if (rec.state === 'recording') rec.stop();
      return done;
    },
    cancel: () => {
      window.clearTimeout(timer);
      rec.ondataavailable = null;
      if (rec.state === 'recording') {
        rec.onstop = null;
        rec.stop();
      }
      release();
    },
  };
}

/** Plays a clip once. Resolves true when playback started. */
export async function playBlob(blob: Blob): Promise<boolean> {
  try {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    audio.onerror = () => URL.revokeObjectURL(url);
    await audio.play();
    return true;
  } catch {
    return false;
  }
}
