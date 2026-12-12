import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, db, hashPin, saveSettings } from '../core/db';
import { isAlarmRunning, startAlarm } from '../core/alarm';
import { announce } from '../core/loudness';
import { listVoices, speak } from '../core/speak';
import { withTimeout, wipeThisPhone } from '../core/fresh';
import { clearTyped } from '../core/typed';
import type { BoostLevel, ConfirmMode, KeyboardSize, Lang, ScanMode, Settings as S, Theme } from '../core/types';
import { sync, useSync } from '../sync/instance';
import { TwoStep } from './editor/parts';
import { Icon, type IconName } from './icons';

interface Props {
  settings: S;
  onClose: () => void;
  onRunVoiceCheck: () => void;
  onTestAlarm: () => void;
  onOpenEditor: () => void;
  onOpenSync: () => void;
}

type PageId = 'phone' | 'touch' | 'voice' | 'keyboard' | 'scan' | 'help' | 'screen' | 'privacy' | 'about';

// ---------- Building blocks ----------

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="srow">
      <div className="slabel">
        <strong>{label}</strong>
        {hint ? <span className="muted">{hint}</span> : null}
      </div>
      <div className="sctl">{children}</div>
    </div>
  );
}

function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="srow inline">
      <div className="slabel">
        <strong>{label}</strong>
        {hint ? <span className="muted">{hint}</span> : null}
      </div>
      <button type="button" role="switch" aria-checked={value} aria-label={label} className="switch" onClick={() => onChange(!value)} />
    </div>
  );
}

function Slider(props: { value: number; min: number; max: number; step: number; unit: string; label: string; onChange: (v: number) => void }) {
  return (
    <div className="slider">
      <input
        type="range"
        aria-label={props.label}
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <span className="sval">
        {props.value}
        {props.unit}
      </span>
    </div>
  );
}

function Seg<T extends string | number | boolean>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === props.value} className={`segbtn${o.value === props.value ? ' on' : ''}`} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="list-card">{children}</div>;
}

function NavRow({ icon, title, summary, onClick }: { icon: IconName; title: string; summary: string; onClick: () => void }) {
  return (
    <button type="button" className="nav-row" onClick={onClick}>
      <span className="nav-ic">
        <Icon name={icon} size={22} />
      </span>
      <span className="nav-text">
        <strong>{title}</strong>
        <span className="muted">{summary}</span>
      </span>
      <Icon name="chevron" size={20} className="nav-chevron" />
    </button>
  );
}

const SAMPLE: Record<Lang, string> = {
  en: 'This is Awaaz. Can you hear me clearly?',
  hi: 'यह आवाज़ है। क्या आप मुझे साफ़ सुन पा रहे हैं?',
};

const MODE_NAME: Record<ConfirmMode, string> = { double: 'Double-tap', hold: 'Hold', single: 'Single tap' };
const THEME_NAME: Record<Theme, string> = { dark: 'Dark', light: 'Light', auto: 'Automatic' };

// ---------- Screen ----------

