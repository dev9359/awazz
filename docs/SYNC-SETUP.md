# Family sync and HELP alerts: setup guide

This is optional. Awaaz works on one phone with none of this. Do it when the family wants:

- the same tiles, photos and recordings on every family phone, edited from any of them;
- a notification on every family phone when the patient raises **HELP** (and an "I'm coming" reply he can see).

Everything here uses **free plans**, in an account **you** own. Nobody else, including the Awaaz authors, can see your family's data. Plan on about 45 minutes. You need a computer.

> **Alerts are a second layer, not a replacement for a call bell.** Phone notifications can be delayed or blocked by battery saving, Do Not Disturb, or a phone that is off. Read [SAFETY.md](../SAFETY.md).

## What you will make

| Piece | What it does | Cost |
| --- | --- | --- |
| A Supabase project | Keeps the family's tiles, photos and recordings, and sends alerts | Free plan |
| Notification keys | Prove to the phones' push services that alerts come from you | Free, made on your computer |
| Telegram bot (optional) | A second way to get HELP alerts, in a family group chat | Free |

The Supabase free plan **pauses a project after one week with no activity**. The family using the app counts as activity. If the patient's phone is the only one using it, set up the weekly keep-alive in step 9.

---

## 1. Create the Supabase project

1. Go to supabase.com, sign in (GitHub or email), and click **New project**.
2. Name: anything (for example `awaaz-family`). Pick a database password and save it somewhere safe; you will not need it again in the app. Choose the region nearest to you (for Nepal and India, Singapore or Mumbai).
3. Wait about two minutes until the project is ready.

## 2. Create the database

1. Open **SQL Editor → New query**.
2. Open the file `supabase/migrations/20261211000000_awaaz_sync.sql` from this repository, copy **all** of it, paste it in, and press **Run**.
3. It should say "Success. No rows returned". If it shows an error, do not run it a second time; copy the message into an issue on the project page.

This creates the tables and the access rules: each family can see only its own rows, and only people who joined with an invite can write.

## 3. Turn off email confirmation

By default Supabase wants every new account to click a link in an email. The free email service cannot send those to your relatives, so sign-up would get stuck.

1. **Authentication → Sign In / Providers → Email**.
2. Turn **Confirm email** **off**. Leave **Enable email provider** on. Save.

Family members sign in with an email address and a password. Any email address works, because it is only used to sign in; if someone makes one up, a forgotten password cannot be reset, so they should write the password down.

## 4. Make the notification keys (skip if you do not want alerts on phones)

1. Open `tools/setup-helper.html` from this repository in your computer's browser (double-click it). It runs on your computer only and uses no internet.
2. Click **Make my alert keys**.
3. Keep that tab open; you need both parts:
   - the **Public key** can go into the connection code (step 6), but since v0.5.1 it is optional: signed-in family phones ask the server for it;
   - the **Secret keys** go into Supabase (step 5). **Download them as a file** and keep it somewhere private. Never put them in GitHub.

## 5. Put the alert sender online

You will add two small programs ("Edge Functions") and their secrets.

**Secrets.** In Supabase: **Edge Functions → Secrets → Add new secret**. Add:

| Name | Value |
| --- | --- |
| `VAPID_KEYS` | the whole **Secret keys** text from step 4 (one line, starts with `{"publicKey"`) |
| `VAPID_SUBJECT` | `mailto:` plus your email, for example `mailto:you@example.com` |
| `APP_URL` | the address of your Awaaz app (optional; appears in Telegram messages) |

**Functions.** Open **Edge Functions → Deploy a new function → Via Editor** and make two functions. Names must match exactly.

1. `send-alert`: paste the contents of `supabase/functions/send-alert/index.ts`. Then add a second file named `logic.ts` and paste `supabase/functions/send-alert/logic.ts`. Leave **Verify JWT** switched **on**.
2. Only if you want Telegram: `telegram-webhook`: paste `index.ts` and `logic.ts` from `supabase/functions/telegram-webhook/` the same way. Switch **Verify JWT** **off** for this one (Telegram cannot log in; the function checks a secret instead).

If the editor in your dashboard shows only one file box, use the command line instead: install the Supabase CLI, run `supabase login`, `supabase link --project-ref YOUR-REF`, then `supabase functions deploy send-alert` and `supabase functions deploy telegram-webhook --no-verify-jwt` from this repository's folder.

These functions are tested here against a simulated database and a simulated phone, but **not** against a real Supabase project or the real Google and Apple push servers. That is why step 7 ends with a test alert: do not skip it, and repeat it on every phone.

## 6. Make the connection code

1. In Supabase: **Project Settings → API Keys** (or the **Connect** button). Copy:
   - the **Project URL**, like `https://abcdxyz.supabase.co`;
   - the **Publishable key** (or the older **anon** key). **Never** the `secret` or `service_role` key. Awaaz refuses those, but do not copy them anywhere.
2. Back in `tools/setup-helper.html`, step 2: paste both, check the alert public key is filled in, and click **Make connection code**.
3. Copy the code. It starts with `AWAAZ1.` and is safe to send by WhatsApp: it holds only the project address and the public keys. A stranger who gets it still cannot join without an invite.

## 7. Connect the first phone (the family admin)

