import { useEffect, useState, type ReactNode } from 'react';
import { BackendError } from '../sync/backend';
import { ConnectionCodeError } from '../sync/config';
import { sync, useSync } from '../sync/instance';
import { TwoStep } from './editor/parts';

function errText(e: unknown): string {
  if (e instanceof BackendError || e instanceof ConnectionCodeError) return e.message;
  return e instanceof Error && e.message ? e.message : 'Something went wrong.';
}

export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return `${Math.round(h / 24)} days ago`;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function copy(text: string): Promise<boolean> {
  return navigator.clipboard
    ? navigator.clipboard.writeText(text).then(
        () => true,
        () => false,
      )
    : Promise.resolve(false);
}

/** Connection, account, family, notifications. Normal-sized controls: this is for the family, not the patient. */
export function SyncScreen({ onClose }: { onClose: () => void }) {
  const s = useSync();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const run: Run = async (fn, ok = '') => {
    setErr('');
    setNote('');
    setBusy(true);
    try {
      const result = await fn();
      if (typeof result === 'string' && result) setNote(result);
      else if (ok) setNote(ok);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings">
      <header className="settings-head">
        <h1>Family &amp; sync</h1>
        <button type="button" className="btn primary" onClick={onClose}>
          Close
        </button>
      </header>
      {err ? (
        <p className="warn" role="alert">
          {err}
        </p>
      ) : null}
      {note ? <p className="ok">{note}</p> : null}

      {s.phase === 'loading' && <p className="muted">Loading…</p>}
      {s.phase === 'unconfigured' && <Connect run={run} busy={busy} />}
      {s.phase === 'signed-out' && <SignIn run={run} busy={busy} host={s.configHost} />}
      {s.phase === 'no-family' && <NoFamily run={run} busy={busy} email={s.email} />}
      {s.phase === 'ready' && <Ready run={run} busy={busy} />}
    </div>
  );
}

type Run = (fn: () => Promise<void | string>, ok?: string) => Promise<void>;

function Connect({ run, busy }: { run: Run; busy: boolean }) {
  const [code, setCode] = useState('');
  return (
    <>
      <p className="muted">
        Family sync is optional. Without it, Awaaz works fully on this phone. With it, family phones share the same words, photos and
        voices, and get an alert when HELP is pressed. It uses a free online account that your family owns. Nothing is sent anywhere else.
      </p>
      <Card title="Connect to your family's server">
        <p className="muted">
          Paste the connection code. The person who set up sync has it (see the setup guide, <code>docs/SYNC-SETUP.md</code>). It starts with
          AWAAZ1.
        </p>
        <textarea
          className="input wide"
          rows={4}
          placeholder="AWAAZ1.…"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-label="Connection code"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button type="button" className="btn primary" disabled={busy || !code.trim()} onClick={() => void run(() => sync.connect(code))}>
          Connect
        </button>
      </Card>
    </>
  );
}

function SignIn({ run, busy, host }: { run: Run; busy: boolean; host: string | null }) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  return (
    <>
      <p className="muted">Connected to {host}.</p>
      <Card title={mode === 'in' ? 'Sign in' : 'Create your account'}>
        <label className="field">
          <span className="field-label">Email</span>
          <input
            className="input wide"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoCapitalize="off"
          />
          {mode === 'up' ? (
            <span className="muted">
              Any email works. It is only used to sign in. If you make one up, a forgotten password cannot be reset, so write the password
              down.
            </span>
          ) : null}
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input
            className="input wide"
            type="password"
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          {mode === 'up' ? <span className="muted">At least 8 characters.</span> : null}
        </label>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !email.trim() || pw.length < 6}
          onClick={() => void run(() => (mode === 'in' ? sync.signIn(email, pw) : sync.signUp(email, pw)))}
        >
          {mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        <button type="button" className="btn" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'I do not have an account yet' : 'I already have an account'}
        </button>
      </Card>
      <Card title="Wrong server?">
        <button type="button" className="btn danger" disabled={busy} onClick={() => void run(() => sync.disconnect())}>
          Forget the connection code
        </button>
      </Card>
    </>
  );
}

