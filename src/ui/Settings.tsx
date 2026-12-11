import { useState, type ReactNode } from 'react';
import { db, hashPin, saveSettings } from '../core/db';
import { isAlarmRunning, startAlarm } from '../core/alarm';
import { listVoices, speak } from '../core/speak';
import { clearTyped } from '../core/typed';
import type { ConfirmMode, KeyboardSize, Lang, ScanMode, Settings as S } from '../core/types';
import { useSync } from '../sync/instance';

interface Props {
  settings: S;
  onClose: () => void;
  onRunVoiceCheck: () => void;
  onTestAlarm: () => void;
  onOpenEditor: () => void;
  onOpenSync: () => void;
}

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

function Slider(props: { value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <div className="slider">
      <input
        type="range"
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

function Seg<T extends string | number | boolean>(props: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {props.options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={`segbtn${o.value === props.value ? ' on' : ''}`}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsScreen({ settings, onClose, onRunVoiceCheck, onTestAlarm, onOpenEditor, onOpenSync }: Props) {
  const sync = useSync();
  const family = settings.deviceMode === 'family';
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [msg, setMsg] = useState('');
  const voices = listVoices();
  const hiVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('hi'));
  const set = (patch: Partial<S>) => void saveSettings(patch);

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

  const modeHint: Record<ConfirmMode, string> = {
    double: 'Two taps on the same tile, close together. Best against accidental touches.',
    hold: 'Press and keep the finger down until the ring fills.',
    single: 'One tap speaks. Use only for testing; accidents are likely.',
  };

  return (
    <div className="settings">
      <header className="settings-head">
        <h1>Settings</h1>
        <button type="button" className="btn primary" onClick={onClose}>
          Close
        </button>
      </header>

      <h2>This phone</h2>
      <Row
        label="Who uses this phone"
        hint={family ? 'Family phones get alerts and can change tiles. The big patient screen is a preview.' : 'Patient phones show the big tiles. Change to Family only for a family member’s own phone.'}
      >
        <Seg<'patient' | 'family'>
          value={family ? 'family' : 'patient'}
          options={[
            { value: 'patient', label: 'Patient' },
            { value: 'family', label: 'Family' },
          ]}
          onChange={(v) => set({ deviceMode: v })}
        />
      </Row>
      <Row
        label="Family & sync"
        hint={
          sync.phase === 'ready'
            ? `Connected to “${sync.household?.name}”${sync.pending ? ` · ${sync.pending} waiting` : ''}`
            : 'Optional. Share words and photos between family phones and get HELP alerts.'
        }
      >
        <button type="button" className="btn primary" onClick={onOpenSync}>
          Open
        </button>
      </Row>

      <h2>Tiles and words</h2>
      <Row label="Edit tiles, photos and voices" hint="Add words, people and choices. Record family voices. Back up and restore.">
        <button type="button" className="btn primary" onClick={onOpenEditor}>
          ✏️ Open the editor
        </button>
      </Row>

      {!family && (
        <>
      <h2>Touch</h2>
      <Row label="How a tile is confirmed" hint={modeHint[settings.confirmMode]}>
        <Seg<ConfirmMode>
          value={settings.confirmMode}
          options={[
            { value: 'double', label: 'Double-tap' },
            { value: 'hold', label: 'Hold' },
            { value: 'single', label: 'Single tap' },
          ]}
          onChange={(v) => set({ confirmMode: v })}
        />
      </Row>
      <Row label="Double-tap window" hint="Time allowed between the two taps.">
        <Slider value={settings.doubleWindowMs / 1000} min={0.5} max={4} step={0.1} unit=" s" onChange={(v) => set({ doubleWindowMs: Math.round(v * 1000) })} />
      </Row>
      <Row label="Hold time" hint="How long to hold in Hold mode.">
        <Slider value={settings.holdMs / 1000} min={0.3} max={2} step={0.1} unit=" s" onChange={(v) => set({ holdMs: Math.round(v * 1000) })} />
      </Row>
      <Row label="Pause after speaking" hint="Touches are ignored for this long after a tile speaks.">
        <Slider value={settings.lockoutMs / 1000} min={0.5} max={3} step={0.1} unit=" s" onChange={(v) => set({ lockoutMs: Math.round(v * 1000) })} />
      </Row>
      <Row label="Back and More tiles" hint="One tap is easier. They only change the page.">
        <Seg<boolean>
          value={settings.navSingleTap}
          options={[
            { value: false, label: 'Same as tiles' },
            { value: true, label: 'Single tap' },
          ]}
          onChange={(v) => set({ navSingleTap: v })}
        />
      </Row>
      <Row label="Soft beep on first tap">
        <Seg<boolean>
          value={settings.armSound}
          options={[
            { value: true, label: 'On' },
            { value: false, label: 'Off' },
          ]}
          onChange={(v) => set({ armSound: v })}
        />
      </Row>

      <h2>Keyboard</h2>
      <Row label="Show the Type tile" hint="Opens a big-key keyboard in English and Hindi, with word suggestions.">
        <Seg<boolean>
          value={settings.keyboardEnabled}
          options={[
            { value: true, label: 'On' },
            { value: false, label: 'Off' },
          ]}
          onChange={(v) => set({ keyboardEnabled: v })}
        />
      </Row>
      <Row label="Key size" hint="Larger keys are easier to hit but need more pages.">
        <Seg<KeyboardSize>
          value={settings.keyboardSize}
          options={[
            { value: 'large', label: 'Large' },
            { value: 'medium', label: 'Medium' },
            { value: 'small', label: 'Small' },
          ]}
          onChange={(v) => set({ keyboardSize: v })}
        />
      </Row>
      <Row label="How a key is confirmed" hint="One tap is much faster for typing. Mistakes are easy to undo.">
        <Seg<'single' | 'same'>
          value={settings.keyboardConfirm}
          options={[
            { value: 'single', label: 'Single tap' },
            { value: 'same', label: 'Same as tiles' },
          ]}
          onChange={(v) => set({ keyboardConfirm: v })}
        />
      </Row>
      <Row label="Word suggestions" hint="Three keys above the letters. They learn from his own tiles and from what he types and speaks, on this phone only.">
        <Seg<boolean>
          value={settings.predictions}
          options={[
            { value: true, label: 'On' },
            { value: false, label: 'Off' },
          ]}
          onChange={(v) => set({ predictions: v })}
        />
      </Row>

      <h2>Switch scanning</h2>
      <Row
        label="Scanning"
        hint="For when tapping a tile becomes too hard. A highlight moves by itself over the tiles, and one tap anywhere on the screen picks the lit one. On the keyboard it goes row by row."
      >
        <Seg<ScanMode>
          value={settings.scanMode}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'auto', label: 'On' },
          ]}
          onChange={(v) => set({ scanMode: v })}
        />
      </Row>
      <Row label="Scan speed" hint="How long the highlight stays on each tile. Slower is easier.">
        <Slider value={settings.scanMs / 1000} min={0.6} max={4} step={0.1} unit=" s" onChange={(v) => set({ scanMs: Math.round(v * 1000) })} />
      </Row>

      <h2>HELP</h2>
      <Row label="HELP button" hint="'Same' uses the confirm mode above with a longer window.">
        <Seg<'same' | 'single'>
          value={settings.helpConfirm}
          options={[
            { value: 'same', label: 'Same as tiles' },
            { value: 'single', label: 'Single tap' },
          ]}
          onChange={(v) => set({ helpConfirm: v })}
        />
      </Row>
      <Row label="Test the alarm" hint="Sounds the siren. Hold 'I am here' to stop it.">
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (!isAlarmRunning()) startAlarm(settings.uiLang, settings.speechRate);
            onTestAlarm();
          }}
        >
          🔔 Test alarm
        </button>
      </Row>

      <h2>Screen</h2>
      <Row label="Tiles across" hint="Fewer, bigger tiles are easier to hit.">
        <Seg<number>
          value={settings.cols}
          options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
          onChange={(v) => set({ cols: v })}
        />
      </Row>
      <Row label="Tiles down">
        <Seg<number>
          value={settings.rows}
          options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
          onChange={(v) => set({ rows: v })}
        />
      </Row>
      <Row label="'Likely now' tiles" hint="The row at the top of Home. 0 hides it.">
        <Seg<number>
          value={settings.likelyCount}
          options={[0, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
          onChange={(v) => set({ likelyCount: v })}
        />
      </Row>
      <Row label="Theme">
        <Seg<'dark' | 'light'>
          value={settings.theme}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
          onChange={(v) => set({ theme: v })}
        />
      </Row>

        </>
      )}

      <h2>Language and voice</h2>
      <Row label="Speaking language">
        <Seg<Lang>
          value={settings.uiLang}
          options={[
            { value: 'hi', label: 'हिन्दी' },
            { value: 'en', label: 'English' },
          ]}
          onChange={(v) => set({ uiLang: v })}
        />
      </Row>
      <Row label="Show the other language too" hint="A small second label on each tile.">
        <Seg<boolean>
          value={settings.showSecondLabel}
          options={[
            { value: true, label: 'On' },
            { value: false, label: 'Off' },
          ]}
          onChange={(v) => set({ showSecondLabel: v })}
        />
      </Row>
      <Row label="Speaking speed">
        <Slider value={settings.speechRate} min={0.5} max={1.3} step={0.05} unit="×" onChange={(v) => set({ speechRate: v })} />
      </Row>
      <Row label="Test voices" hint={`${voices.length} voices on this phone, ${hiVoices.length} Hindi.`}>
        <div className="row">
          <button type="button" className="btn" onClick={() => speak('Hello. This is Awaaz speaking.', 'en', { rate: settings.speechRate })}>
            ▶ English
          </button>
          <button type="button" className="btn" onClick={() => speak('नमस्ते, मैं आवाज़ हूँ।', 'hi', { rate: settings.speechRate })}>
            ▶ हिन्दी
          </button>
        </div>
      </Row>
      <Row label="Voice set-up" hint="Run the voice check again.">
        <button type="button" className="btn" onClick={onRunVoiceCheck}>
          Run voice check
        </button>
      </Row>

      <h2>Safety</h2>
      <Row label="Change PIN" hint="Protects Settings from accidental opening. It is not strong security.">
        <div className="row">
          <input
            className="input"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={8}
            placeholder="New PIN"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
          />
          <button type="button" className="btn" onClick={() => void savePin()}>
            Save
          </button>
        </div>
        {pinMsg ? <span className="muted">{pinMsg}</span> : null}
      </Row>
      <Row label="Usage history" hint="Stays on this phone. Orders the 'Likely now' row and remembers sentences typed on the keyboard.">
        <button type="button" className="btn" onClick={() => void clearHistory()}>
          Clear history
        </button>
      </Row>
      {msg ? <p className="ok">{msg}</p> : null}

      <h2>About</h2>
      <p className="muted">
        Awaaz {__APP_VERSION__} · free and open source (GPL-3.0). Everything stays on this phone. A web app cannot place phone
        calls: keep a physical call bell as the main alarm.
      </p>
    </div>
  );
}
