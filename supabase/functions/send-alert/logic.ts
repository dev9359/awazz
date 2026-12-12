/**
 * HELP alert fan-out. Pure logic with every outside thing passed in, so it can be tested
 * without a server. index.ts connects it to Supabase, Web Push and Telegram.
 */

export interface PushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface AlertRecord {
  id: string;
  household_id: string;
  kind: 'help' | 'test';
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  acked_at: string | null;
  notify_count: number;
}

export interface SendAlertDeps {
  /** The signed-in user behind the request, or null. */
  getUserId(req: Request): Promise<string | null>;
  getMembership(userId: string): Promise<{ householdId: string; displayName: string } | null>;
  getAlert(id: string): Promise<AlertRecord | null>;
  bumpNotifyCount(id: string): Promise<void>;
  subscriptions(householdId: string, exceptUserId: string): Promise<PushSub[]>;
  deleteSubscription(endpoint: string): Promise<void>;
  telegramChats(householdId: string): Promise<number[]>;
  /** HTTP status from the push service. Throws on network failure. */
  sendPush(sub: PushSub, payload: string, urgent: boolean): Promise<number>;
  /** true when Telegram accepted the message */
  sendTelegram(chatId: number, text: string): Promise<boolean>;
  /** The public half of the server's VAPID key, so phones never need it typed or pasted. Null when the server has no usable key. */
  publicKey(): Promise<string | null>;
  now(): number;
  /** Address of the app, put in Telegram messages so a tap opens it. Optional. */
  appUrl?: string;
}

export const MAX_AGE_MS = 15 * 60_000;
export const MAX_SENDS = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Keep a person's name from running away with a notification. */
function cleanName(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) || 'Someone';
}

export function pushPayload(a: AlertRecord): string {
  const name = cleanName(a.created_by_name);
  return JSON.stringify(
    a.kind === 'help'
      ? { title: `HELP: ${name} needs you`, body: 'Open Awaaz and tap “I’m coming”.', kind: 'help', alertId: a.id }
      : { title: `Test alert from ${name}`, body: 'Alerts are working.', kind: 'test', alertId: a.id },
  );
}

export function telegramText(a: AlertRecord, appUrl?: string): string {
  const name = cleanName(a.created_by_name);
  const link = appUrl ? `\nOpen Awaaz: ${appUrl}` : '';
  return a.kind === 'help'
    ? `🚨 HELP: ${name} needs help now.${link}\nNamaste: ${name} को मदद चाहिए।`
    : `✅ Test alert from ${name}. Alerts are working.`;
}

export async function handleSendAlert(req: Request, deps: SendAlertDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });

  const userId = await deps.getUserId(req);
  if (!userId) return json(401, { error: 'Please sign in again.' });

  let body: { alert_id?: unknown; action?: unknown };
  try {
    body = (await req.json()) as { alert_id?: unknown; action?: unknown };
  } catch {
    return json(400, { error: 'Bad request.' });
  }
  // "Is this server ready for alerts, and what is its public key?" Any signed-in family phone may ask.
  if (body.action === 'info') {
    let publicKey: string | null = null;
    try {
      publicKey = await deps.publicKey();
    } catch {
      publicKey = null;
    }
    return json(200, { ready: publicKey !== null, publicKey });
  }
  const alertId = body.alert_id;
  if (typeof alertId !== 'string' || !UUID.test(alertId)) return json(400, { error: 'Bad alert id.' });

  const member = await deps.getMembership(userId);
  if (!member) return json(403, { error: 'This account is not in a family.' });

  const alert = await deps.getAlert(alertId);
  // Same answer for "does not exist" and "belongs to someone else": do not reveal other families.
  if (!alert || alert.household_id !== member.householdId) return json(404, { error: 'Alert not found.' });
  // Only the phone that raised the alert may ask for it to be sent (stops spamming by other members).
  if (alert.created_by !== userId) return json(403, { error: 'Only the person who raised the alert can send it.' });
  if (deps.now() - new Date(alert.created_at).getTime() > MAX_AGE_MS) return json(410, { error: 'This alert is too old.' });
  if (alert.acked_at) return json(200, { push: 0, telegram: 0, answered: true });
  if (alert.notify_count >= MAX_SENDS) return json(429, { error: 'Alert already sent many times.' });

  await deps.bumpNotifyCount(alert.id);

  const urgent = alert.kind === 'help';
  const [subs, chats] = await Promise.all([deps.subscriptions(member.householdId, userId), deps.telegramChats(member.householdId)]);
  const payload = pushPayload(alert);
  const text = telegramText(alert, deps.appUrl);

  const pushResults = await Promise.allSettled(
    subs.map(async (s) => {
      const status = await deps.sendPush(s, payload, urgent);
      if (status === 404 || status === 410) await deps.deleteSubscription(s.endpoint); // phone uninstalled or revoked
      return status >= 200 && status < 300;
    }),
  );
  const telegramResults = await Promise.allSettled(chats.map((c) => deps.sendTelegram(c, text)));

  const ok = (r: PromiseSettledResult<boolean>) => r.status === 'fulfilled' && r.value;
  const push = pushResults.filter(ok).length;
  const telegram = telegramResults.filter(ok).length;
  return json(200, { push, telegram, failed: subs.length + chats.length - push - telegram });
}
