import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { EditError, deleteCategory, moveCategory, moveItem, saveCategory, saveItem } from '../../core/store';
import { useMediaUrls } from '../../core/useMediaUrls';
import type { ItemKind, Localized } from '../../core/types';
import { Icon } from '../icons';
import { BackupPanel } from './BackupPanel';
import { ItemEditor } from './ItemEditor';
import { OptionsEditor } from './OptionsEditor';
import { ColorField, EmojiField, LocalizedInputs, TwoStep } from './parts';

type View =
  | { v: 'home' }
  | { v: 'category'; id?: string }
  | { v: 'item'; id?: string; categoryId: string; newKind?: ItemKind }
  | { v: 'options'; itemId: string; back: View };

function CategoryList({ go }: { go: (v: View) => void }) {
  const cats = useLiveQuery(() => db.categories.orderBy('position').toArray(), []);
  const items = useLiveQuery(() => db.items.toArray(), []);
  const count = (id: string) => (items ?? []).filter((i) => i.categoryId === id).length;

  return (
    <div className="editor-form">
      <p className="muted">Pick a category to change its tiles. Changes show on the patient screen straight away.</p>
      <div className="row">
        <button type="button" className="btn primary" onClick={() => go({ v: 'item', categoryId: 'people', newKind: 'person' })}>
          + Add a person
        </button>
        <button type="button" className="btn" onClick={() => go({ v: 'category' })}>
          + Add a category
        </button>
      </div>
      <ul className="list">
        {(cats ?? []).map((c, i, all) => (
          <li key={c.id} className="list-row">
            <span className="thumb" style={{ background: c.color }}>
              {c.emoji ?? ''}
            </span>
            <button type="button" className="list-main as-button" onClick={() => go({ v: 'category', id: c.id })}>
              <strong>{c.names.en}</strong>
              <span className="muted">
                {c.names.hi} · {count(c.id)} tiles{c.hidden ? ' · hidden' : ''}
              </span>
            </button>
            <span className="list-actions">
              <button type="button" className="btn small" disabled={i === 0} onClick={() => void moveCategory(c.id, -1)} aria-label="Move up">
                ▲
              </button>
              <button type="button" className="btn small" disabled={i === all.length - 1} onClick={() => void moveCategory(c.id, 1)} aria-label="Move down">
                ▼
              </button>
            </span>
          </li>
        ))}
      </ul>
      <BackupPanel />
    </div>
  );
}