export function SettingsScreen({ settings, onClose, onRunVoiceCheck, onTestAlarm, onOpenEditor, onOpenSync }: Props) {
  const sync = useSync();
  const family = settings.deviceMode === 'family';
  const [page, setPage] = useState<PageId | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<S>) => void saveSettings(patch);

  // Every new page starts at the top.
  useEffect(() => {
    root.current?.parentElement?.scrollTo?.(0, 0);
  }, [page]);

  const syncSummary = sync.phase === 'ready' ? `Connected to “${sync.household?.name}”` : 'Not connected';

  const titles: Record<PageId, string> = {
    phone: 'This phone and family',
    touch: 'Touch and confirming',
    voice: 'Voice and sound',
    keyboard: 'Keyboard',
    scan: 'Switch scanning',
    help: 'HELP and alarm',
    screen: 'Screen and theme',
    privacy: 'Privacy and PIN',
    about: 'About Awaaz',
  };

  return (
    <div className="settings" ref={root}>
      <header className="settings-head">
        {page ? (
          <button type="button" className="icon-btn" onClick={() => setPage(null)} aria-label="Back to Settings">
            <Icon name="back" size={24} />
          </button>
        ) : null}
        <h1>{page ? titles[page] : 'Settings'}</h1>
        <button type="button" className={page ? 'btn' : 'btn primary'} onClick={onClose}>
          Close
        </button>
      </header>

      {!page && (
        <>
          <p className="lede">Changes save by themselves. Pick a topic.</p>

          <h2 className="group-title">Set up</h2>
          <Card>
            <NavRow icon="phone" title="This phone and family" summary={`${family ? 'Family phone' : 'Patient phone'} · ${syncSummary}`} onClick={() => setPage('phone')} />
            <NavRow icon="edit" title="Tiles and words" summary="Add words, photos and family voices" onClick={onOpenEditor} />
          </Card>

          <h2 className="group-title">How it works</h2>
          <Card>
            {!family && (
              <NavRow
                icon="touch"
                title="Touch and confirming"
                summary={`${MODE_NAME[settings.confirmMode]}${settings.confirmMode === 'double' ? ` · ${settings.doubleWindowMs / 1000} s between taps` : settings.confirmMode === 'hold' ? ` · ${settings.holdMs / 1000} s` : ''}`}
                onClick={() => setPage('touch')}
              />
            )}
            <NavRow
              icon="voice"
              title="Voice and sound"
              summary={`${settings.uiLang === 'hi' ? 'हिन्दी' : 'English'} · speed ${settings.speechRate}×${settings.recordingBoost === 'off' ? '' : ' · louder'}`}
              onClick={() => setPage('voice')}
            />
            {!family && (
              <>
                <NavRow icon="keyboard" title="Keyboard" summary={settings.keyboardEnabled ? `On · ${settings.keyboardSize} keys` : 'Off'} onClick={() => setPage('keyboard')} />
                <NavRow icon="scan" title="Switch scanning" summary={settings.scanMode === 'auto' ? `On · ${settings.scanMs / 1000} s per tile` : 'Off'} onClick={() => setPage('scan')} />
                <NavRow icon="help" title="HELP and alarm" summary={settings.helpConfirm === 'single' ? 'HELP: single tap' : 'HELP: same as tiles'} onClick={() => setPage('help')} />
              </>
            )}
          </Card>

          <h2 className="group-title">Look and privacy</h2>
          <Card>
            <NavRow
              icon="screen"
              title="Screen and theme"
              summary={family ? THEME_NAME[settings.theme] : `${THEME_NAME[settings.theme]} · ${settings.cols} × ${settings.rows} tiles`}
              onClick={() => setPage('screen')}
            />
            <NavRow icon="lock" title="Privacy and PIN" summary={settings.pinHash ? 'Your own PIN' : 'Standard PIN (1234)'} onClick={() => setPage('privacy')} />
            <NavRow icon="info" title="About Awaaz" summary={`Version ${__APP_VERSION__}`} onClick={() => setPage('about')} />
          </Card>
        </>
      )}

      {page === 'phone' && <PhonePage family={family} set={set} syncSummary={syncSummary} pending={sync.pending} onOpenSync={onOpenSync} />}
      {page === 'touch' && <TouchPage settings={settings} set={set} />}
      {page === 'voice' && <VoicePage settings={settings} set={set} onRunVoiceCheck={onRunVoiceCheck} />}
      {page === 'keyboard' && <KeyboardPage settings={settings} set={set} />}
      {page === 'scan' && <ScanPage settings={settings} set={set} />}
      {page === 'help' && <HelpPage settings={settings} set={set} onTestAlarm={onTestAlarm} />}
      {page === 'screen' && <ScreenPage settings={settings} family={family} set={set} />}
      {page === 'privacy' && <PrivacyPage />}
      {page === 'about' && <AboutPage />}
    </div>
  );
}

