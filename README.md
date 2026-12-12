# Awaaz (आवाज़)

A free, open-source communication app for people who cannot speak, built first for a person with ALS who taps a phone with his knuckles. It works in **English and Hindi**, runs in the browser as an installable app (PWA), works **offline**, and costs nothing: no account, no subscription, no ads, no tracking.

> **Status: v0.5.1.** The patient screen, the family editor, optional live sync with HELP alerts to family phones, a knuckle-friendly keyboard with word prediction, single-switch scanning, a calmer look, a photo cropper and compressor, a louder family-recording player and a reorganised Settings are built. Everything is tested in a phone-sized browser, against simulated servers and a local database, but **not yet on real phones, with a real patient, or with a real Supabase project**: do [docs/GATE-A-TEST.md](docs/GATE-A-TEST.md), the checks in [docs/SYNC-SETUP.md](docs/SYNC-SETUP.md) and read [SAFETY.md](SAFETY.md) before relying on any of it.

## What it does today

- **Big tiles you confirm on purpose.** A tile speaks only after a **double-tap** (default), a **hold**, or a single tap (for testing). Two fingers, drags and palm rests are ignored. After a tile speaks, touches pause briefly so one double-tap never speaks twice.
- **Speaks out loud** through the phone speaker in English or Hindi, and shows the same sentence in big text.
- **Likely now row.** The tiles at the top learn from his own use, on the phone. Yes and No are always there (pinned); the rest adapt to **what he says most**, **his habits through the day** (Tea around breakfast, medicine at its usual time, smooth around the clock), and **what he usually says next**: after "Pain" it offers "Medicine" if that is what he tends to say after it, with a small starter guess on day one that fades as his own history builds. Right after he says a phrase it makes room for something else, unless it is a phrase he habitually repeats. The row refreshes when he returns to Home and stays still while he is using it. By default only one tile adapts; Settings → Screen and theme → "Likely now" tiles can raise it to 4.
- **Starter vocabulary** of about 140 phrases in English and Hindi: needs, comfort, food and drink, feelings, talk, things to do, urgent phrases.
- **Choice groups with pictures or colours.** For example "Pillow" opens Blue, White, Grey, Soft, Firm.
- **Build a sentence** from single words, then speak it.
- **Keyboard (English and Hindi).** The **Type** tile opens big keys: letters A to Z, the full Devanagari set (consonants, vowels, matras, halant, nukta), numbers and punctuation. Keys use a single tap by default (typing needs speed), while **Speak** and **Clear all** still need a double-tap. The keyboard opens in the language of the app; **Undo**, **Delete** and **Space** are always there, and the text you typed is kept if you step back to the tiles. Key size (large, medium, small) and single or double-tap for keys are in Settings.
- **Word and sentence prediction.** Three suggestion slots offer the word you are typing, the next likely word, and one whole sentence from the phrases and sentences he used before. It works offline, learns only on the phone, and never speaks by itself. Sentences he types and speaks are remembered on the phone only (never synced, never in backups) and can be erased in Settings → Privacy and PIN → Clear history.
- **Switch scanning (optional).** For days when aiming is too hard: one tap anywhere on the screen picks whatever is lit. The highlight starts with HELP's row, then goes row by row; a tap on a row steps into it, a second tap picks. Speed and an optional step beep are in Settings.
- **HELP button.** A loud siren plus a spoken request, until someone holds "I am here" for 2 seconds. It works with no internet. It cannot dial a phone, see [SAFETY.md](SAFETY.md).
- **Family editor** (behind the PIN): add, edit, reorder, hide and delete categories and tiles; add **photos** (camera or gallery, then **crop** to a square, wide, tall or whole picture; every photo is compressed on the phone to about 90 KB or less); build **choice groups** such as pillow colours; add **people** tiles that call a name aloud; mark tiles to always show in "Likely now".
- **Family voices.** Record a family member saying any sentence, in each language. The recording plays instead of the phone voice, which gives the best Hindi. Recordings are **lifted and levelled** when played (Settings → Voice and sound → Family recordings: Normal, Louder, Loudest) through a limiter, so a quiet recording carries across the room without crackling. **The phone's own built-in voice cannot be amplified by a web page**: it follows the phone's media volume. An optional **chime before speaking** and a **sound check** are in the same place.
- **Backup and restore** to one file (tiles, photos, recordings; never the PIN or usage history). **Settings, Privacy and PIN, Start fresh** erases everything on that phone and returns it to the first screen. Share it by WhatsApp or save it, and restore on another phone.
- **Voice check on first run** so Hindi is not silently read with an English voice.
- **Settings behind a 3-second hold and a PIN**, grouped into clear topics instead of one long list: *This phone and family*, *Tiles and words*, *Touch and confirming*, *Voice and sound*, *Keyboard*, *Switch scanning*, *HELP and alarm*, *Screen and theme* (dark, light or automatic), *Privacy and PIN*, *About*. Every row shows its current value; Touch has a **Use recommended settings** button.
- **Works offline** after the first load. All data stays on the phone unless you switch on family sync.
- **Optional family sync** (free Supabase plan, in your own account). Family members join with a one-time invite and see the same tiles, photos and recordings; edits made on any phone reach the others, and edits made offline are kept and sent later. Starter phrases are never overwritten, and the patient's phone keeps working with no internet.
- **HELP alerts to the family** (optional). Each family phone has an **Alerts card** on its home screen with one button (**Turn on alerts**), plain-words status, and a test button; the phone gets the notification key from the server, so nothing has to be pasted. Pressing HELP also notifies every other family phone (Web Push, works for Android and iPhone 16.4+ after Add to Home Screen) and optional Telegram chats, repeating until someone taps **I'm coming**, which the patient sees on his screen. The loud siren on his own phone does not depend on any of this.

