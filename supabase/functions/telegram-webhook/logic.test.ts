import { describe, expect, it } from 'vitest';
import { handleTelegram, type TelegramDeps } from './logic';

function setup(over: Partial<TelegramDeps> = {}) {
  const log = { replies: [] as string[], added: [] as [number, string, string][], removed: [] as number[], consumed: [] as string[] };
  const deps: TelegramDeps = {
    secret: 's3cret-value',
    consumeLink: async (code) => {
      log.consumed.push(code);
      return code === 'GOODCODE' ? { householdId: 'fam1', householdName: 'Sharma family' } : null;
    },
    addChat: async (c, h, t) => void log.added.push([c, h, t]),
    removeChat: async (c) => (log.removed.push(c), c === 42 ? 1 : 0),
    reply: async (_c, t) => void log.replies.push(t),
    ...over,
  };
  return { deps, log };
}

const send = (deps: TelegramDeps, text: string, opts: { secret?: string; chat?: object; method?: string; raw?: string } = {}) =>
  handleTelegram(
    new Request('https://x/telegram', {
      method: opts.method ?? 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': opts.secret ?? 's3cret-value' },
      body: opts.method === 'GET' ? undefined : (opts.raw ?? JSON.stringify({ message: { text, chat: opts.chat ?? { id: 42, first_name: 'Meena' } } })),
    }),
    deps,
  );

describe('telegram webhook', () => {
  it('rejects requests without the right secret', async () => {
    const { deps, log } = setup();
    expect((await send(deps, '/start GOODCODE', { secret: 'wrong' })).status).toBe(401);
    expect((await send(deps, '/start GOODCODE', { secret: '' })).status).toBe(401);
    expect((await send(setup({ secret: '' }).deps, '/start GOODCODE', { secret: '' })).status).toBe(401);
    expect(log.consumed).toEqual([]);
  });

  it('rejects other methods', async () => {
    expect((await send(setup().deps, '', { method: 'GET' })).status).toBe(405);
  });

  it('links a chat with a good code', async () => {
    const { deps, log } = setup();
    const res = await send(deps, '/start goodcode');
    expect(res.status).toBe(200);
    expect(log.added).toEqual([[42, 'fam1', 'Meena']]);
    expect(log.replies[0]).toContain('Linked to “Sharma family”');
  });

  it('works in groups, where the command carries the bot name and the title is the group name', async () => {
    const { deps, log } = setup();
    await send(deps, '/start@AwaazFamilyBot GOODCODE', { chat: { id: -1001234567890, title: 'Family group', type: 'supergroup' } });
    expect(log.added).toEqual([[-1001234567890, 'fam1', 'Family group']]);
  });

  it('says what is wrong with a bad code and links nothing', async () => {
    const { deps, log } = setup();
    await send(deps, '/start NOPENOPE');
    expect(log.added).toEqual([]);
    expect(log.replies[0]).toContain('wrong or has expired');
  });

  it('explains how to link when no code is given', async () => {
    const { deps, log } = setup();
    await send(deps, '/start');
    expect(log.replies[0]).toContain('Link a Telegram chat');
    expect(log.consumed).toEqual([]);
  });

  it('stops alerts on /stop', async () => {
    const { deps, log } = setup();
    await send(deps, '/stop');
    expect(log.removed).toEqual([42]);
    expect(log.replies[0]).toContain('Stopped');
    await send(deps, '/stop', { chat: { id: 7 } });
    expect(log.replies[1]).toContain('not linked');
  });

  it('ignores everything else, including junk, and always answers 200', async () => {
    const { deps, log } = setup();
    expect((await send(deps, 'hello there')).status).toBe(200);
    expect((await send(deps, '', { raw: 'not json' })).status).toBe(200);
    expect((await send(deps, '', { raw: JSON.stringify({ edited_message: {} }) })).status).toBe(200);
    expect((await send(deps, '/start GOODCODE', { chat: { id: 'abc' } })).status).toBe(200);
    expect(log.added).toEqual([]);
    expect(log.replies).toEqual([]);
  });

  it('answers 200 even when the database fails, so Telegram does not retry in a loop', async () => {
    const { deps } = setup({ consumeLink: async () => { throw new Error('db down'); } });
    expect((await send(deps, '/start GOODCODE')).status).toBe(200);
  });
});