interface PageProps {
  settings: S;
  set: (patch: Partial<S>) => void;
}

// ---------- Pages ----------

function PhonePage({ family, set, syncSummary, pending, onOpenSync }: Pick<PageProps, 'set'> & { family: boolean; syncSummary: string; pending: number; onOpenSync: () => void }) {
  return (
    <>
      <p className="lede">Tell the app who is using this phone, and connect the family phones so they share words and get HELP alerts.</p>
      <Card>
        <Row
          label="Who uses this phone"
          hint={family ? 'A family phone gets HELP alerts and can change the tiles. The big patient screen is only a preview here.' : 'A patient phone shows the big tiles. Choose Family only on a relative’s own phone.'}
        >
          <Seg<'patient' | 'family'>
            label="Who uses this phone"
            value={family ? 'family' : 'patient'}
            options={[
              { value: 'patient', label: 'Patient' },
              { value: 'family', label: 'Family' },
            ]}
            onChange={(v) => set({ deviceMode: v })}
          />
        </Row>
        <Row label="Family and sync" hint={`${syncSummary}${pending ? ` · ${pending} waiting to send` : ''}. Optional: it shares words, photos and voices, and sends HELP alerts.`}>
          <button type="button" className="btn primary" onClick={onOpenSync}>
            Open family and sync
          </button>
        </Row>
      </Card>
    </>
  );
}

function TouchPage({ settings, set }: PageProps) {
  const modeHint: Record<ConfirmMode, string> = {
    double: 'Tap the same tile twice, close together. Best against accidental touches.',
    hold: 'Press and keep the finger down until the ring fills.',
    single: 'One tap speaks. For testing only: accidents are likely.',
  };
  return (
    <>
      <p className="lede">How firmly the app must be told before a tile speaks. Most people never need to change these.</p>
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() =>
            set({
              confirmMode: DEFAULT_SETTINGS.confirmMode,
              doubleWindowMs: DEFAULT_SETTINGS.doubleWindowMs,
              holdMs: DEFAULT_SETTINGS.holdMs,
              lockoutMs: DEFAULT_SETTINGS.lockoutMs,
              navSingleTap: DEFAULT_SETTINGS.navSingleTap,
              armSound: DEFAULT_SETTINGS.armSound,
            })
          }
        >
          Use recommended settings
        </button>
      </div>
      <div style={{ height: 14 }} />
      <Card>
        <Row label="How to press a tile" hint={modeHint[settings.confirmMode]}>
          <Seg<ConfirmMode>
            label="How to press a tile"
            value={settings.confirmMode}
            options={[
              { value: 'double', label: 'Double-tap' },
              { value: 'hold', label: 'Hold' },
              { value: 'single', label: 'Single tap' },
            ]}
            onChange={(v) => set({ confirmMode: v })}
          />
        </Row>
        {settings.confirmMode === 'double' && (
          <Row label="Time between the two taps" hint="Longer gives more time. The recommended time is 1.5 seconds.">
            <Slider label="Time between the two taps" value={settings.doubleWindowMs / 1000} min={0.5} max={4} step={0.1} unit=" s" onChange={(v) => set({ doubleWindowMs: Math.round(v * 1000) })} />
          </Row>
        )}
        {settings.confirmMode === 'hold' && (
          <Row label="How long to hold" hint="The recommended time is 0.7 seconds.">
            <Slider label="How long to hold" value={settings.holdMs / 1000} min={0.3} max={2} step={0.1} unit=" s" onChange={(v) => set({ holdMs: Math.round(v * 1000) })} />
          </Row>
        )}
        <Row label="Pause after a tile speaks" hint="Touches are ignored for this long, so the same tile does not speak twice by accident.">
          <Slider label="Pause after a tile speaks" value={settings.lockoutMs / 1000} min={0.5} max={3} step={0.1} unit=" s" onChange={(v) => set({ lockoutMs: Math.round(v * 1000) })} />
        </Row>
        <Row label="Back and More tiles" hint="These only change the page, so one tap is usually easier.">
          <Seg<boolean>
            label="Back and More tiles"
            value={settings.navSingleTap}
            options={[
              { value: false, label: 'Same as tiles' },
              { value: true, label: 'Single tap' },
            ]}
            onChange={(v) => set({ navSingleTap: v })}
          />
        </Row>
        <ToggleRow label="Beep on the first tap" hint="A soft sound that says the first tap was seen." value={settings.armSound} onChange={(v) => set({ armSound: v })} />
      </Card>
    </>
  );
}

