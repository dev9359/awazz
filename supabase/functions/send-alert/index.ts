// Edge Function: sends a HELP (or test) alert to the family's phones and Telegram chats.
// Deploy with verify_jwt = true. The logic lives in ./logic.ts (tested); this file only connects it.
//
// Secrets to set in the Supabase dashboard (Edge Functions → Secrets). SUPABASE_URL,
// SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
//   VAPID_KEYS         the file made by tools/vapid-keys.html (both keys, one line of JSON)
//   VAPID_SUBJECT      mailto:you@example.com  (a contact address for push services)
//   TELEGRAM_BOT_TOKEN optional, only if you use Telegram
//   APP_URL            optional, the address of your Awaaz app, shown in Telegram messages
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';
import { handleSendAlert, type AlertRecord, type SendAlertDeps } from './logic.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

let vapidKeys: Promise<CryptoKeyPair> | null = null;
function getVapidKeys() {
  vapidKeys ??= webpush.importVapidKeys(JSON.parse(Deno.env.get('VAPID_KEYS') ?? ''), { extractable: false });
  vapidKeys.catch(() => (vapidKeys = null)); // try again next time if the secret was missing
  return vapidKeys;
}

// Push services (Apple's especially) want a contact that starts with mailto: or https://.
function contact(): string {
  const raw = (Deno.env.get('VAPID_SUBJECT') ?? '').trim();
  return /^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(raw) ? raw : 'mailto:nobody@example.com';
}

let appServer: Promise<webpush.ApplicationServer> | null = null;
function getAppServer() {
  appServer ??= (async () => webpush.ApplicationServer.new({ contactInformation: contact(), vapidKeys: await getVapidKeys() }))();
  appServer.catch(() => (appServer = null));
  return appServer;
}

// Throw on a database error, otherwise hand back the rows with the type we expect.
const must = <T>(r: { data: unknown; error: { message: string } | null }): T | null => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T | null;
};

const deps: SendAlertDeps = {
  async getUserId(req) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return null;
    const client = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data, error } = await client.auth.getUser();
    return error ? null : (data.user?.id ?? null);
  },
  async getMembership(userId) {
    const row = must<{ household_id: string; display_name: string }>(await admin.from('members').select('household_id, display_name').eq('user_id', userId).maybeSingle());
    return row ? { householdId: row.household_id, displayName: row.display_name } : null;
  },
  async getAlert(id) {
    return must<AlertRecord>(await admin.from('alerts').select('id, household_id, kind, created_by, created_by_name, created_at, acked_at, notify_count').eq('id', id).maybeSingle());
  },
  async bumpNotifyCount(id) {
    const { error } = await admin.rpc('bump_alert_count', { p_id: id });
    if (error) throw new Error(error.message);
  },
  async subscriptions(householdId, exceptUserId) {
    return (
      must<{ endpoint: string; p256dh: string; auth: string }[]>(await admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('household_id', householdId).neq('user_id', exceptUserId)) ?? []
    );
  },
  async deleteSubscription(endpoint) {
    await admin.from('push_subscriptions').delete().eq('endpoint', endpoint);
  },
  async telegramChats(householdId) {
    const rows = must<{ chat_id: number }[]>(await admin.from('telegram_chats').select('chat_id').eq('household_id', householdId)) ?? [];
    return rows.map((r) => Number(r.chat_id));
  },
  async sendPush(sub, payload, urgent) {
    const server = await getAppServer();
    const subscriber = server.subscribe({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } });
    try {
      await subscriber.pushTextMessage(payload, { urgency: urgent ? webpush.Urgency.High : webpush.Urgency.Normal, ttl: urgent ? 3600 : 600 });
      return 201;
    } catch (e) {
      if (e instanceof webpush.PushMessageError) return e.response.status;
      throw e;
    }
  },
  async sendTelegram(chatId, text) {
    const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!token) return false;
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    return r.ok;
  },
  async publicKey() {
    return await webpush.exportApplicationServerKey(await getVapidKeys());
  },
  now: () => Date.now(),
  appUrl: Deno.env.get('APP_URL') ?? undefined,
};

Deno.serve((req) => handleSendAlert(req, deps).catch((e) => {
  console.error('send-alert failed', e instanceof Error ? e.message : e);
  return new Response(JSON.stringify({ error: 'Could not send the alert.' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
}));
