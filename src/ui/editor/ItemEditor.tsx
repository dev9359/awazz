import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { EditError, deleteItem, personSpeak, saveItem, savePerson } from '../../core/store';
import type { Item, ItemKind, Lang, Localized } from '../../core/types';
import { EmojiField, Field, LocalizedInputs, PhotoField, RecordField, TwoStep, cleanupMedia } from './parts';


interface Props {
  itemId?: string;
  categoryId: string;
  /** Kind to use when creating a new tile. */
  newKind?: ItemKind;
  onDone: () => void;
  onOpenOptions: (itemId: string) => void;
}

interface Draft {
  categoryId: string;
  kind: ItemKind;
  labels: Localized;
  speak: Localized;
  emoji: string;
  mediaId?: string;
  audio: Partial<Record<Lang, string>>;
  pinned: boolean;
  hidden: boolean;
}

function mediaIds(d: { mediaId?: string; audio: Partial<Record<Lang, string>> }): string[] {
  return [d.mediaId, ...Object.values(d.audio)].filter((x): x is string => !!x);
}

export function ItemEditor({ itemId, categoryId, newKind, onDone, onOpenOptions }: Props) {
  const existing = useLiveQuery(async () => (itemId ? await db.items.get(itemId) : undefined), [itemId], null);
  const categories = useLiveQuery(() => db.categories.orderBy('position').toArray(), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [speakTouched, setSpeakTouched] = useState<{ en: boolean; hi: boolean }>({ en: false, hi: false });
  const created = useRef(new Set<string>());
  const original = useRef<string[]>([]);

  // Load the draft once.
  useEffect(() => {
    if (draft || existing === null) return;
    if (itemId && !existing) return;
    if (existing) {
      original.current = mediaIds(existing);
      setSpeakTouched({ en: existing.kind !== 'person', hi: existing.kind !== 'person' });
      setDraft({
        categoryId: existing.categoryId,
        kind: existing.kind,
        labels: existing.labels,
        speak: existing.speak,
        emoji: existing.emoji ?? '',
        mediaId: existing.mediaId,
        audio: existing.audio,
        pinned: existing.pinned,
        hidden: existing.hidden,
      });
    } else {
      const kind: ItemKind = newKind ?? (categoryId === 'people' ? 'person' : categoryId === 'words' ? 'word' : 'phrase');
      setDraft({ categoryId, kind, labels: { en: '', hi: '' }, speak: { en: '', hi: '' }, emoji: '', audio: {}, pinned: false, hidden: false });
    }
  }, [existing, itemId, categoryId, newKind, draft]);

  if (!draft) return <p className="muted">Loading…</p>;

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const tracker = { created: (id: string) => created.current.add(id) };
  const isPerson = draft.kind === 'person';
  const isChoice = draft.kind === 'choice';
  const isWord = draft.kind === 'word';

  const onLabels = (labels: Localized) => {
    const patch: Partial<Draft> = { labels };
    if (isPerson) {
      patch.speak = {
        en: speakTouched.en ? draft.speak.en : labels.en.trim() ? personSpeak(labels.en, 'en') : '',
        hi: speakTouched.hi ? draft.speak.hi : labels.hi.trim() ? personSpeak(labels.hi, 'hi') : '',
      };
    }
    set(patch);
  };

  const cancel = async () => {
    await cleanupMedia([...created.current]);
    onDone();
  };

  const save = async () => {
    setError('');
    try {
      let saved: Item;
      if (isPerson) {
        saved = await savePerson({
          id: itemId,
          name: draft.labels,
          emoji: draft.emoji || undefined,
          mediaId: draft.mediaId,
          pinned: draft.pinned,
          hidden: draft.hidden,
          speak: draft.speak,
          audio: draft.audio,
        });
      } else {
        saved = await saveItem({
          id: itemId,
          categoryId: draft.categoryId,
          kind: draft.kind,
          labels: draft.labels,
          speak: isWord || isChoice ? { en: draft.labels.en, hi: draft.labels.hi } : draft.speak,
          emoji: draft.emoji,
          mediaId: draft.mediaId,
          audio: isChoice ? {} : draft.audio,
          pinned: draft.pinned,
          hidden: draft.hidden,
        });
      }
      // Remove files that this tile no longer uses.
      const keep = new Set(mediaIds(saved));
      const stale = [...original.current, ...created.current].filter((id) => !keep.has(id));
      await cleanupMedia(stale);
      if (!itemId && isChoice) onOpenOptions(saved.id);
      else onDone();
    } catch (e) {
      setError(e instanceof EditError ? e.message : 'Could not save. Please try again.');
    }
  };

  return (
    <div className="editor-form">
      <h2>{itemId ? 'Edit tile' : isPerson ? 'Add a person' : isChoice ? 'New choice tile' : isWord ? 'New word' : 'New tile'}</h2>

      {!itemId && !isPerson && !isWord ? (
        <div className="field">
          <span className="field-label">Type</span>
          <div className="seg">
            <button type="button" className={`segbtn${!isChoice ? ' on' : ''}`} onClick={() => set({ kind: 'phrase' })}>
              Says a sentence
            </button>
            <button type="button" className={`segbtn${isChoice ? ' on' : ''}`} onClick={() => set({ kind: 'choice' })}>
              Opens choices
            </button>
          </div>
          {isChoice ? <span className="muted">Example: "Pillow" that opens Blue, White, Grey. You add the choices next.</span> : null}
        </div>
      ) : null}

      <LocalizedInputs
        label={isPerson ? 'Name' : 'Name on the tile'}
        value={draft.labels}
        onChange={onLabels}
        placeholderEn={isPerson ? 'Asha' : 'Water'}
        placeholderHi={isPerson ? 'आशा' : 'पानी'}
        hint="Keep it short. If you fill only one language, the other copies it."
      />

      {!isChoice && !isWord ? (
        <LocalizedInputs
          label={isPerson ? 'Sentence that is spoken' : 'Sentence that is spoken'}
          value={draft.speak}
          multiline
          onChange={(v) => {
            setSpeakTouched({ en: speakTouched.en || v.en !== draft.speak.en, hi: speakTouched.hi || v.hi !== draft.speak.hi });
            set({ speak: v });
          }}
          placeholderEn="I would like some water, please."
          placeholderHi="मुझे पानी चाहिए।"
          hint={isPerson ? 'Filled in for you. Change it if you like.' : 'Leave empty to say the name only.'}
        />
      ) : null}

      <EmojiField value={draft.emoji} onChange={(emoji) => set({ emoji })} />
      <PhotoField mediaId={draft.mediaId} onChange={(mediaId) => set({ mediaId })} tracker={tracker} />

      {!isChoice && !isWord ? (
        <>
          <h3>Family voice (best quality)</h3>
          <p className="muted">Record a family member saying the sentence. It plays instead of the phone voice. Record in each language you want.</p>
          <RecordField lang="hi" label="हिन्दी recording" mediaId={draft.audio.hi} onChange={(id) => set({ audio: { ...draft.audio, hi: id } })} tracker={tracker} speakText={draft.speak.hi || draft.labels.hi} />
          <RecordField lang="en" label="English recording" mediaId={draft.audio.en} onChange={(id) => set({ audio: { ...draft.audio, en: id } })} tracker={tracker} speakText={draft.speak.en || draft.labels.en} />
        </>
      ) : null}

      <Field label="Category">
        <select className="input wide" value={draft.categoryId} onChange={(e) => set({ categoryId: e.target.value })} disabled={isPerson}>
          {(categories ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.names.en} / {c.names.hi}
            </option>
          ))}
        </select>
      </Field>

      <div className="row">
        <label className="check">
          <input type="checkbox" checked={draft.pinned} onChange={(e) => set({ pinned: e.target.checked })} /> Always show in the “Likely now” row
        </label>
      </div>
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={draft.hidden} onChange={(e) => set({ hidden: e.target.checked })} /> Hide this tile
        </label>
      </div>

      {error ? <p className="warn" role="alert">{error}</p> : null}

      <div className="row sticky-actions">
        <button type="button" className="btn primary" onClick={() => void save()}>
          {itemId ? 'Save' : isChoice ? 'Save and add choices' : 'Add tile'}
        </button>
        {itemId && isChoice ? (
          <button type="button" className="btn" onClick={() => onOpenOptions(itemId)}>
            Edit choices
          </button>
        ) : null}
        <button type="button" className="btn" onClick={() => void cancel()}>
          Cancel
        </button>
        {itemId ? (
          <TwoStep label="Delete tile" onConfirm={() => void deleteItem(itemId).then(onDone)} />
        ) : null}
      </div>
    </div>
  );
}