function VoicePage({ settings, set, onRunVoiceCheck }: PageProps & { onRunVoiceCheck: () => void }) {
  const voices = listVoices();
  const hiVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('hi'));
  const soundCheck = async () => {
    await announce(true);
    speak(SAMPLE[settings.uiLang], settings.uiLang, { rate: settings.speechRate });
  };
  return (
    <>
      <p className="lede">The language, the speed, and how loud the voice is.</p>
      <Card>
        <Row label="Language to speak">
          <Seg<Lang>
            label="Language to speak"
            value={settings.uiLang}
            options={[
              { value: 'hi', label: 'हिन्दी' },
              { value: 'en', label: 'English' },
            ]}
            onChange={(v) => set({ uiLang: v })}
          />
        </Row>
        <ToggleRow label="Show both languages on tiles" hint="A small second label under each tile." value={settings.showSecondLabel} onChange={(v) => set({ showSecondLabel: v })} />
        <Row label="Speaking speed" hint="Slower is easier to follow.">
          <Slider label="Speaking speed" value={settings.speechRate} min={0.5} max={1.3} step={0.05} unit="×" onChange={(v) => set({ speechRate: v })} />
        </Row>
      </Card>

      <h2 className="group-title">Loudness</h2>
      <Card>
        <Row label="Family recordings" hint="Lifts quiet recordings so they carry across the room. It never distorts.">
          <Seg<BoostLevel>
            label="Family recordings"
            value={settings.recordingBoost}
            options={[
              { value: 'off', label: 'Normal' },
              { value: 'louder', label: 'Louder' },
              { value: 'loudest', label: 'Loudest' },
            ]}
            onChange={(v) => set({ recordingBoost: v })}
          />
        </Row>
        <ToggleRow label="Chime before speaking" hint="A short two-note chime so people nearby look up. It adds half a second." value={settings.attentionChime} onChange={(v) => set({ attentionChime: v })} />
        <Row label="Sound check" hint="Plays the chime and a sentence. Press the phone’s volume-up button while it plays until it is loud enough.">
          <button type="button" className="btn primary" onClick={() => void soundCheck()}>
            <Icon name="speak" size={20} />
            Play sound check
          </button>
        </Row>
      </Card>
      <p className="note">
        The phone’s own voice cannot be made louder than the phone’s media volume. That is a rule of the phone, not of this app. Keep the media volume up (and the phone out of silent mode). Recorded family voices are lifted by the setting above. The HELP alarm uses a siren the app makes itself, which is why it is always so loud.
      </p>

      <h2 className="group-title">Voices on this phone</h2>
      <Card>
        <Row label="Hear a voice" hint={`${voices.length} voices on this phone, ${hiVoices.length} Hindi.`}>
          <div className="row">
            <button type="button" className="btn" onClick={() => speak('Hello. This is Awaaz speaking.', 'en', { rate: settings.speechRate })}>
              <Icon name="play" size={18} />
              English
            </button>
            <button type="button" className="btn" onClick={() => speak('नमस्ते, मैं आवाज़ हूँ।', 'hi', { rate: settings.speechRate })}>
              <Icon name="play" size={18} />
              हिन्दी
            </button>
          </div>
        </Row>
        <Row label="Voice set-up" hint="Check that English and Hindi voices are installed.">
          <button type="button" className="btn" onClick={onRunVoiceCheck}>
            Run voice check
          </button>
        </Row>
      </Card>
    </>
  );
}

