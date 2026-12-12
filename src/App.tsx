import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { stopAlarm, startAlarm, unlockAudio } from './core/alarm';
import { buzz, keepAwake, watchWakeLock } from './core/device';
import { db, ensureSeeded, loadSettings, logUsage, requestPersistence, saveSettings, trimUsage } from './core/db';
import { LANGUAGE_NAMES, t } from './core/i18n';
import { rankLikely, sortOptionsByUse } from './core/ranking';
import { cancelSpeech, primeSpeech, speak, waitForVoices } from './core/speak';
import { announce, playClip } from './core/loudness';
import type { BoostLevel, Item, Lang, Settings } from './core/types';
import { STARTER_FOLLOWUPS, STARTER_ORDER } from './vocab/starter';
import { AlarmOverlay } from './ui/AlarmOverlay';
import { ConfirmProvider } from './ui/ConfirmContext';
import { Grid, NAV_LOCKOUT_MS } from './ui/Grid';
import { Keyboard } from './ui/Keyboard';
import { Scanner } from './ui/Scanner';
import type { Phrase } from './core/predict';
import { HoldButton } from './ui/HoldButton';
import { PinPad } from './ui/PinPad';
import { SettingsScreen } from './ui/Settings';
import { Editor } from './ui/editor/Editor';
import { useMediaUrls } from './core/useMediaUrls';
import { Splash } from './ui/Splash';
import { FamilyHome } from './ui/FamilyHome';
import { RolePicker } from './ui/RolePicker';
import { SyncScreen } from './ui/SyncScreen';
import { sync, useSync } from './sync/instance';
import { Tile, type TileSpec } from './ui/Tile';
import { CATEGORY_ICON, Icon } from './ui/icons';
import { VoiceCheck } from './ui/VoiceCheck';

type Screen = { name: 'home' } | { name: 'category'; id: string } | { name: 'choice'; id: string } | { name: 'keyboard' };

const DAY = 86_400_000;
const other = (l: Lang): Lang => (l === 'en' ? 'hi' : 'en');

