# Privacy

By default Awaaz keeps everything on the phone. Family sync is optional and off until a family connects it to a Supabase project **they** created (see below).

- **No analytics, no ads, no tracking, and no servers run by the Awaaz authors.** With sync off, the app makes no network requests after it is installed, apart from checking for a new version of itself from the place it was installed from.
- **What is stored on the phone** (in the browser's IndexedDB): the phrases and categories, photos and voice recordings you add, your settings, a hashed PIN, and a list of which tiles were used and when. The usage list only orders the "Likely now" row (including learning which phrase he usually says after which, from the last 30 days) and is never sent anywhere. It keeps the latest 5,000 entries. You can clear it in Settings → Safety → Clear history.
- **Typed sentences (v0.4).** Sentences he types with the keyboard and speaks are kept on the phone (the latest 300) so the keyboard can suggest them again. They are **never synced and never put in a backup file**. Clear history erases them with the usage list. Nothing typed is sent anywhere; prediction runs on the phone.
- **Photos and recordings** stay on the phone. The microphone is used only while you press Record in the editor. A backup file contains them, so treat backup files like private photos and share them only with family.
- **Speech** uses the phone's own text-to-speech. On some Android phones the Google voice may use the internet for some voices; installing the offline voice data avoids this.
- **The PIN** only stops accidental entry into Settings. It is not strong security.
- **If you switch on family sync:** the tiles, categories, choice options, photos, recordings, and your family's sign-in emails and display names are stored in the Supabase project you created, in a database and a private file store that only signed-in family members can read. Alerts (who pressed HELP, who answered, when) and each phone's notification address are stored there too. The PIN, the usage history and the typed sentences stay on each phone. Supabase, as the host, can technically access what is in your project; read its terms and privacy policy. Remove a person in Family & sync and they lose access at once.
- **Alert notifications** go through the phone makers' push services (Google, Apple or Mozilla). The message holds the patient's display name and the words "needs you".
- **Telegram (optional):** if you link a Telegram chat, Telegram receives the alert text. Link only chats of people you trust, or do not use it.
- **Connection code:** it holds only your project's public address and public keys. Keep the secret keys (notification private key, Supabase secret key, bot token) out of this repository, screenshots and issues.
- Do not put real names, phone numbers or photos of other people into the public source code or issues.

To delete everything: clear the site data for Awaaz in the browser or phone settings, or uninstall the app.