function KeyboardPage({ settings, set }: PageProps) {
  return (
    <>
      <p className="lede">A big-key keyboard in English and Hindi, for words that are not on a tile.</p>
      <Card>
        <ToggleRow label="Show the Type tile" hint="Adds a Type tile to the home screen." value={settings.keyboardEnabled} onChange={(v) => set({ keyboardEnabled: v })} />
        {settings.keyboardEnabled && (
          <>
            <Row label="Key size" hint="Large keys are easier to hit but need more pages.">
              <Seg<KeyboardSize>
                label="Key size"
                value={settings.keyboardSize}
                options={[
                  { value: 'large', label: 'Large' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'small', label: 'Small' },
                ]}
                onChange={(v) => set({ keyboardSize: v })}
              />
            </Row>
            <Row label="How to press a key" hint="One tap is much faster for typing, and a mistake is easy to undo.">
              <Seg<'single' | 'same'>
                label="How to press a key"
                value={settings.keyboardConfirm}
                options={[
                  { value: 'single', label: 'Single tap' },
                  { value: 'same', label: 'Same as tiles' },
                ]}
                onChange={(v) => set({ keyboardConfirm: v })}
              />
            </Row>
            <ToggleRow
              label="Word suggestions"
              hint="Three keys above the letters. They learn from the tiles and from what is typed, on this phone only."
              value={settings.predictions}
              onChange={(v) => set({ predictions: v })}
            />
          </>
        )}
      </Card>
    </>
  );
}

function ScanPage({ settings, set }: PageProps) {
  const on = settings.scanMode === 'auto';
  return (
    <>
      <p className="lede">For when pressing a tile becomes too hard. A highlight moves over the tiles by itself, and one tap anywhere on the screen picks the lit one.</p>
      <Card>
        <ToggleRow label="Scanning" hint="On the keyboard it moves row by row." value={on} onChange={(v) => set({ scanMode: (v ? 'auto' : 'off') as ScanMode })} />
        {on && (
          <Row label="Scan speed" hint="How long the highlight stays on each tile. Slower is easier.">
            <Slider label="Scan speed" value={settings.scanMs / 1000} min={0.6} max={4} step={0.1} unit=" s" onChange={(v) => set({ scanMs: Math.round(v * 1000) })} />
          </Row>
        )}
      </Card>
    </>
  );
}

function HelpPage({ settings, set, onTestAlarm }: PageProps & { onTestAlarm: () => void }) {
  return (
    <>
      <p className="lede">The red HELP tile sounds a siren, speaks a request, and alerts the family phones. Keep a physical call bell as the main alarm.</p>
      <Card>
        <Row label="How to press HELP" hint="‘Same as tiles’ uses the touch setting, with a longer window. ‘Single tap’ is the quickest.">
          <Seg<'same' | 'single'>
            label="How to press HELP"
            value={settings.helpConfirm}
            options={[
              { value: 'same', label: 'Same as tiles' },
              { value: 'single', label: 'Single tap' },
            ]}
            onChange={(v) => set({ helpConfirm: v })}
          />
        </Row>
        <Row label="Test the alarm" hint="Sounds the siren on this phone only. Hold ‘I am here’ for two seconds to stop it.">
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (!isAlarmRunning()) startAlarm(settings.uiLang, settings.speechRate);
              onTestAlarm();
            }}
          >
            <Icon name="bell" size={20} />
            Test alarm
          </button>
        </Row>
      </Card>
    </>
  );
}

