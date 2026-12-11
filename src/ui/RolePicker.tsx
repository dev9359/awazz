import { saveSettings } from '../core/db';

/** First run: who will use this phone? */
export function RolePicker() {
  return (
    <div className="wizard">
      <h1>Who will use this phone?</h1>
      <p className="muted">You can change this later in Settings.</p>
      <section>
        <button
          type="button"
          className="btn primary role-btn"
          onClick={() => void saveSettings({ deviceMode: 'patient' })}
        >
          <strong>The person who needs to communicate</strong>
          <span>Big tiles, double-tap, loud voice, HELP button.</span>
        </button>
        <button
          type="button"
          className="btn role-btn"
          onClick={() => void saveSettings({ deviceMode: 'family', setupDone: true })}
        >
          <strong>A family member or carer</strong>
          <span>Get HELP alerts, change words and photos, keep phones in step.</span>
        </button>
      </section>
    </div>
  );
}
