import { t } from '../core/i18n';
import type { Lang } from '../core/types';

/** Every launch starts here: a tap is needed before a phone allows sound. */
export function Splash({ lang, onStart }: { lang: Lang; onStart: () => void }) {
  return (
    <button type="button" className="splash" onClick={onStart}>
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="splash-icon" />
      <span className="splash-title">{t(lang, 'start.title')}</span>
      <span className="splash-sub">{t(lang, 'start.sub')}</span>
      <span className="splash-go">{t(lang, 'start.tap')}</span>
    </button>
  );
}