function NoFamily({ run, busy, email }: { run: Run; busy: boolean; email: string | null }) {
  const [family, setFamily] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [name2, setName2] = useState('');
  return (
    <>
      <p className="muted">Signed in as {email}.</p>
      <Card title="Start a new family">
        <p className="muted">Do this once, on the first phone. Then invite everyone else.</p>
        <label className="field">
          <span className="field-label">Family name</span>
          <input className="input wide" value={family} onChange={(e) => setFamily(e.target.value)} placeholder="e.g. Sharma family" />
        </label>
        <label className="field">
          <span className="field-label">Your name (shown to the family)</span>
          <input className="input wide" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ravi" />
        </label>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !family.trim() || !name.trim()}
          onClick={() => void run(() => sync.createFamily(family, name))}
        >
          Create family
        </button>
      </Card>
      <Card title="Join a family">
        <p className="muted">Ask a family member to make an invite code for you. Codes work once and expire after 48 hours.</p>
        <label className="field">
          <span className="field-label">Invite code</span>
          <input
            className="input wide code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span className="field-label">Your name (shown to the family)</span>
          <input className="input wide" value={name2} onChange={(e) => setName2(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn primary"
          disabled={busy || code.trim().length < 6 || !name2.trim()}
          onClick={() => void run(() => sync.joinFamily(code, name2))}
        >
          Join
        </button>
      </Card>
      <Card title="Not you?">
        <button type="button" className="btn" disabled={busy} onClick={() => void run(() => sync.signOut())}>
          Sign out
        </button>
      </Card>
    </>
  );
}

function Ready({ run, busy }: { run: Run; busy: boolean }) {
  const s = useSync();
  const [invite, setInvite] = useState<{ code: string; message: string } | null>(null);
  const [tg, setTg] = useState<string | null>(null);
  const [name, setName] = useState(s.displayName ?? '');

  // Someone may have joined since this phone last looked.
  useEffect(() => {
    void sync.refreshPeople();
  }, []);

  const status = s.error
    ? `Problem: ${s.error}`
    : s.syncing
      ? 'Syncing…'
      : s.pending > 0
        ? `${s.pending} change${s.pending === 1 ? '' : 's'} waiting to be sent${s.online ? '' : ' (no internet)'}`
        : s.lastSyncAt
          ? `Everything is in step. Last checked ${ago(s.lastSyncAt)}.`
          : 'Not synced yet.';

  const makeInvite = async () => {
    const code = await sync.createInvite();
    const app = location.origin + location.pathname;
    const conn = sync.getConnectionCode() ?? '';
    const message = [
      `Join our Awaaz family "${s.household?.name}".`,
      `1. Open ${app} on your phone (add it to the Home Screen if you can).`,
      `2. Choose "A family member or carer".`,
      `3. Open Family & sync and paste this connection code:`,
      conn,
      `4. Create an account, choose "Join a family", and enter this invite code (works once, for 48 hours): ${code}`,
    ].join('\n');
    setInvite({ code, message });
  };

  return (
    <>
      <Card title={s.household?.name ?? 'Family'}>
        <p className={s.error ? 'warn' : 'muted'}>{status}</p>
        <div className="row">
          <button type="button" className="btn primary" disabled={s.syncing} onClick={() => void Promise.all([sync.syncNow(), sync.refreshPeople(), sync.refreshAlerts()])}>
            Sync now
          </button>
        </div>
        <p className="muted">
          Signed in as {s.email} (you appear as “{s.displayName}”) · server {s.configHost}
        </p>
      </Card>

      <Card title="Alerts on this phone">
        <PushControls run={run} busy={busy} />
      </Card>

      <Card title="People in this family">
        <ul className="list">
          {s.members.map((m) => (
            <li key={m.userId} className="list-row">
              <span className="list-main">
                <strong>{m.displayName}</strong>
                {m.isMe ? <span className="muted"> · this account</span> : null}
              </span>
              {!m.isMe ? (
                <TwoStep
                  className="btn small danger"
                  label="Remove"
                  confirmLabel="Tap again: they lose access"
                  onConfirm={() => void run(() => sync.removeMember(m.userId))}
                />
              ) : null}
            </li>
          ))}
        </ul>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void run(makeInvite)}>
          Invite someone
        </button>
        {invite ? (
          <div className="callout">
            <div>
              Invite code: <strong className="code">{invite.code}</strong>
            </div>
            <span className="muted">Works once, for 48 hours. The message below has everything the person needs.</span>
            <textarea className="input wide" rows={7} readOnly value={invite.message} aria-label="Invite message" onFocus={(e) => e.currentTarget.select()} />
            <div className="row">
              <button type="button" className="btn" onClick={() => void run(async () => { if (!(await copy(invite.message))) throw new Error('Could not copy. Select the text and copy it by hand.'); }, 'Copied.')}>
                Copy message
              </button>
              {typeof navigator.share === 'function' ? (
                <button type="button" className="btn" onClick={() => void navigator.share({ text: invite.message }).catch(() => undefined)}>
                  Share…
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        <label className="field">
          <span className="field-label">Your name</span>
          <div className="row">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="btn" disabled={busy || !name.trim() || name.trim() === s.displayName} onClick={() => void run(() => sync.renameMe(name), 'Name changed.')}>
              Save
            </button>
          </div>
        </label>
      </Card>

      <Card title="Telegram (optional second way to be alerted)">
        <p className="muted">
          Telegram messages work on any phone, even without installing Awaaz. {s.telegramChats} chat{s.telegramChats === 1 ? '' : 's'} linked.
        </p>
        <button type="button" className="btn" disabled={busy} onClick={() => void run(async () => setTg(await sync.telegramCode()))}>
          Link a Telegram chat
        </button>
        {tg ? (
          <div className="callout">
            <span>
              Open your family's Awaaz bot in Telegram (or add the bot to your family group) and send:
            </span>
            <strong className="code">/start {tg}</strong>
            <span className="muted">The code works for 10 minutes.</span>
          </div>
        ) : null}
        {s.telegramChats > 0 ? (
          <button type="button" className="btn danger" disabled={busy} onClick={() => void run(() => sync.unlinkTelegram(), 'Telegram chats unlinked.')}>
            Unlink all Telegram chats
          </button>
        ) : null}
      </Card>

      <Card title="Account">
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={() => void run(() => sync.signOut())}>
            Sign out of this phone
          </button>
          <TwoStep label="Leave this family" confirmLabel="Tap again to leave" onConfirm={() => void run(() => sync.leaveFamily())} />
        </div>
        <p className="muted">Signing out or leaving keeps all words and photos on this phone. It only stops sharing them.</p>
      </Card>
    </>
  );
}

function PushControls({ run, busy }: { run: Run; busy: boolean }) {
  const s = useSync();
  const label: Record<typeof s.push, string> = {
    unsupported:
      'This browser cannot show notifications. On iPhone, add Awaaz to the Home Screen first (needs iOS 16.4 or newer), then open it from there.',
    'no-key': 'The server is not set up for alerts yet. Whoever set up Supabase needs to add the notification keys (the secret VAPID_KEYS). See the setup guide.',
    denied: 'Notifications are blocked for Awaaz. Allow them in the phone settings, then come back.',
    off: 'Notifications are off on this phone. Switch them on to be told when someone presses HELP.',
    on: 'This phone will be alerted when someone presses HELP.',
  };
  return (
    <>
      <p className={s.push === 'on' ? 'ok' : 'muted'}>{label[s.push]}</p>
      <div className="row">
        {s.push === 'off' && (
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run(() => sync.enablePush(), 'Notifications are on.')}>
            Alert this phone on HELP
          </button>
        )}
        {s.push === 'on' && (
          <button type="button" className="btn" disabled={busy} onClick={() => void run(() => sync.disablePush(), 'Notifications are off.')}>
            Switch off on this phone
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const r = await sync.sendTest();
              if (r.push + r.telegram === 0) return 'The test worked, but no other phone or Telegram chat is set up to be alerted yet.';
              return `Test alert sent to ${r.push} phone${r.push === 1 ? '' : 's'} and ${r.telegram} Telegram chat${r.telegram === 1 ? '' : 's'}.`;
            })
          }
        >
          Send a test alert
        </button>
      </div>
      <p className="muted">A test alert goes to the <em>other</em> phones, never to this one.</p>
    </>
  );
}
