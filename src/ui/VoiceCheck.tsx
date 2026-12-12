import { useEffect, useState } from 'react';
import { saveSettings } from '../core/db';
import { hasVoiceFor, pickVoice, speak, speechSupported, waitForVoices } from '../core/speak';

type Step = 'en' | 'hi' | 'done';

const HINDI_HELP = [
  'Android: Settings → System → Languages → Text-to-speech output → Google Speech Services → Install voice data → Hindi.',
  'iPhone / iPad: Settings → Accessibility → Spoken Content → Voices → Hindi → download a voice.',
  'Then come back here and press "Check again".',
];

/** First-run set-up for the person setting up the phone. Normal-sized controls: this is not the patient screen. */
export function VoiceCheck({ onFinish }: { onFinish: () => void }) {
  const [step, setStep] = useState<Step>('en');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [enHeard, setEnHeard] = useState<boolean | null>(null);
  const [hiHeard, setHiHeard] = useState<boolean | null>(null);

  const refresh = () => void waitForVoices().then(setVoices);
  useEffect(refresh, []);

  const hindiFound = hasVoiceFor('hi', voices);
  const hindiVoice = pickVoice('hi', voices);
  const englishVoice = pickVoice('en', voices);

  const finish = async () => {
    await saveSettings({ setupDone: true });
    onFinish();
  };

  if (!speechSupported()) {
    return (
      <div className="wizard">
        <h1>Voice check</h1>
        <p className="warn">
          This browser cannot speak text aloud. Open Awaaz in Chrome (Android) or Safari (iPhone), or install a
          system voice, then try again.
        </p>
        <button className="btn" onClick={() => void finish()}>
          Continue anyway
        </button>
      </div>
    );
  }

  return (
    <div className="wizard">
      <h1>Set-up: check the voices</h1>
      <p className="muted">
        For the person setting up the phone. Turn the phone's media volume up before you start.
      </p>

      {step === 'en' && (
        <section>
          <h2>1. English voice</h2>
          <p>{englishVoice ? `Voice: ${englishVoice.name} (${englishVoice.lang})` : 'No English voice found.'}</p>
          <button className="btn" onClick={() => speak('Hello. This is Awaaz speaking.', 'en')}>
            Play English test
          </button>
          <p>Could you hear it clearly?</p>
          <div className="row">
            <button className={`btn ${enHeard === true ? 'on' : ''}`} onClick={() => setEnHeard(true)}>
              Yes
            </button>
            <button className={`btn ${enHeard === false ? 'on' : ''}`} onClick={() => setEnHeard(false)}>
              No
            </button>
          </div>
          {enHeard === false && (
            <p className="warn">Raise the media volume, check silent mode, or install an English voice in the phone's text-to-speech settings.</p>
          )}
          <button className="btn primary" disabled={enHeard === null} onClick={() => setStep('hi')}>
            Next
          </button>
        </section>
      )}

      {step === 'hi' && (
        <section>
          <h2>2. Hindi voice</h2>
          <p className={hindiFound ? 'ok' : 'warn'}>
            {hindiFound
              ? `Hindi voice found: ${hindiVoice?.name} (${hindiVoice?.lang})`
              : 'No Hindi voice was found. Hindi words would be read with an English voice and sound wrong.'}
          </p>
          <button className="btn" onClick={() => speak('नमस्ते, मैं आवाज़ हूँ। आपकी बात सुनने के लिए तैयार हूँ।', 'hi')}>
            Play Hindi test
          </button>
          <p>Did it sound like proper Hindi?</p>
          <div className="row">
            <button className={`btn ${hiHeard === true ? 'on' : ''}`} onClick={() => setHiHeard(true)}>
              Yes
            </button>
            <button className={`btn ${hiHeard === false ? 'on' : ''}`} onClick={() => setHiHeard(false)}>
              No
            </button>
          </div>
          {(hiHeard === false || !hindiFound) && (
            <div className="warn">
              <p>Install the Hindi voice:</p>
              <ul>
                {HINDI_HELP.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              <button className="btn" onClick={refresh}>
                Check again
              </button>
            </div>
          )}
          <button className="btn primary" disabled={hiHeard === null} onClick={() => setStep('done')}>
            Next
          </button>
        </section>
      )}

      {step === 'done' && (
        <section>
          <h2>3. Ready</h2>
          <ul>
            <li>Double-tap a tile to make it speak. The first tap makes the tile glow and beep softly.</li>
            <li>The red HELP bar at the top sounds a loud alarm. Hold "I am here" for 2 seconds to stop it.</li>
            <li>To open Settings, hold the Settings button at the bottom for 3 seconds. The PIN is 1234 until you change it.</li>
            <li>Keep a physical call bell too. This app cannot dial a phone number by itself.</li>
          </ul>
          <button className="btn primary" onClick={() => void finish()}>
            Open Awaaz
          </button>
        </section>
      )}
    </div>
  );
}
