// Edge Function: Telegram calls this when someone messages the family's bot.
// Deploy with verify_jwt = false (Telegram cannot send a login); safety comes from the secret token
// Telegram repeats in a header, which handleTelegram checks.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET. Register once with:
//   https://api.telegram.org/bot<TOKEN>/setWebhook?url=<this function's URL>&secret_token=<SECRET>
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleTelegram, type TelegramDeps } from './logic.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const token = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';

const deps: TelegramDeps = {
  secret: Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '',
  async consumeLink(code) {
    // One statement deletes and returns, so a code can be used only once even if two requests race.
    const { data, error } = await admin.from('telegram_links').delete().eq('code', code).gt('expires_at', new Date().toISOString()).select('household_id').maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const h = await admin.from('households').select('name').eq('id', data.household_id).maybeSingle();
    return { householdId: data.household_id, householdName: h.data?.name ?? 'your family' };
  },
  async addChat(chatId, householdId, title) {
    const { error } = await admin.from('telegram_chats').upsert({ chat_id: chatId, household_id: householdId, title }, { onConflict: 'chat_id' });
    if (error) throw new Error(error.message);
  },
  async removeChat(chatId) {
    const { data, error } = await admin.from('telegram_chats').delete().eq('chat_id', chatId).select('chat_id');
    if (error) throw new Error(error.message);
    return data?.length ?? 0;
  },
  async reply(chatId, text) {
    if (!token) return;
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
  },
};

Deno.serve((req) => handleTelegram(req, deps));
