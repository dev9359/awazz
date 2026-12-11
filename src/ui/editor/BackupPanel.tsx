import { useRef, useState } from 'react';
import { BackupError, exportBackupFile, importBackup, parseBackupText, type Backup } from '../../core/backup';
import { resetToStarter } from '../../core/store';
import { TwoStep } from './parts';

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BackupPanel() {
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [busy, setBusy] = useState(false);

  const doExport = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const blob = await exportBackupFile();
      const name = `awaaz-backup-${stamp()}.json`;
      const f = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [f] })) {
        try {
          await navigator.share({ files: [f], title: 'Awaaz backup' });
          setMsg({ ok: true, text: 'Backup shared.' });
          return;
        } catch (e) {
          if ((e as { name?: string }).name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg({ ok: true, text: `Saved ${name} to the Downloads folder.` });
    } catch {
      setMsg({ ok: false, text: 'Could not create the backup.' });
    } finally {
      setBusy(false);
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setMsg(null);
    try {
      setPending(parseBackupText(await f.text()));
    } catch (e) {
      setPending(null);
      setMsg({ ok: false, text: e instanceof BackupError ? e.message : 'Could not read that file.' });
    }
  };

  const apply = async (mode: 'replace' | 'merge') => {
    if (!pending) return;
    setBusy(true);
    try {
      const r = await importBackup(pending, mode);
      setMsg({ ok: true, text: mode === 'replace' ? `Restored ${r.items} tiles, ${r.options} choices, ${r.media} photos and recordings.` : `Added or updated ${r.items} tiles, ${r.options} choices, ${r.media} photos and recordings.` });
      setPending(null);
    } catch {
      setMsg({ ok: false, text: 'Could not restore. Nothing was changed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Backup and restore</h2>
      <p className="muted">
        A backup holds all tiles, photos and family recordings. It never contains the PIN or the usage history. Use it to keep a safe copy, or to move edits to another phone until live sync is available.
      </p>
      <div className="row">
        <button type="button" className="btn" onClick={() => void doExport()} disabled={busy}>
          ⬇ Save or share a backup
        </button>
        <button type="button" className="btn" onClick={() => file.current?.click()} disabled={busy}>
          ⬆ Restore from a backup file
        </button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {pending ? (
        <div className="callout">
          <p>
            <strong>Backup found:</strong> {pending.items.length} tiles, {pending.options.length} choices, {pending.categories.length} categories, {pending.media.length} photos and recordings
            {pending.exportedAt ? ` (made ${pending.exportedAt.slice(0, 10)})` : ''}.
          </p>
          <div className="row">
            <TwoStep label="Replace everything on this phone" confirmLabel="Tap again: replace all" onConfirm={() => void apply('replace')} />
            <button type="button" className="btn" onClick={() => void apply('merge')} disabled={busy}>
              Add and update only
            </button>
            <button type="button" className="btn" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
          <p className="muted">“Add and update” keeps what is on this phone and adds anything new or newer from the file.</p>
        </div>
      ) : null}

      {msg ? <p className={msg.ok ? 'ok' : 'warn'} role="status">{msg.text}</p> : null}

      <h3>Start again</h3>
      <p className="muted">Put the original starter tiles back. This removes your own tiles, photos and recordings. Make a backup first.</p>
      <TwoStep label="Reset to the starter tiles" confirmLabel="Tap again: erase my edits" onConfirm={() => void resetToStarter().then(() => setMsg({ ok: true, text: 'Starter tiles restored.' }))} />
    </section>
  );
}