function ScreenPage({ settings, family, set }: PageProps & { family: boolean }) {
  return (
    <>
      <p className="lede">Colours and how many tiles fit on the screen.</p>
      <Card>
        <Row label="Theme" hint="Automatic follows the phone’s own light or dark setting.">
          <Seg<Theme>
            label="Theme"
            value={settings.theme}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
              { value: 'auto', label: 'Automatic' },
            ]}
            onChange={(v) => set({ theme: v })}
          />
        </Row>
        {!family && (
          <>
            <Row label="Tiles across" hint="Fewer, bigger tiles are easier to hit.">
              <Seg<number> label="Tiles across" value={settings.cols} options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => set({ cols: v })} />
            </Row>
            <Row label="Tiles down">
              <Seg<number> label="Tiles down" value={settings.rows} options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => set({ rows: v })} />
            </Row>
            <Row label="‘Likely now’ tiles" hint="The row at the top of Home, with what is most likely to be needed. Choose 0 to hide it.">
              <Seg<number> label="Likely now tiles" value={settings.likelyCount} options={[0, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => set({ likelyCount: v })} />
            </Row>
          </>
        )}
      </Card>
    </>
  );
}

function PrivacyPage() {
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [freshBusy, setFreshBusy] = useState(false);

  const savePin = async () => {
    if (!/^\d{4,8}$/.test(newPin)) {
      setPinMsg('Use 4 to 8 digits.');
      return;
    }
    await saveSettings({ pinHash: await hashPin(newPin) });
    setNewPin('');
    setPinMsg('PIN changed.');
  };
  const clearHistory = async () => {
    await db.usage.clear();
    await clearTyped();
    setMsg('History cleared. The Likely-now row and the keyboard suggestions start again.');
  };

  const startFresh = async () => {
    setFreshBusy(true);
    // Best effort and quick: stop alerts for this phone and sign out, then wipe whatever happens.
    await withTimeout(sync.disablePush().catch(() => undefined), 4000);
    await withTimeout(sync.disconnect().catch(() => undefined), 4000);
    await wipeThisPhone();
    window.location.replace(import.meta.env.BASE_URL);
  };

  return (
    <>
      <p className="lede">The PIN keeps Settings from opening by accident. Everything the app learns stays on this phone.</p>
      <Card>
        <Row label="Change PIN" hint="4 to 8 digits. It is not strong security: it only stops accidental opening.">
          <div className="row">
            <input
              className="input"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              placeholder="New PIN"
              aria-label="New PIN"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
            />
            <button type="button" className="btn" onClick={() => void savePin()}>
              Save PIN
            </button>
          </div>
          {pinMsg ? <span className="muted">{pinMsg}</span> : null}
        </Row>
        <Row label="Usage history" hint="Used to order the ‘Likely now’ row and to suggest sentences typed before. It never leaves this phone.">
          <button type="button" className="btn" onClick={() => void clearHistory()}>
            Clear history
          </button>
          {msg ? <span className="ok">{msg}</span> : null}
        </Row>
      </Card>
      <Card>
        <Row
          label="Start fresh on this phone"
          hint="Erases everything on this phone and goes back to the first screen: all words, photos, recordings, settings, the PIN, history and the family link. Other phones and the server are not changed."
        >
          {freshBusy ? (
            <span className="muted">Erasing…</span>
          ) : (
            <TwoStep label="Erase everything on this phone" confirmLabel="Tap again to erase" className="btn danger" onConfirm={() => void startFresh()} />
          )}
        </Row>
      </Card>
    </>
  );
}

function AboutPage() {
  return (
    <>
      <p className="lede">Awaaz {__APP_VERSION__}. Free and open source (GPL-3.0). It has no accounts, no adverts and no tracking.</p>
      <div className="note warn">A web app cannot place phone calls. Keep a physical call bell or a phone call as the main way to reach someone in an emergency.</div>
      <p className="muted" style={{ marginTop: 14 }}>
        Typeface: Atkinson Hyperlegible Next (Braille Institute) and Anek Devanagari, both under the SIL Open Font Licence. Icons: Lucide (ISC licence).
      </p>
    </>
  );
}
