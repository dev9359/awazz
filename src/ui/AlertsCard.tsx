import { useState } from 'react';
import { sync, useSync } from '../sync/instance';
import { Icon } from './icons';

/** iPhone only allows notifications for an app that was added to the Home Screen. */
function onIphoneInBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const iphone = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const installed = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return iphone && !installed;
}

type Note = { text: string; tone: 'ok' | 'warn' } | null;

/**
 * HELP alerts on this family phone: one clear card on the family home screen, with the state
 * in plain words and the one button that fixes it.
 */
export function AlertsCard() {
  const s = useSync();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setNote(null);
    try {
      const text = await fn();
      if (text) setNote({ text, tone: 'ok' });
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : 'Something went wrong. Try again.', tone: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  const on = s.push === 'on';
  const iphone = s.push === 'unsupported' && onIphoneInBrowser();

  const title = on ? 'Alerts are on' : s.push === 'denied' ? 'Alerts are blocked' : s.push === 'no-key' ? 'The server is not ready for alerts' : s.push === 'unsupported' ? 'Alerts need one more step' : 'Alerts are off on this phone';

  return (
    <section className={`callout alerts-card${on ? ' is-on' : ''}`} aria-live="polite">
      <strong className="alerts-title">
        <Icon name={on ? 'check' : 'bell'} size={20} />
        {title}
      </strong>

      {on ? <span className="muted">This phone will buzz and show a notification when someone presses HELP, even when Awaaz is closed.</span> : null}
      {s.push === 'off' ? <span className="muted">Turn them on to be told when someone presses HELP, even when Awaaz is closed.</span> : null}
      {s.push === 'denied' ? (
        <span className="muted">Allow notifications for Awaaz in this phone&apos;s settings (Settings, Apps, Awaaz or Chrome, Notifications), then tap Check again.</span>
      ) : null}
      {s.push === 'no-key' ? (
        <span className="muted">Whoever set up Supabase needs to add the notification keys (the secret called VAPID_KEYS). Your words and photos still sync. See the setup guide, then tap Check again.</span>
      ) : null}
      {iphone ? (
        <span className="muted">On iPhone: tap the Share button in Safari, choose Add to Home Screen, then open Awaaz from the Home Screen and turn alerts on there. It needs iOS 16.4 or newer.</span>
      ) : null}
      {s.push === 'unsupported' && !iphone ? (
        <span className="muted">This browser cannot show alerts. On Android use Chrome. On iPhone add Awaaz to the Home Screen first (iOS 16.4 or newer).</span>
      ) : null}

      {note ? <span className={note.tone === 'ok' ? 'ok' : 'warn'}>{note.text}</span> : null}

      <div className="row">
        {s.push === 'off' ? (
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run(async () => { await sync.enablePush(); return 'Alerts are on. Ask another phone to send a test.'; })}>
            Turn on alerts
          </button>
        ) : null}
        {s.push === 'denied' || s.push === 'no-key' || s.push === 'unsupported' ? (
          <button type="button" className="btn" disabled={busy} onClick={() => void run(async () => { await sync.refreshPush(); })}>
            Check again
          </button>
        ) : null}
        {on ? (
          <>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const r = await sync.sendTest();
                  if (r.push + r.telegram === 0) return 'The test worked, but no other family phone has alerts turned on yet.';
                  return `Test sent to ${r.push} phone${r.push === 1 ? '' : 's'}${r.telegram ? ` and ${r.telegram} Telegram chat${r.telegram === 1 ? '' : 's'}` : ''}.`;
                })
              }
            >
              Send a test to the other phones
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void run(async () => { await sync.disablePush(); })}>
              Turn off
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}