## Try it

### Option 1: run it on your computer

```bash
git clone https://github.com/<you>/awaaz.git
cd awaaz
npm install
npm run dev
```

Open the address it prints on your computer. To try it on a phone on the same Wi-Fi, open `http://<your-computer-ip>:5173` in the phone's browser. Speech and the tiles work this way. Installing as an app and offline mode need the HTTPS version (option 2).

### Option 2: publish your own copy on GitHub Pages (free)

1. Fork or push this repository to your GitHub account.
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main`. The workflow in `.github/workflows/deploy.yml` tests, builds and publishes to `https://<you>.github.io/<repo>/`.
4. On the phone open that address in Chrome, then **⋮ → Add to Home screen** (Android) or **Share → Add to Home Screen** (iPhone).

### Option 3: Vercel (free Hobby plan)

1. Push this repository to your GitHub account.
2. In Vercel: **Add New → Project**, pick the repository, and press **Deploy**. `vercel.json` already sets the build command, output folder and headers; no environment variables are needed.
3. Open the address Vercel gives you on the phone. The app is served from the site root, so no base path is set.

### Set up the patient's phone

1. Open the app and tap **Tap to start**. (Phones only allow sound after a tap.)
2. Follow the **voice check**. If no Hindi voice is found, install one: Android **Settings → System → Languages → Text-to-speech output → Google Speech Services → Install voice data → Hindi**; iPhone **Settings → Accessibility → Spoken Content → Voices → Hindi**.
3. Turn the media volume up. On iPhone, check the silent switch.
4. Pin the app so it cannot be left by accident: Android **screen pinning**, iPhone **Guided Access**.
5. Add the family: hold ⚙ for 3 seconds, enter the PIN, **Open the editor** (see [docs/EDITOR.md](docs/EDITOR.md)).
6. Change the PIN (default `1234`): hold ⚙ for 3 seconds, enter the PIN, **Safety → Change PIN**.
7. Try double-tap, then adjust the window in Settings → Touch and confirming until it feels right.

### Turn on family sync and alerts (optional)

Follow [docs/SYNC-SETUP.md](docs/SYNC-SETUP.md): about 45 minutes, free, no command line needed. You create a free Supabase project, run one SQL file, make notification keys with `tools/setup-helper.html` (works offline, uploads nothing), and share a connection code with the family.

## How the patient uses it

| Action | What happens |
| --- | --- |
| Tap a tile once | It glows yellow and beeps softly. A bar shows how long the second tap may take. |
| Tap the same tile again in time | It speaks. The sentence appears in big text. |
| Tap another tile, or wait too long | The first tap is forgotten. |
| Tap **More** | Next page. There is no scrolling or swiping anywhere. |
| Tap the language tile | Switches between हिन्दी and English and says the language name. |
| Tap **Type** twice | Opens the keyboard. Tap keys once to type; double-tap **Speak** to say it. |
| Scanning on: tap anywhere | Picks the lit row or tile. The lit part moves by itself. |
| Double-tap **HELP** | Siren and spoken request until "I am here" is held for 2 seconds. |

## Languages

English and Hindi are included. All screen text lives in `src/locales/` and all phrases in `src/vocab/starter.ts`, so adding a language means adding one JSON file and one column of phrases. Hindi sentences use the masculine form for the speaker; an admin editor for this is planned. The Hindi keyboard layout and the built-in Hindi word list (about 400 common words, used for prediction) are new in v0.4. **Please have a native speaker proofread any language, and try the Hindi keyboard with a Hindi typist, before real use.** English words for prediction are in `src/vocab/wordlists.ts`.

## Develop

```bash
npm install
npm test            # unit tests (touch logic, ranking, vocabulary, editing, backup, sync, alert functions, keyboard, prediction, scanning)
npm run typecheck
npm run build       # production build in dist/
npm run preview     # serve dist/ locally
```

Stack: Vite, React, TypeScript, Dexie (IndexedDB), Workbox via vite-plugin-pwa, bundled fonts (Atkinson Hyperlegible Next and Anek Devanagari, both OFL) and Lucide icons (ISC); see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Servers are optional: only family sync uses Supabase (database, login, file storage, two small Edge Functions), and only in a project you own.

Layout:

```
src/core/     touch logic, speech, alarm, ranking, database, editing, backup, media, keyboard, prediction, scanning
src/sync/     sync engine, Supabase connection, family and alert manager, fakes for tests
src/ui/       tiles, grid, screens, keyboard, scanner, settings, family home, sync screen
src/ui/editor/ family editor
src/vocab/    starter phrases and prediction word lists (English and Hindi)
src/locales/  interface text
supabase/     database file (migrations/) and the two Edge Functions (functions/)
tests-sql/    database access-rule tests (need Postgres)
tests-deno/   proves the alert push messages can be read by a phone (needs Deno)
tools/        setup-helper.html: makes notification keys and the connection code, offline
```

## Roadmap

- **B** (done in v0.2) Family editor, photos, family voice recordings, people tiles, backup and restore.
- **C** (built in v0.3, needs real-phone testing) Optional free sync between family phones (Supabase free plan) and HELP alerts to carers by push and Telegram.
- **D** (built in v0.4, needs real-phone testing) Knuckle-friendly English and Hindi keyboard, word and sentence prediction, single-switch scanning.
- **Later** Eye or head tracking, more languages, Open Board Format import. Help welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## If you need something mature today

Awaaz is young. These free, open projects are older and well tested; you may want them next to it: [Cboard](https://github.com/cboard-org/cboard), [AsTeRICS Grid](https://github.com/asterics/AsTeRICS-Grid), [BridgeAAC](https://github.com/bridgeaac). Awaaz exists because this family needed Hindi, big double-tap tiles and a simple family editor in one place.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE). Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).
