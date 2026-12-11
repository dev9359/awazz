import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db } from '../../core/db';
import { describeMicError, playBlob, recordingSupported, resizeImage, startRecording, type Recorder } from '../../core/media';
import { deleteMedia, putMedia } from '../../core/store';
import { speak } from '../../core/speak';
import type { Lang, Localized } from '../../core/types';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="muted">{hint}</span> : null}
    </label>
  );
}

export function LocalizedInputs(props: {
  label: string;
  value: Localized;
  onChange: (v: Localized) => void;
  multiline?: boolean;
  placeholderEn?: string;
  placeholderHi?: string;
  hint?: string;
}) {
  const { label, value, onChange, multiline } = props;
  const common = { className: 'input wide', spellCheck: true } as const;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="pair">
        <label>
          <span className="tag">English</span>
          {multiline ? (
            <textarea {...common} rows={2} lang="en" value={value.en} placeholder={props.placeholderEn} onChange={(e) => onChange({ ...value, en: e.target.value })} />
          ) : (
            <input {...common} lang="en" value={value.en} placeholder={props.placeholderEn} onChange={(e) => onChange({ ...value, en: e.target.value })} />
          )}
        </label>
        <label>
          <span className="tag">हिन्दी</span>
          {multiline ? (
            <textarea {...common} rows={2} lang="hi" value={value.hi} placeholder={props.placeholderHi} onChange={(e) => onChange({ ...value, hi: e.target.value })} />
          ) : (
            <input {...common} lang="hi" value={value.hi} placeholder={props.placeholderHi} onChange={(e) => onChange({ ...value, hi: e.target.value })} />
          )}
        </label>
      </div>
      {props.hint ? <span className="muted">{props.hint}</span> : null}
    </div>
  );
}

const EMOJIS = ['👍', '👎', '💧', '🍵', '🍚', '🍎', '💊', '🚽', '🛏️', '😴', '😣', '🥵', '🥶', '🙏', '❤️', '😊', '😢', '📱', '📺', '🎵', '🌳', '🪟', '💡', '🧣', '🩺', '🚑', '👨‍👩‍👧', '🙂'];

export function EmojiField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <span className="field-label">Picture symbol (emoji)</span>
      <input className="input narrow" value={value} maxLength={8} onChange={(e) => onChange(e.target.value)} placeholder="🙂" aria-label="Emoji" />
      <div className="chips">
        {EMOJIS.map((e) => (
          <button key={e} type="button" className="chip" onClick={() => onChange(e)}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}

export const PALETTE = ['#1565c0', '#2e7d32', '#6a1b9a', '#bf360c', '#ad1457', '#00695c', '#455a64', '#3949ab', '#00838f', '#b71c1c', '#6d4c41', '#827717'];

export function ColorField({ label, value, onChange, allowNone }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void; allowNone?: boolean }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="chips">
        {allowNone ? (
          <button type="button" className={`chip${!value ? ' on' : ''}`} onClick={() => onChange(undefined)}>
            None
          </button>
        ) : null}
        {PALETTE.map((c) => (
          <button key={c} type="button" className={`swatch${value === c ? ' on' : ''}`} style={{ background: c }} aria-label={c} onClick={() => onChange(c)} />
        ))}
        <input type="color" className="colorpick" value={value ?? '#455a64'} onChange={(e) => onChange(e.target.value)} aria-label="Pick any colour" />
      </div>
    </div>
  );
}

/** A button that needs a second press to confirm. For deletes and resets. */
export function TwoStep({ label, confirmLabel = 'Tap again to confirm', onConfirm, className = 'btn danger' }: { label: string; confirmLabel?: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

export function useMediaBlobUrl(id: string | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let revoked: string | undefined;
    let cancelled = false;
    setUrl(undefined);
    if (!id) return;
    void db.media.get(id).then((row) => {
      if (cancelled || !row) return;
      revoked = URL.createObjectURL(row.blob);
      setUrl(revoked);
    });
    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [id]);
  return url;
}

export interface MediaTracker {
  /** Remember a newly stored file so it can be removed if the form is cancelled. */
  created: (id: string) => void;
}

export function PhotoField({ mediaId, onChange, tracker }: { mediaId: string | undefined; onChange: (id: string | undefined) => void; tracker: MediaTracker }) {
  const url = useMediaBlobUrl(mediaId);
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    setBusy(true);
    try {
      const small = await resizeImage(file);
      const id = await putMedia(small, 'image');
      tracker.created(id);
      onChange(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add the picture.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="field-label">Photo (optional)</span>
      <span className="muted">A real photo is easier to recognise than a symbol.</span>
      {url ? <img className="photo-preview" src={url} alt="" /> : null}
      <div className="row">
        <button type="button" className="btn" disabled={busy} onClick={() => cam.current?.click()}>
          📷 Take photo
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => pick.current?.click()}>
          🖼️ Choose photo
        </button>
        {mediaId ? (
          <button type="button" className="btn" onClick={() => onChange(undefined)}>
            Remove photo
          </button>
        ) : null}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void handle(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { void handle(e.target.files?.[0]); e.target.value = ''; }} />
      {err ? <span className="warn">{err}</span> : null}
    </div>
  );
}

export function RecordField(props: {
  lang: Lang;
  label: string;
  mediaId: string | undefined;
  onChange: (id: string | undefined) => void;
  tracker: MediaTracker;
  speakText: string;
}) {
  const { lang, label, mediaId, onChange, tracker } = props;
  const [state, setState] = useState<'idle' | 'recording'>('idle');
  const [err, setErr] = useState('');
  const rec = useRef<Recorder | null>(null);
  useEffect(() => () => rec.current?.cancel(), []);

  const start = async () => {
    setErr('');
    try {
      rec.current = await startRecording(() => void finish());
      setState('recording');
    } catch (e) {
      setErr(describeMicError(e));
    }
  };
  const finish = async () => {
    const r = rec.current;
    rec.current = null;
    setState('idle');
    if (!r) return;
    try {
      const blob = await r.stop();
      const id = await putMedia(blob, 'audio');
      tracker.created(id);
      onChange(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Recording failed.');
    }
  };
  const play = async () => {
    if (!mediaId) return;
    const row = await db.media.get(mediaId);
    if (row) await playBlob(row.blob);
  };

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="row">
        {state === 'idle' ? (
          <button type="button" className="btn" onClick={() => void start()} disabled={!recordingSupported()}>
            ● {mediaId ? 'Record again' : 'Record'}
          </button>
        ) : (
          <button type="button" className="btn rec" onClick={() => void finish()}>
            ■ Stop
          </button>
        )}
        {mediaId && state === 'idle' ? (
          <>
            <button type="button" className="btn" onClick={() => void play()}>
              ▶ Play recording
            </button>
            <button type="button" className="btn" onClick={() => onChange(undefined)}>
              Use phone voice
            </button>
          </>
        ) : null}
        <button type="button" className="btn" onClick={() => speak(props.speakText, lang)}>
          🔊 Hear phone voice
        </button>
      </div>
      {state === 'recording' ? <span className="warn">Recording… speak now (up to 20 seconds).</span> : null}
      {mediaId && state === 'idle' ? <span className="ok">A family recording will be played instead of the phone voice.</span> : null}
      {err ? <span className="warn">{err}</span> : null}
    </div>
  );
}

/** Deletes media created during an edit that was not saved, and media replaced during a saved edit. */
export async function cleanupMedia(ids: Iterable<string>): Promise<void> {
  await deleteMedia([...ids]);
}
