import { t, tf } from '../core/i18n';
import type { Lang } from '../core/types';
import type { HelpState } from '../sync/manager';
import { HoldButton } from './HoldButton';

function status(lang: Lang, h: HelpState): { text: string; tone: 'ok' | 'warn' | 'wait' } | null {
  switch (h.state) {
    case 'idle':
      return null;
    case 'not-connected':
      return { text: t(lang, 'help.notConnected'), tone: 'warn' };
    case 'sending':
      return { text: t(lang, h.error ? 'help.retrying' : 'help.sending'), tone: 'wait' };
    case 'sent':
      return h.notified > 0 ? { text: t(lang, 'help.sent'), tone: 'ok' } : { text: t(lang, 'help.sentNone'), tone: 'warn' };
    case 'acked':
      return { text: tf(lang, 'help.acked', { name: h.by }), tone: 'ok' };
  }
}

export function AlarmOverlay({ lang, onStop, help }: { lang: Lang; onStop: () => void; help?: HelpState }) {
  const s = help ? status(lang, help) : null;
  return (
    <div className="overlay alarm" role="alertdialog" aria-live="assertive">
      <div className="alarm-title">{t(lang, 'help.on')}</div>
      {s ? (
        <div className={`alarm-status ${s.tone}`} lang={lang} role="status">
          {s.text}
        </div>
      ) : null}
      <HoldButton ms={2000} onDone={onStop} className="alarm-stop" ariaLabel={t(lang, 'help.here')}>
        <span className="alarm-stop-label">{t(lang, 'help.here')}</span>
        <span className="alarm-stop-sub">{t(lang, 'help.holdToStop')}</span>
      </HoldButton>
    </div>
  );
}