1. Open Awaaz on your own phone and choose **A family member or carer**. (On the patient's phone, hold ⚙ for 3 seconds, enter the PIN, then open **Family & sync** in Settings. You can also switch that phone's role later in Settings.)
2. Press **👨‍👩‍👧 Family & sync**, paste the connection code and press **Connect**.
3. Press **I do not have an account yet**, enter your email and a password (at least 8 characters) and press **Create account**.
4. Under **Start a new family**, type a family name and your name, then press the button. You are now the first member.
5. Under **Alerts on this phone**, press **Alert this phone on HELP** and allow notifications when the phone asks.
6. Press **Send a test alert**. It goes to the *other* phones, never to the one you press it on. If nobody else has joined yet you will be told so.

## 8. Add the other family phones

On the first phone open **Family & sync → People in this family → Invite someone**. It makes a message containing the app address, the connection code and a one-time invite code that works for **48 hours** and can be used once. Copy or share it by WhatsApp. On the other phone, follow the message:

1. Open the app address and choose **A family member or carer**.
2. Open **Family & sync**, paste the connection code, press **Connect**.
3. Create an account, then under **Join a family** type the invite code and your name.
4. Under **Alerts on this phone** press **Alert this phone on HELP** and allow notifications.

**On iPhone** notifications work only on iPhone with iOS 16.4 or newer, and only after the app is added to the Home Screen (Share → Add to Home Screen) and opened from there once.

**On Android** use Chrome. If alerts arrive late, turn battery optimisation off for Chrome (Settings → Apps → Chrome → Battery → Unrestricted).

If you later want nobody new to be able to join: Supabase → **Authentication → Sign In / Providers → turn off "Allow new users to sign up"**. Existing family members keep working; you can turn it back on to add someone.

To remove someone: **Family & sync → People in this family → Remove** next to their name. They stop receiving alerts at once and can no longer read or change anything.

## 9. Optional: keep the free project awake

If only the patient's phone uses Awaaz, Supabase may pause the project after a week. The repository contains `.github/workflows/keepalive.yml`, which pings the project twice a week for free. To switch it on, in your GitHub repository: **Settings → Secrets and variables → Actions → New repository secret**:

- `SUPABASE_URL`: the Project URL
- `SUPABASE_ANON_KEY`: the publishable (anon) key

If you do not add them, the workflow does nothing. GitHub also switches off scheduled workflows in a repository with no activity for 60 days; open the **Actions** tab and re-enable it if that happens. If a project is ever paused, open the Supabase dashboard and press **Restore project**; nothing is lost.

## 10. Optional: Telegram alerts

Telegram can reach a group of relatives even if they have not installed Awaaz.

1. In Telegram open **@BotFather**, send `/newbot`, follow the steps, and copy the bot **token**.
2. In Supabase add two more secrets: `TELEGRAM_BOT_TOKEN` (the token) and `TELEGRAM_WEBHOOK_SECRET` (any random string of 20+ letters and digits you make up).
3. Tell Telegram where to send messages. Open this address in a browser, replacing the three parts in capitals (the function address is under **Edge Functions → telegram-webhook**):

   `https://api.telegram.org/botTOKEN/setWebhook?url=FUNCTION-ADDRESS&secret_token=SECRET`

   It should answer `"ok":true`.
4. In Awaaz → **Family & sync → Telegram → Link a Telegram chat** shows a code that works for 10 minutes. In the family Telegram group (add the bot to it first) or in a private chat with the bot, send `/start` followed by the code. The bot replies that the chat is linked. Send `/stop` in that chat to unlink it, or press **Unlink all Telegram chats** in Awaaz.

Anyone in a linked Telegram group sees every alert. Link only chats of people you trust. Telegram sees the alert text (the patient's name and "needs help"), so skip this step if you prefer to keep alerts off third-party services.

---

## What is stored on the server

- Tiles, categories, choice options, and their text: yes.
- Photos and voice recordings: yes, in a private store; only family members can read them.
- Family members' display names and the email address each used to sign in.
- Alerts (who raised, who answered, when) and each phone's notification address.
- **Not** stored: the PIN, the history of which tiles were spoken, or anything from the patient screen except what the family entered as tiles.

Limits: the free plan gives 500 MB of database and 1 GB of file storage. A family with 200 photos at about 100 KB each uses about 20 MB.

## Troubleshooting

| What you see | What to try |
| --- | --- |
| "This is not an Awaaz connection code" | Copy the whole code, starting at `AWAAZ1.` |
| "The server is not set up for alerts yet" | The secret `VAPID_KEYS` is missing or damaged in Supabase (Edge Functions, Secrets). Add it again from step 4 and tap **Check again** on the family home screen |
| Test alert says no other phone is set up | No one else has pressed **Alert this phone on HELP** yet |
| Alert did not arrive on one phone | Open Awaaz on it, press **Switch off on this phone** then **Alert this phone on HELP**; on iPhone check it was opened from the Home Screen icon |
| Cannot join: "wrong or expired code" | Codes last 48 hours and work once; make a new invite |
| "Too many tries" | Wait 10 minutes |
| Sign up fails with an email error | Step 3: Confirm email must be off |
| Everything stopped syncing | Check the Supabase dashboard for "Project paused" and press **Restore** |

## Keeping your own copy private

Your **Project URL** and **publishable key** are designed to be public, but together with an open sign-up they would let strangers create accounts (not read your data). Turn sign-ups off after the family has joined (step 8) and keep the connection code out of public places anyway.

The **secret keys** (`VAPID_KEYS`), the **service role key**, the bot token and your database password must never be put into this repository, an issue, a screenshot, or the connection code.
