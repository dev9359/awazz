import { useState } from 'react';
import { checkPin } from '../core/db';
import { t } from '../core/i18n';
import type { Lang } from '../core/types';

interface Props {
  lang: Lang;
  storedHash: string | null;
  onSuccess: () => void;
  onCancel: () => void;
}

export function PinPad({ lang, storedHash, onSuccess, onCancel }: Props) {
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);

  const submit = async () => {
    if (await checkPin(pin, storedHash)) onSuccess();
    else {
      setWrong(true);
      setPin('');
    }
  };

  const digit = (d: string) => {
    setWrong(false);
    setPin((p) => (p.length < 8 ? p + d : p));
  };

  return (
    <div className="overlay pin" role="dialog" aria-label={t(lang, 'pin.title')}>
      <h2>{t(lang, 'pin.title')}</h2>
      <div className={`pin-dots${wrong ? ' wrong' : ''}`} aria-live="polite">
        {wrong ? t(lang, 'pin.wrong') : pin.replace(/./g, '●') || ' '}
      </div>
      <div className="pin-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" className="pin-key" onClick={() => digit(d)}>
            {d}
          </button>
        ))}
        <button type="button" className="pin-key sub" onClick={onCancel}>
          {t(lang, 'pin.cancel')}
        </button>
        <button type="button" className="pin-key" onClick={() => digit('0')}>
          0
        </button>
        <button type="button" className="pin-key ok" onClick={() => void submit()} disabled={pin.length < 4}>
          OK
        </button>
      </div>
    </div>
  );
}
