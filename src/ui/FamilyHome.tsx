import { useEffect, useRef, useState } from 'react';
import { buzz } from '../core/device';
import { sync, useSync } from '../sync/instance';
import { ago } from './SyncScreen';
import { Icon } from './icons';

interface Props {
  onEditor: () => void;
  onSync: () => void;
  onSettings: () => void;
  onPreview: () => void;
}

/** The home screen of a family member's phone. */
export function FamilyHome({ onEditor, onSync, onSettings, onPreview }: Props) {
  const s = useSync();
  const [, tick] = useState(0);
  const [err, setErr] = useState('');
  const seen = useRef(new Set<string>());

  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const incoming = sync.incoming();

  // A new call for help while the app is open: shake the phone.
  useEffect(() => {
    let fresh = false;
    for (const a of incoming) {
      if (!seen.current.has(a.id)) {
        seen.current.add(a.id);
        fresh = true;
      }
    }
    if (fresh) buzz([400, 150, 400, 150, 800]);
  });

  useEffect(() => {
    const base = 'Awaaz';
    document.title = incoming.some((a) => a.kind === 'help') ? '🚨 HELP · Awaaz' : base;
    return () => {
      document.title = base;
    };
  });

  const ack = async (id: string) => {
    setErr('');
    try {
      await sync.acknowledge(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send your answer.');
    }
  };

  const recent = s.alerts.filter((a) => !incoming.includes(a)).slice(0, 8);
  const connected = s.phase === 'ready';

  return (
    <div className="wizard family">
      <header className="settings-head">
        <h1>Awaaz · Family</h1>
      </header>

      {s.phase === 'loading' ? <p className="muted">Loading…</p> : null}

      {!connected && s.phase !== 'loading' ? (
        <section className="callout">
          <strong>This phone is not connected to your family yet.</strong>
          <span className="muted">Connect to get HELP alerts and share words and photos between phones.</span>
          <button type="button" className="btn primary" onClick={onSync}>
            Connect now
          </button>
        </section>
      ) : null}

      {connected ? (
        <p className={s.error ? 'warn' : 'muted'}>
          {s.household?.name} · {s.error ? s.error : s.pending ? `${s.pending} change${s.pending === 1 ? '' : 's'} waiting` : 'in step'}
          {s.push === 'on' ? ' · alerts on' : ''}
        </p>
      ) : null}

      {connected && s.push !== 'on' && s.push !== 'unsupported' && s.push !== 'no-key' ? (
        <section className="callout">
          <strong>Alerts are off on this phone.</strong>
          <span className="muted">Switch them on so you are told when someone presses HELP, even when Awaaz is closed.</span>
          <button type="button" className="btn primary" onClick={onSync}>
            Set up alerts
          </button>
        </section>
      ) : null}

      {err ? <p className="warn">{err}</p> : null}

      {incoming.map((a) => (
        <section key={a.id} className={`alert-card ${a.kind}`} role="alert">
          <strong>{a.kind === 'help' ? `HELP: ${a.createdByName} needs you` : `Test alert from ${a.createdByName}`}</strong>
          <span>{ago(a.createdAt)}</span>
          <button type="button" className="btn primary" onClick={() => void ack(a.id)}>
            {a.kind === 'help' ? "I'm coming" : 'Got it'}
          </button>
        </section>
      ))}

      <nav className="family-nav">
        <button type="button" className="btn primary" onClick={onEditor}>
          <Icon name="edit" size={22} />
          Edit words, photos and voices
        </button>
        <button type="button" className="btn" onClick={onSync}>
          <Icon name="family" size={22} />
          Family &amp; sync
        </button>
        <button type="button" className="btn" onClick={onPreview}>
          <Icon name="preview" size={22} />
          See the patient screen
        </button>
        <button type="button" className="btn" onClick={onSettings}>
          <Icon name="settings" size={22} />
          Settings
        </button>
      </nav>

      {recent.length ? (
        <>
          <h2 className="family-h">Recent alerts</h2>
          <ul className="list">
            {recent.map((a) => (
              <li key={a.id} className="list-row">
                <span className="list-main">
                  <strong>{a.kind === 'help' ? 'HELP' : 'Test'} · {a.createdByName}</strong>
                  <span className="muted">
                    {ago(a.createdAt)}
                    {a.ackedByName ? ` · answered by ${a.ackedByName}` : a.kind === 'help' ? ' · nobody answered in the app' : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <p className="muted small-print">
        Awaaz can send an alert to your phone, but it cannot phone anyone. The patient should always also have a physical call bell.
      </p>
    </div>
  );
}
