/**
 * Telegram bot webhook: lets a family chat or group be linked to the family's alerts.
 * Pure logic; index.ts connects it to Supabase and the Telegram Bot API.
 */

export interface TelegramDeps {
  /** The secret_token given to Telegram's setWebhook. Telegram repeats it in a header on every call. */
  secret: string;
  /** Use up a link code. null when wrong or expired. */
  consumeLink(code: string): Promise<{ householdId: string; householdName: string } | null>;
  addChat(chatId: number, householdId: string, title: string): Promise<void>;
  /** number of chats removed */
  removeChat(chatId: number): Promise<number>;
  reply(chatId: number, text: string): Promise<void>;
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

interface Update {
  message?: { text?: unknown; chat?: { id?: unknown; title?: unknown; first_name?: unknown; type?: unknown } };
}

export async function handleTelegram(req: Request, deps: TelegramDeps): Promise<Response> {
  if (req.method !== 'POST') return new Response('Use POST.', { status: 405 });
  if (!sameSecret(req.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '', deps.secret)) {
    return new Response('Unauthorized', { status: 401 });
  }

  let update: Update;
  try {
    update = (await req.json()) as Update;
  } catch {
    return new Response('ok'); // nothing to do; answering 200 stops Telegram retrying junk
  }
  const text = typeof update.message?.text === 'string' ? update.message.text.trim() : '';
  const chatId = update.message?.chat?.id;
  if (!text || typeof chatId !== 'number' || !Number.isSafeInteger(chatId)) return new Response('ok');
  const title = String(update.message?.chat?.title ?? update.message?.chat?.first_name ?? 'Telegram chat').slice(0, 100);

  try {
    const start = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9]{6,16}))?\s*$/.exec(text);
    if (start) {
      const code = start[1]?.toUpperCase();
      if (!code) {
        await deps.reply(chatId, 'To link this chat to your family’s Awaaz alerts: open Awaaz → Family & sync → “Link a Telegram chat”, then send /start CODE here.');
        return new Response('ok');
      }
      const link = await deps.consumeLink(code);
      if (!link) {
        await deps.reply(chatId, 'That code is wrong or has expired. Make a new one in Awaaz → Family & sync → “Link a Telegram chat”.');
        return new Response('ok');
      }
      await deps.addChat(chatId, link.householdId, title);
      await deps.reply(chatId, `✅ Linked to “${link.householdName}”. HELP alerts will appear here. Send /stop to stop.`);
      return new Response('ok');
    }
    if (/^\/stop(?:@\w+)?$/.test(text)) {
      const n = await deps.removeChat(chatId);
      await deps.reply(chatId, n > 0 ? 'Stopped. This chat will no longer get alerts.' : 'This chat was not linked.');
    }
  } catch {
    /* answer 200 anyway so Telegram does not hammer us with retries */
  }
  return new Response('ok');
}
