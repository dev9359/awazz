# Safety notes

Awaaz is a communication aid made by volunteers. It is **not a medical device** and **not an emergency service**. Please read this once, and share it with everyone who looks after the person using it.

## Keep a physical call bell

- A web app **cannot place a phone call or send an SMS by itself**. The HELP button makes a loud sound and speaks, so it only works if someone is within earshot.
- Keep a wireless doorbell or call bell that the patient can press, as the main way to call for help. Awaaz is the second layer.
- When someone is not in the house, use the phone's own emergency features too.

## The HELP alarm

- The siren and spoken request on the patient's own phone work with no internet. It needs the app to be **open and in front**, the screen on, and the sound on.
- Phone volume must be up. On iPhone, check the silent switch. Do not use Do Not Disturb modes that mute media.
- **The phone's own voice cannot be made louder by this app.** A web page is not allowed to amplify it: it follows the phone's media volume. Only the siren (made by the app) and recorded family voices (lifted by Settings → Voice and sound) can be louder than that. Use Settings → Voice and sound → **Play sound check** to set the media volume, in the room where it will be used.
- On each family phone, open the family home screen and check the **Alerts card** says *Alerts are on*; then use **Send a test to the other phones**. On iPhone, alerts only work after **Add to Home Screen** (iOS 16.4 or newer).
- Test it every week: hold the Settings button for 3 seconds, enter the PIN, **HELP and alarm → Test alarm**.
- **Family alerts (optional, v0.3).** When family sync is set up, HELP also notifies the other family phones and linked Telegram chats, and repeats about once a minute until someone taps **I'm coming**. The patient's screen shows "… is coming ✓" or a yellow warning if the alert could not be sent. Treat this as a helpful extra: a phone can miss a notification (battery saving, Do Not Disturb, no signal, phone off, notifications blocked, iPhone not added to the Home Screen). Never rely on it as the only way to be reached, and never tell the patient it will certainly arrive.
- **Test the alert chain every week** with **Send a test alert** (Family & sync), on each phone that is supposed to receive it, and once a month trigger a real HELP with family nearby to confirm all phones buzz.
- If the patient's phone has no internet, the siren still sounds but family phones are **not** told. The warning on his screen says so. When Wi-Fi comes back the app keeps trying for 5 minutes.
- To avoid false alarms HELP needs a double-tap with a long window. You can change it to a single tap in Settings if double-taps are too hard. A false alarm can be stopped by holding "I am here" for 2 seconds.

## The "Likely now" row

- It is a shortcut, not advice. It learns from his history and from a short starter guess (for example Pain, then Medicine), so it can be wrong. Nothing in it speaks without his own confirm. Yes, No and HELP never move.
- It may offer a phrase that suits the time of day or the last thing he said, but it does not know how he feels. Always check that what was spoken is what he meant.
- If the row looks odd after he has been ill or his routine changed, Settings → Privacy and PIN → **Clear history** resets it.

## Typing and scanning (v0.4)

- **Typed text is spoken only after a double-tap on Speak.** Single-tap keys are for speed, so a stray touch can type a wrong letter but cannot make the phone speak. Check the text on the screen before speaking it, and use **Undo** or **Clear all** if needed.
- **Predictions are suggestions, never decisions.** A suggested word or sentence is only added to the text when he taps it, and is never spoken until Speak is confirmed. Prediction can offer a wrong or old sentence, so read before speaking.
- **Scanning is slower than touch and needs attention.** In scanning mode HELP is always the first row, so the call for help comes round quickly, but there is still a wait of a few seconds. The step speed is in Settings; slow it down if he is tired. Scanning pauses while the alarm, the PIN pad or Settings is open.
- **The ⚙ gear and the HELP alarm still work** while scanning is on. The bottom strip with the gear is not covered by the scanning layer.
- **Test scanning with him before relying on it.** Gate A in [docs/GATE-A-TEST.md](docs/GATE-A-TEST.md) has the checks. Scanning and the keyboard have been tried in a phone-sized browser only, not yet on a real phone with a real hand.
- **Hindi typing** uses a new layout and a new word list that no native speaker has reviewed yet. Wrong or odd suggestions are possible.

## Keep the phone ready

- Keep it charged, on a charger at night, and in a mount he can reach.
- Pin the app so nobody leaves it by accident: Android **screen pinning**, iPhone **Guided Access**.
- Automatic updates are applied only when the app comes back to the foreground, never in the middle of use. Update when someone is with him, then run the checks below.
- Do not rely on one phone. Keep a second device charged if you can.

## Voices and language

- Speech comes from the phone's own voices. Android can read Hindi with an English voice when the Hindi voice is not installed, which sounds wrong. The first-run **voice check** is there to catch this. Run it again after phone updates (Settings → Voice set-up).
- A family recording is the most natural voice, but check each one after recording by tapping Play. If a recording is damaged or missing the phone voice is used instead.
- Phrases are written in plain, polite language. Ask a native speaker to proofread them. A wrong word in a medical moment matters.

## Weekly 2-minute check

1. Open the app and tap **Tap to start**.
2. Double-tap **Yes**: you should hear it clearly.
3. Switch the language tile and speak a Hindi tile.
4. Test the HELP alarm.
5. Look at the battery and the volume.

## Limits you should know

- Knuckle and palm touches vary day to day with strength and fatigue. If double-taps start to fail, widen the window, use Hold mode, or try scanning. If those fail too, move to a physical switch or an eye-controlled device; eye tracking is not built yet, see the roadmap.
- Without sync, Awaaz stores everything on the phone. If the phone is lost or reset, the data on it is lost: make a backup file now and then (editor → Backup). With sync on, the family's other phones and the Supabase project keep a copy, but keep an occasional backup file as well.
- Sync compares phone clocks when two people change the same tile at nearly the same moment: the later change wins. Keep phone dates and times on automatic.
- A free Supabase project pauses after a week of no use; the setup guide has a keep-alive for that. A paused project means no alerts until you press Restore in the Supabase dashboard.

If anything here is unclear, open an issue on the project page. If something is urgent, do not rely on this app: call for help in person.