async function playRecording(mediaId: string, boost: BoostLevel): Promise<boolean> {
  try {
    const row = await db.media.get(mediaId);
    if (!row) return false;
    return await playClip(row.blob, boost);
  } catch {
    return false;
  }
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const settings = useLiveQuery(() => loadSettings(), []);

  useEffect(() => {
    void ensureSeeded().then(() => {
      setReady(true);
      void trimUsage();
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    void sync.init().catch(() => undefined);
    return sync.attachBrowser();
  }, [ready]);

  const theme = settings?.theme;
  useEffect(() => {
    if (!theme) return;
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const effective = theme === 'auto' ? (mq?.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = effective;
      // Colours the browser bar / status bar of the installed app.
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', effective === 'dark' ? '#121417' : '#f2f4f5');
    };
    apply();
    if (theme !== 'auto' || !mq) return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    if (settings) document.documentElement.lang = settings.uiLang === 'hi' ? 'hi' : 'en';
  }, [settings]);

  if (!ready || !settings) return <div className="boot" />;

  if (!started) {
    return (
      <Splash
        lang={settings.uiLang}
        onStart={() => {
          unlockAudio();
          primeSpeech();
          void waitForVoices();
          void keepAwake();
          void requestPersistence();
          setStarted(true);
        }}
      />
    );
  }

  if (!settings.setupDone) {
    if (settings.deviceMode === null) return <RolePicker />;
    return <VoiceCheck onFinish={() => undefined} />;
  }

  if (settings.deviceMode === 'family') return <FamilyShell settings={settings} />;

  return (
    <ConfirmProvider settings={settings}>
      <Main settings={settings} />
    </ConfirmProvider>
  );
}

/** A family member's phone: alerts and editing, with a way to look at the patient screen. */
function FamilyShell({ settings }: { settings: Settings }) {
  const [panel, setPanel] = useState<null | 'settings' | 'editor' | 'sync' | 'preview'>(null);
  const back = () => setPanel(null);

  if (panel === 'preview') {
    return (
      <ConfirmProvider settings={settings}>
        <Main settings={settings} preview />
        <button type="button" className="preview-exit" onClick={back}>
          <Icon name="chevronBack" size={18} />
          Family screen (preview: HELP does not alert anyone)
        </button>
      </ConfirmProvider>
    );
  }

  return (
    <>
      <FamilyHome
        onEditor={() => setPanel('editor')}
        onSync={() => setPanel('sync')}
        onSettings={() => setPanel('settings')}
        onPreview={() => setPanel('preview')}
      />
      {panel && (
        <div className="overlay settings-wrap">
          {panel === 'settings' ? (
            <SettingsScreen
              settings={settings}
              onClose={back}
              onOpenEditor={() => setPanel('editor')}
              onOpenSync={() => setPanel('sync')}
              onRunVoiceCheck={() => {
                back();
                void saveSettings({ setupDone: false });
              }}
              onTestAlarm={() => undefined}
            />
          ) : panel === 'editor' ? (
            <Editor onClose={back} />
          ) : (
            <SyncScreen onClose={back} />
          )}
        </div>
      )}
    </>
  );
}

function Main({ settings, preview = false }: { settings: Settings; preview?: boolean }) {
  const lang = settings.uiLang;
  const syncState = useSync();
  const categories = useLiveQuery(() => db.categories.orderBy('position').toArray(), []);
  const items = useLiveQuery(() => db.items.toArray(), []);
  const options = useLiveQuery(() => db.options.toArray(), []);
  const usage = useLiveQuery(() => db.usage.where('at').above(Date.now() - 30 * DAY).toArray(), []);

  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);
  const top = stack[stack.length - 1];
  const [queue, setQueue] = useState<{ id: string; text: string }[]>([]);
  const [spoken, setSpoken] = useState<{ text: string; at: number } | null>(null);
  const [alarmOn, setAlarmOn] = useState(false);
  const [gate, setGate] = useState(false);
  const [panel, setPanel] = useState<null | 'settings' | 'editor' | 'sync'>(null);
  const urls = useMediaUrls();
  const [likelyIds, setLikelyIds] = useState<string[]>([]);
  const [homeVisit, setHomeVisit] = useState(0);
  /** What he has typed and not yet cleared; kept when he leaves the keyboard. */
  const [draft, setDraft] = useState('');

  const usageRef = useRef(usage);
  usageRef.current = usage;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => watchWakeLock(), []);

  // The 'Likely now' row is frozen while the person is using it, and refreshed when Home is reached again.
  // Wait for the history too: ranking with an empty history would show the starter order until the next visit.
  const itemsLoaded = items !== undefined && usage !== undefined;
  useEffect(() => {
    if (top.name !== 'home' || !itemsRef.current) return;
    const pool = itemsRef.current.filter((i) => i.kind !== 'word');
    setLikelyIds(rankLikely(pool, usageRef.current ?? [], Date.now(), STARTER_ORDER, settings.likelyCount, STARTER_FOLLOWUPS));
  }, [homeVisit, itemsLoaded, settings.likelyCount, top.name]);

  useEffect(() => {
    if (!spoken) return;
    const id = window.setTimeout(() => setSpoken((s) => (s === spoken ? null : s)), 9000);
    return () => window.clearTimeout(id);
  }, [spoken]);

  const push = useCallback((s: Screen) => setStack((st) => [...st, s]), []);
  const pop = useCallback(
    () =>
      setStack((st) => {
        if (st.length <= 1) return st;
        if (st.length === 2) setHomeVisit((n) => n + 1);
        return st.slice(0, -1);
      }),
    [],
  );

  const say = useCallback(
    async (text: string, recording: string | undefined, log: { itemId: string; optionId?: string }) => {
      setSpoken({ text, at: Date.now() });
      void logUsage(log.itemId, log.optionId);
      await announce(settings.attentionChime);
      if (recording && (await playRecording(recording, settings.recordingBoost))) return;
      speak(text, lang, { rate: settings.speechRate });
    },
    [lang, settings.speechRate, settings.attentionChime, settings.recordingBoost],
  );

  const activateItem = useCallback(
    (item: Item) => {
      if (item.kind === 'choice') {
        push({ name: 'choice', id: item.id });
      } else if (item.kind === 'word') {
        setQueue((q) => [...q, { id: `${item.id}:${q.length}`, text: item.speak[lang] }]);
      } else {
        void say(item.speak[lang], item.audio[lang], { itemId: item.id });
      }
    },
    [lang, push, say],
  );

  const nav = settings.navSingleTap ? { single: true, lockoutMs: NAV_LOCKOUT_MS } : { lockoutMs: NAV_LOCKOUT_MS };

  const itemTile = useCallback(
    (item: Item, color: string): TileSpec => ({
      id: item.id,
      label: item.labels[lang],
      alt: settings.showSecondLabel ? item.labels[other(lang)] : undefined,
      emoji: item.emoji,
      color,
      imageUrl: item.mediaId ? urls.get(item.mediaId) : undefined,
      confirm: item.kind === 'choice' || item.kind === 'word' ? { lockoutMs: NAV_LOCKOUT_MS } : undefined,
      onActivate: () => activateItem(item),
    }),
    [activateItem, lang, settings.showSecondLabel, urls],
  );

  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    categories?.forEach((c) => m.set(c.id, c.color));
    return m;
  }, [categories]);

  /** Everything he can already say: feeds the keyboard's suggestions. */
  const phrases = useMemo<Phrase[]>(() => {
    if (!items || !options) return [];
    const now = Date.now();
    const uses = new Map<string, number>();
    const last = new Map<string, number>();
    for (const u of usage ?? []) {
      if (u.at < now - 14 * DAY) continue;
      const k = u.optionId ?? u.itemId;
      uses.set(k, (uses.get(k) ?? 0) + 1);
      last.set(k, Math.max(last.get(k) ?? 0, u.at));
    }
    const list: Phrase[] = [];
    for (const i of items) {
      const text = i.speak[lang];
      if (text) list.push({ text, uses: uses.get(i.id) ?? 0, lastAt: last.get(i.id) ?? now, typed: false });
    }
    for (const o of options) {
      const text = o.speak[lang];
      if (text) list.push({ text, uses: uses.get(o.id) ?? 0, lastAt: last.get(o.id) ?? now, typed: false });
    }
    return list;
  }, [items, options, usage, lang]);

  const startHelp = () => {
    cancelSpeech();
    startAlarm(lang, settings.speechRate);
    setAlarmOn(true);
    // The loud alarm on this phone never waits for the internet. Alerting the family runs alongside it.
    if (!preview) sync.startHelp();
  };
  const endHelp = () => {
    stopAlarm();
    setAlarmOn(false);
    sync.stopHelp();
  };

  const toggleLanguage = () => {
    const next = other(lang);
    void saveSettings({ uiLang: next });
    setQueue([]);
    speak(LANGUAGE_NAMES[next].native, next, { rate: settings.speechRate });
  };

  if (!categories || !items || !options) return <div className="boot" />;

  const helpTile: TileSpec = {
    id: 'help',
    label: t(lang, 'help.label'),
    icon: 'help',
    color: '#b3261e',
    tone: 'danger',
    variant: 'help',
    confirm:
      settings.helpConfirm === 'single'
        ? { single: true, bypassLockout: true }
        : { windowMs: Math.max(settings.doubleWindowMs, 2500), bypassLockout: true },
    onActivate: startHelp,
  };
  const langTile: TileSpec = {
    id: 'lang',
    label: LANGUAGE_NAMES[lang].native,
    alt: LANGUAGE_NAMES[other(lang)].native,
    color: '#263238',
    tone: 'neutral',
    variant: 'nav',
    confirm: nav,
    onActivate: toggleLanguage,
  };

  // Body of the current screen.
  let body: ReactElement;
  if (top.name === 'home') {
    const counts = new Map<string, number>();
    items.forEach((i) => !i.hidden && counts.set(i.categoryId, (counts.get(i.categoryId) ?? 0) + 1));
    const catTiles: TileSpec[] = categories
      .filter((c) => !c.hidden && (counts.get(c.id) ?? 0) > 0)
      .map((c) => ({
        id: `cat:${c.id}`,
        label: c.names[lang],
        alt: settings.showSecondLabel ? c.names[other(lang)] : undefined,
        icon: CATEGORY_ICON[c.id],
        emoji: CATEGORY_ICON[c.id] ? undefined : c.emoji,
        color: c.color,
        confirm: { lockoutMs: NAV_LOCKOUT_MS },
        onActivate: () => push({ name: 'category', id: c.id }),
      }));
    const likely = likelyIds
      .map((id) => items.find((i) => i.id === id))
      .filter((i): i is Item => !!i)
      .map((i) => itemTile({ ...i }, colorOf.get(i.categoryId) ?? '#455a64'));
    body = (
      <>
        {settings.likelyCount > 0 && likely.length > 0 ? (
          <div className="likely" style={{ gridTemplateColumns: `repeat(${likely.length}, 1fr)` }}>
            {likely.map((spec) => (
              <Tile key={spec.id} spec={spec} uiLang={lang} armSound={settings.armSound} />
            ))}
          </div>
        ) : null}
        <Grid
          tiles={catTiles}
          cols={settings.cols}
          rows={settings.rows}
          uiLang={lang}
          armSound={settings.armSound}
          navSingleTap={settings.navSingleTap}
          resetKey={`home:${homeVisit}`}
        />
      </>
    );
  } else if (top.name === 'keyboard') {
    body = <Keyboard settings={settings} lang={lang} phrases={phrases} text={draft} onText={setDraft} onBack={pop} />;
  } else if (top.name === 'category') {
    const color = colorOf.get(top.id) ?? '#455a64';
    const list = items
      .filter((i) => i.categoryId === top.id && !i.hidden)
      .sort((a, b) => a.position - b.position)
      .map((i) => itemTile(i, color));
    body = (
      <Grid
        tiles={list}
        cols={settings.cols}
        rows={settings.rows}
        uiLang={lang}
        armSound={settings.armSound}
        navSingleTap={settings.navSingleTap}
        onBack={pop}
        resetKey={`cat:${top.id}`}
      />
    );
  } else {
    const parent = items.find((i) => i.id === top.id);
    const color = colorOf.get(parent?.categoryId ?? '') ?? '#6d4c41';
    const mine = options.filter((o) => o.itemId === top.id);
    const sorted = sortOptionsByUse(mine, (usage ?? []).filter((u) => u.itemId === top.id), Date.now());
    const list: TileSpec[] = sorted.map((o) => ({
      id: o.id,
      label: o.labels[lang],
      alt: settings.showSecondLabel ? o.labels[other(lang)] : undefined,
      imageUrl: o.mediaId ? urls.get(o.mediaId) : undefined,
      swatch: o.swatch,
      emoji: o.swatch ? undefined : parent?.emoji,
      color,
      onActivate: () => void say(o.speak[lang], o.audio[lang], { itemId: top.id, optionId: o.id }),
    }));
    body = (
      <Grid
        tiles={list}
        cols={settings.cols}
        rows={settings.rows}
        uiLang={lang}
        armSound={settings.armSound}
        navSingleTap={settings.navSingleTap}
        onBack={pop}
        resetKey={`choice:${top.id}`}
      />
    );
  }

  const idleKey = settings.confirmMode === 'double' ? 'strip.idle' : settings.confirmMode === 'hold' ? 'strip.idleHold' : 'strip.idleSingle';
  const queueText = queue.map((q) => q.text).join(' ');

  const speakQueue = () => {
    if (!queueText) return;
    setSpoken({ text: queueText, at: Date.now() });
    speak(queueText, lang, { rate: settings.speechRate });
    buzz(30);
  };

  const stripTiles: TileSpec[] = [
    { id: 'strip:speak', label: t(lang, 'strip.speak'), icon: 'speak', color: '#0f6b73', tone: 'accent', variant: 'action', onActivate: speakQueue },
    { id: 'strip:undo', label: t(lang, 'strip.undo'), icon: 'undo', color: '#455a64', tone: 'neutral', variant: 'action', confirm: nav, onActivate: () => setQueue((q) => q.slice(0, -1)) },
    { id: 'strip:clear', label: t(lang, 'strip.clear'), icon: 'clear', color: '#b3261e', variant: 'action', confirm: nav, onActivate: () => setQueue([]) },
  ];

  const showType = settings.keyboardEnabled && top.name !== 'keyboard';
  const typeTile: TileSpec = {
    id: 'type',
    label: t(lang, 'kb.type'),
    icon: 'keyboard',
    color: '#00695c',
    tone: 'neutral',
    variant: 'nav',
    confirm: nav,
    onActivate: () => push({ name: 'keyboard' }),
  };
  const scanning = settings.scanMode === 'auto' && !alarmOn && !gate && !panel;

  return (
    <div className="app">
      <div className="topbar" style={{ gridTemplateColumns: showType ? '1.7fr 1.1fr 1fr' : undefined }}>
        <Tile spec={helpTile} uiLang={lang} armSound={settings.armSound} />
        {showType ? <Tile spec={typeTile} uiLang={lang} armSound={settings.armSound} /> : null}
        <Tile spec={langTile} uiLang={lang} armSound={settings.armSound} />
      </div>

      {top.name !== 'keyboard' && (
      <div className={`strip${queue.length ? ' building' : ''}`}>
        <div className={`strip-text${spoken && !queue.length ? ' spoken' : ''}`} lang={lang}>
          {queue.length ? queueText : spoken ? spoken.text : t(lang, idleKey)}
        </div>
        {queue.length ? (
          <div className="strip-actions">
            {stripTiles.map((s) => (
              <Tile key={s.id} spec={s} uiLang={lang} armSound={settings.armSound} />
            ))}
          </div>
        ) : null}
      </div>
      )}

      {body}

      <footer className="footer">
        <span className="footer-name">{t(lang, 'app.name')}</span>
        <HoldButton ms={3000} onDone={() => setGate(true)} className="gear" ariaLabel="Settings">
          <Icon name="settings" size={18} />
          <span className="gear-hint">{t(lang, 'footer.hold')}</span>
        </HoldButton>
      </footer>

      {gate && (
        <PinPad
          lang={lang}
          storedHash={settings.pinHash}
          onCancel={() => setGate(false)}
          onSuccess={() => {
            setGate(false);
            setPanel('settings');
          }}
        />
      )}

      {panel && (
        <div className="overlay settings-wrap">
          {panel === 'settings' ? (
            <SettingsScreen
              settings={settings}
              onClose={() => setPanel(null)}
              onOpenEditor={() => setPanel('editor')}
              onOpenSync={() => setPanel('sync')}
              onRunVoiceCheck={() => {
                setPanel(null);
                void saveSettings({ setupDone: false });
              }}
              onTestAlarm={() => setAlarmOn(true)}
            />
          ) : panel === 'sync' ? (
            <SyncScreen onClose={() => setPanel('settings')} />
          ) : (
            <Editor
              onClose={() => {
                setPanel('settings');
                setHomeVisit((n) => n + 1);
              }}
            />
          )}
        </div>
      )}

      <Scanner enabled={scanning} intervalMs={settings.scanMs} sound={settings.armSound} />

      {alarmOn && <AlarmOverlay lang={lang} onStop={endHelp} help={syncState.help} />}
    </div>
  );
}