function CategoryView({ id, go, onNewCategory }: { id?: string; go: (v: View) => void; onNewCategory: (id: string) => void }) {
  const cat = useLiveQuery(async () => (id ? await db.categories.get(id) : undefined), [id], null);
  const items = useLiveQuery(async () => (id ? (await db.items.where('categoryId').equals(id).toArray()).sort((a, b) => a.position - b.position) : []), [id]);
  const urls = useMediaUrls();
  const [names, setNames] = useState<Localized>({ en: '', hi: '' });
  const [color, setColor] = useState('#455a64');
  const [emoji, setEmoji] = useState('');
  const [hidden, setHidden] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (loaded || !cat) return;
    setNames(cat.names);
    setColor(cat.color);
    setEmoji(cat.emoji ?? '');
    setHidden(cat.hidden);
    setLoaded(true);
  }, [cat, loaded]);

  const save = async () => {
    setError('');
    setSaved(false);
    try {
      const row = await saveCategory({ id, names, color, emoji, hidden });
      setSaved(true);
      if (!id) onNewCategory(row.id);
    } catch (e) {
      setError(e instanceof EditError ? e.message : 'Could not save.');
    }
  };

  if (!loaded) return <p className="muted">Loading…</p>;

  return (
    <div className="editor-form">
      <h2>{id ? 'Category' : 'New category'}</h2>
      <LocalizedInputs label="Category name" value={names} onChange={setNames} placeholderEn="Garden" placeholderHi="बगीचा" />
      <EmojiField value={emoji} onChange={setEmoji} />
      <ColorField label="Colour" value={color} onChange={(c) => setColor(c ?? '#455a64')} />
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Hide this category from the patient screen
        </label>
      </div>
      {error ? <p className="warn" role="alert">{error}</p> : null}
      {saved ? <p className="ok">Saved.</p> : null}
      <div className="row">
        <button type="button" className="btn primary" onClick={() => void save()}>
          {id ? 'Save category' : 'Create category'}
        </button>
        {id ? (
          <TwoStep label="Delete category and its tiles" confirmLabel="Tap again: delete all" onConfirm={() => void deleteCategory(id).then(() => go({ v: 'home' }))} />
        ) : null}
      </div>

      {id ? (
        <>
          <h2>Tiles</h2>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => go({ v: 'item', categoryId: id, newKind: id === 'people' ? 'person' : undefined })}>
              {id === 'people' ? '+ Add a person' : id === 'words' ? '+ Add a word' : '+ Add a tile'}
            </button>
          </div>
          <ul className="list">
            {(items ?? []).map((it, i, all) => (
              <li key={it.id} className="list-row">
                <span className="thumb">{it.mediaId && urls.get(it.mediaId) ? <img src={urls.get(it.mediaId)} alt="" /> : it.emoji ?? ''}</span>
                <button type="button" className="list-main as-button" onClick={() => go({ v: 'item', id: it.id, categoryId: id })}>
                  <strong>
                    {it.pinned ? <Icon name="star" size={16} className="inline-ic" /> : null}
                    {it.labels.en}
                  </strong>
                  <span className="muted">
                    {it.labels.hi}
                    {it.kind === 'choice' ? ' · choices' : ''}
                    {it.audio.en || it.audio.hi ? ' · voice recorded' : ''}
                    {it.hidden ? ' · hidden' : ''}
                  </span>
                </button>
                <span className="list-actions">
                  <button type="button" className="btn small" disabled={i === 0} onClick={() => void moveItem(it.id, -1)} aria-label="Move up">
                    ▲
                  </button>
                  <button type="button" className="btn small" disabled={i === all.length - 1} onClick={() => void moveItem(it.id, 1)} aria-label="Move down">
                    ▼
                  </button>
                  <button type="button" className="btn small" onClick={() => void saveItem({ id: it.id, hidden: !it.hidden })} aria-label={it.hidden ? 'Show' : 'Hide'}>
                    <Icon name={it.hidden ? 'preview' : 'hidden'} size={20} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {items && items.length === 0 ? <p className="muted">No tiles in this category yet.</p> : null}
        </>
      ) : null}
    </div>
  );
}

export function Editor({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<View>({ v: 'home' });
  const go = (v: View) => setView(v);

  const title =
    view.v === 'home' ? 'Edit tiles and words' : view.v === 'category' ? 'Category' : view.v === 'item' ? 'Tile' : 'Choices';

  const back = () => {
    if (view.v === 'home') onClose();
    else if (view.v === 'options') setView(view.back);
    else if (view.v === 'item') setView(view.categoryId && view.categoryId !== 'people' ? { v: 'category', id: view.categoryId } : view.newKind === 'person' ? { v: 'home' } : { v: 'category', id: view.categoryId });
    else setView({ v: 'home' });
  };

  return (
    <div className="settings">
      <header className="settings-head">
        <h1>{title}</h1>
        <button type="button" className="btn" onClick={back}>
          {view.v === 'home' ? 'Close' : (
            <>
              <Icon name="chevronBack" size={20} />
              Back
            </>
          )}
        </button>
      </header>

      {view.v === 'home' && <CategoryList go={go} />}
      {view.v === 'category' && <CategoryView key={view.id ?? 'new'} id={view.id} go={go} onNewCategory={(id) => go({ v: 'category', id })} />}
      {view.v === 'item' && (
        <ItemEditor
          key={view.id ?? `new-${view.categoryId}-${view.newKind ?? ''}`}
          itemId={view.id}
          categoryId={view.categoryId}
          newKind={view.newKind}
          onDone={() => setView(view.categoryId === 'people' && view.newKind === 'person' ? { v: 'home' } : { v: 'category', id: view.categoryId })}
          onOpenOptions={(itemId) => go({ v: 'options', itemId, back: { v: 'category', id: view.categoryId } })}
        />
      )}
      {view.v === 'options' && <OptionsEditor itemId={view.itemId} onBack={() => setView(view.back)} />}
    </div>
  );
}
