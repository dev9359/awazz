import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { EditError, deleteOption, moveOption, saveOption } from '../../core/store';
import { useMediaUrls } from '../../core/useMediaUrls';
import type { ItemOption, Lang, Localized } from '../../core/types';
import { ColorField, LocalizedInputs, PhotoField, RecordField, TwoStep, cleanupMedia } from './parts';

function mediaIds(o: { mediaId?: string; audio: Partial<Record<Lang, string>> }): string[] {
  return [o.mediaId, ...Object.values(o.audio)].filter((x): x is string => !!x);
}

interface FormProps {
  itemId: string;
  optionId?: string;
  onDone: () => void;
}

function OptionForm({ itemId, optionId, onDone }: FormProps) {
  const existing = useLiveQuery(async () => (optionId ? await db.options.get(optionId) : undefined), [optionId], null);
  const [labels, setLabels] = useState<Localized>({ en: '', hi: '' });
  const [speak, setSpeak] = useState<Localized>({ en: '', hi: '' });
  const [swatch, setSwatch] = useState<string | undefined>();
  const [mediaId, setMediaId] = useState<string | undefined>();
  const [audio, setAudio] = useState<Partial<Record<Lang, string>>>({});
  const [loaded, setLoaded] = useState(!optionId);
  const [error, setError] = useState('');
  const created = useRef(new Set<string>());
  const original = useRef<string[]>([]);

  useEffect(() => {
    if (loaded || !existing) return;
    original.current = mediaIds(existing);
    setLabels(existing.labels);
    setSpeak(existing.speak);
    setSwatch(existing.swatch);
    setMediaId(existing.mediaId);
    setAudio(existing.audio);
    setLoaded(true);
  }, [existing, loaded]);

  if (!loaded) return <p className="muted">Loading…</p>;
  const tracker = { created: (id: string) => created.current.add(id) };

  const cancel = async () => {
    await cleanupMedia([...created.current]);
    onDone();
  };
  const save = async () => {
    setError('');
    try {
      const saved: ItemOption = await saveOption({ id: optionId, itemId, labels, speak, swatch, mediaId, audio });
      const keep = new Set(mediaIds(saved));
      await cleanupMedia([...original.current, ...created.current].filter((id) => !keep.has(id)));
      onDone();
    } catch (e) {
      setError(e instanceof EditError ? e.message : 'Could not save. Please try again.');
    }
  };

  return (
    <div className="editor-form">
      <h3>{optionId ? 'Edit choice' : 'New choice'}</h3>
      <LocalizedInputs label="Name" value={labels} onChange={setLabels} placeholderEn="Blue pillow" placeholderHi="नीला तकिया" />
      <LocalizedInputs label="Sentence that is spoken" value={speak} multiline onChange={setSpeak} placeholderEn="Please give me the blue pillow." placeholderHi="कृपया नीला तकिया दीजिए।" hint="Leave empty to say the name only." />
      <ColorField label="Colour dot (shown when there is no photo)" value={swatch} onChange={setSwatch} allowNone />
      <PhotoField mediaId={mediaId} onChange={setMediaId} tracker={tracker} />
      <RecordField lang="hi" label="हिन्दी recording" mediaId={audio.hi} onChange={(id) => setAudio({ ...audio, hi: id })} tracker={tracker} speakText={speak.hi || labels.hi} />
      <RecordField lang="en" label="English recording" mediaId={audio.en} onChange={(id) => setAudio({ ...audio, en: id })} tracker={tracker} speakText={speak.en || labels.en} />
      {error ? <p className="warn" role="alert">{error}</p> : null}
      <div className="row sticky-actions">
        <button type="button" className="btn primary" onClick={() => void save()}>
          {optionId ? 'Save' : 'Add choice'}
        </button>
        <button type="button" className="btn" onClick={() => void cancel()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function OptionsEditor({ itemId, onBack }: { itemId: string; onBack: () => void }) {
  const item = useLiveQuery(() => db.items.get(itemId), [itemId]);
  const options = useLiveQuery(async () => (await db.options.where('itemId').equals(itemId).toArray()).sort((a, b) => a.position - b.position), [itemId]);
  const urls = useMediaUrls();
  const [form, setForm] = useState<{ id?: string } | null>(null);

  if (form) return <OptionForm itemId={itemId} optionId={form.id} onDone={() => setForm(null)} />;

  return (
    <div className="editor-form">
      <div className="row between">
        <h2>Choices for “{item?.labels.en ?? '…'}”</h2>
        <button type="button" className="btn primary" onClick={onBack}>
          Done
        </button>
      </div>
      <p className="muted">These appear as big tiles when the tile is chosen. The ones he picks most move to the front.</p>
      <ul className="list">
        {(options ?? []).map((o, i, all) => (
          <li key={o.id} className="list-row">
            <span className="thumb">
              {o.mediaId && urls.get(o.mediaId) ? <img src={urls.get(o.mediaId)} alt="" /> : o.swatch ? <span className="dot" style={{ background: o.swatch }} /> : '▫️'}
            </span>
            <span className="list-main">
              <strong>{o.labels.en}</strong>
              <span className="muted">{o.labels.hi}</span>
            </span>
            <span className="list-actions">
              <button type="button" className="btn small" disabled={i === 0} onClick={() => void moveOption(o.id, -1)} aria-label="Move up">
                ▲
              </button>
              <button type="button" className="btn small" disabled={i === all.length - 1} onClick={() => void moveOption(o.id, 1)} aria-label="Move down">
                ▼
              </button>
              <button type="button" className="btn small" onClick={() => setForm({ id: o.id })}>
                Edit
              </button>
              <TwoStep label="Delete" confirmLabel="Sure?" className="btn small danger" onConfirm={() => void deleteOption(o.id)} />
            </span>
          </li>
        ))}
      </ul>
      {options && options.length === 0 ? <p className="muted">No choices yet.</p> : null}
      <button type="button" className="btn primary" onClick={() => setForm({})}>
        + Add a choice
      </button>
    </div>
  );
}
