import { useEffect, useMemo, useRef, useState } from 'react';
import { buzz } from '../core/device';
import { KB_GRID, PAGE_LABEL, firstPageFor, keysFor, nextPage, pressDelete, pressKey, pressSentence, pressSpace, pressWord, type KbPage } from '../core/keyboard';
import { t } from '../core/i18n';
import { buildModel, suggest, type Phrase } from '../core/predict';
import { announce } from '../core/loudness';
import { speak } from '../core/speak';
import { cleanSpoken } from '../core/text';
import { loadTyped, recordTyped, scriptLang } from '../core/typed';
import type { Lang, Settings } from '../core/types';
import { useLiveQuery } from 'dexie-react-hooks';
import { Grid, NAV_LOCKOUT_MS } from './Grid';
import { Tile, type TileSpec } from './Tile';

/** After a key is typed, touches pause this long (shorter than after a spoken tile). */
export const KEY_LOCKOUT_MS = 350;
const SLOTS = 3;
const UNDO_DEPTH = 60;

interface Props {
  settings: Settings;
  lang: Lang;
  /** Sentences and words on his own tiles: names and family words are known at once. */
  phrases: Phrase[];
  text: string;
  onText: (text: string) => void;
  onBack: () => void;
}

/** The keyboard: big keys, suggestions above them, and what he typed shown large. */
export function Keyboard({ settings, lang, phrases, text, onText, onBack }: Props) {
  const [page, setPage] = useState<KbPage>(firstPageFor(lang));
  const history = useRef<string[]>([]);
  const [justSpoken, setJustSpoken] = useState(false);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (!justSpoken) return;
    const id = window.setTimeout(() => setJustSpoken(false), 2500);
    return () => window.clearTimeout(id);
  }, [justSpoken]);

  // The language tile switches the keyboard to that language's letters.
  useEffect(() => setPage(firstPageFor(lang)), [lang]);

  const typedPhrases = useLiveQuery(() => loadTyped(lang), [lang]);
  const model = useMemo(() => buildModel(lang, [...phrases, ...(typedPhrases ?? [])], Date.now()), [lang, phrases, typedPhrases]);
  const suggestions = useMemo(() => (settings.predictions ? suggest(model, text, { slots: SLOTS }) : []), [model, text, settings.predictions]);

  /** Every change to the text can be undone. */
  const change = (next: string, nextPage?: KbPage) => {
    if (next !== textRef.current) {
      history.current = [...history.current.slice(-(UNDO_DEPTH - 1)), textRef.current];
      textRef.current = next;
      onText(next);
    }
    if (nextPage) setPage(nextPage);
  };
  const undo = () => {
    const previous = history.current.pop();
    if (previous === undefined) return;
    textRef.current = previous;
    onText(previous);
  };

  const key = settings.keyboardConfirm === 'single' ? { single: true, lockoutMs: KEY_LOCKOUT_MS } : { lockoutMs: KEY_LOCKOUT_MS };
  const nav = settings.navSingleTap ? { single: true, lockoutMs: NAV_LOCKOUT_MS } : { lockoutMs: NAV_LOCKOUT_MS };
  const [cols, rows] = KB_GRID[settings.keyboardSize];

  const speakText = async () => {
    const spoken = cleanSpoken(text);
    if (!spoken) return;
    setJustSpoken(true);
    buzz(30);
    void recordTyped(spoken, lang);
    await announce(settings.attentionChime);
    speak(spoken, scriptLang(spoken, lang), { rate: settings.speechRate });
  };

  const keyTiles: TileSpec[] = keysFor(page).map((k) => ({
    id: k.id,
    label: k.label,
    color: page === 'abc' || page === 'num' ? '#3f51b5' : '#6a1b9a',
    variant: 'key',
    confirm: key,
    onActivate: () => {
      const r = pressKey({ text: textRef.current, page }, k);
      change(r.text, r.page);
    },
  }));

  const suggestionTiles: TileSpec[] = suggestions.map((s) => ({
    id: `sg:${s.kind}:${s.text}`,
    label: s.label,
    icon: s.kind === 'sentence' ? 'basics' : undefined,
    color: s.kind === 'sentence' ? '#00695c' : '#455a64',
    variant: 'key',
    confirm: key,
    onActivate: () => {
      const r = s.kind === 'sentence' ? pressSentence({ text: textRef.current, page }, s.text) : pressWord({ text: textRef.current, page }, s.text);
      change(r.text, r.page);
    },
  }));

  const space: TileSpec = {
    id: 'kb:space',
    label: t(lang, 'kb.space'),
    color: '#37474f',
    tone: 'neutral',
    variant: 'action',
    confirm: key,
    onActivate: () => {
      const r = pressSpace({ text: textRef.current, page });
      change(r.text, r.page);
    },
  };
  const del: TileSpec = {
    id: 'kb:delete',
    label: t(lang, 'kb.delete'),
    icon: 'clear',
    color: '#b3261e',
    variant: 'action',
    confirm: key,
    onActivate: () => change(pressDelete({ text: textRef.current, page }).text),
  };
  const speakTile: TileSpec = { id: 'kb:speak', label: t(lang, 'kb.speak'), icon: 'speak', color: '#0f6b73', tone: 'accent', variant: 'action', onActivate: () => void speakText() };
  const backTile: TileSpec = { id: 'kb:back', label: t(lang, 'nav.back'), icon: 'back', color: '#37474f', tone: 'neutral', variant: 'action', confirm: nav, onActivate: onBack };
  const pageTile: TileSpec = { id: 'kb:page', label: PAGE_LABEL[page], color: '#00838f', variant: 'action', confirm: nav, onActivate: () => setPage((p) => nextPage(p)) };
  const undoTile: TileSpec = { id: 'kb:undo', label: t(lang, 'kb.undo'), icon: 'undo', color: '#455a64', tone: 'neutral', variant: 'action', confirm: key, onActivate: undo };
  const clearTile: TileSpec = { id: 'kb:clear', label: t(lang, 'kb.clearAll'), icon: 'clear', color: '#b3261e', variant: 'action', onActivate: () => change('') };

  const tile = (spec: TileSpec) => <Tile key={spec.id} spec={spec} uiLang={lang} armSound={settings.armSound} />;

  return (
    <div className="kb">
      <div className={`kb-text${justSpoken ? ' spoken' : ''}`} lang={scriptLang(text, lang)} data-testid="kb-text">
        {text ? (
          <span>
            {text}
            <span className="kb-caret" aria-hidden="true" />
          </span>
        ) : (
          <span className="kb-placeholder">{t(lang, 'kb.placeholder')}</span>
        )}
      </div>

      {settings.predictions ? (
        <div className="kb-sugg" data-testid="kb-sugg">
          {Array.from({ length: SLOTS }, (_, i) => (suggestionTiles[i] ? tile(suggestionTiles[i]) : <div key={`empty${i}`} className="tile-pad" aria-hidden="true" />))}
        </div>
      ) : null}

      <Grid tiles={keyTiles} cols={cols} rows={rows} uiLang={lang} armSound={settings.armSound} navSingleTap={settings.navSingleTap} resetKey={`kb:${page}`} className="kb-keys" />

      <div className="kb-row kb-row1">
        {tile(space)}
        {tile(del)}
        {tile(speakTile)}
      </div>
      <div className="kb-row kb-row2">
        {tile(backTile)}
        {tile(pageTile)}
        {tile(undoTile)}
        {tile(clearTile)}
      </div>
    </div>
  );
}
