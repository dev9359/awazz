import { describe, expect, it } from 'vitest';
import { handleSendAlert, pushPayload, telegramText, type AlertRecord, type PushSub, type SendAlertDeps } from './logic';

const ALERT_ID = '11111111-1111-4111-8111-111111111111';
const NOW = Date.parse('2026-12-11T12:00:00Z');

function setup(over: Partial<SendAlertDeps> = {}, alertOver: Partial<AlertRecord> = {}) {
  const calls = { push: [] as string[], telegram: [] as number[], deleted: [] as string[], bumped: 0, subsFor: '' };
  const subs: PushSub[] = [
    { endpoint: 'https://fcm/meena', p256dh: 'p', auth: 'a' },
    { endpoint: 'https://apple/sita', p256dh: 'p', auth: 'a' },
  ];
  const alert: AlertRecord = {
    id: ALERT_ID,
    household_id: 'fam1',
    kind: 'help',
    created_by: 'ravi',
    created_by_name: 'Ravi',
    created_at: new Date(NOW - 5_000).toISOString(),
    acked_at: null,
    notify_count: 0,
    ...alertOver,
  };
  const deps: SendAlertDeps = {
    getUserId: async () => 'ravi',
    getMembership: async (u) => (u === 'ravi' ? { householdId: 'fam1', displayName: 'Ravi' } : null),
    getAlert: async (id) => (id === ALERT_ID ? alert : null),
    bumpNotifyCount: async () => void calls.bumped++,
    subscriptions: async (h, except) => {
      calls.subsFor = `${h}/${except}`;
      return subs;
    },
    deleteSubscription: async (e) => void calls.deleted.push(e),
    telegramChats: async () => [111, 222],
    sendPush: async (s) => {
      calls.push.push(s.endpoint);
      return 201;
    },
    sendTelegram: async (c) => {
      calls.telegram.push(c);
      return true;
    },
    publicKey: async () => 'BPUBLICKEY',
    now: () => NOW,
    appUrl: 'https://example.github.io/awaaz/',
    ...over,
  };
  return { deps, calls };
}

const post = (body: unknown, method = 'POST') =>
  new Request('https://x/send-alert', { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body) : undefined });

describe('send-alert', () => {
  it('sends to every other phone and Telegram chat', async () => {
    const { deps, calls } = setup();
    const res = await handleSendAlert(post({ alert_id: ALERT_ID }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ push: 2, telegram: 2, failed: 0 });
    expect(calls.push).toEqual(['https://fcm/meena', 'https://apple/sita']);
    expect(calls.telegram).toEqual([111, 222]);
    expect(calls.subsFor).toBe('fam1/ravi'); // the sender's own phone is left out
    expect(calls.bumped).toBe(1);
  });

  it('tells a signed-in phone the public key, and that the server is ready', async () => {
    const { deps, calls } = setup();
    const res = await handleSendAlert(post({ action: 'info' }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ready: true, publicKey: 'BPUBLICKEY' });
    expect(calls.bumped).toBe(0);
    expect(calls.push).toEqual([]);
  });

  it('says not ready, without failing, when the server has no usable key', async () => {
    const { deps } = setup({ publicKey: async () => { throw new Error('VAPID_KEYS missing'); } });
    const res = await handleSendAlert(post({ action: 'info' }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ready: false, publicKey: null });
  });

  it('does not give the key to someone who is not signed in', async () => {
    const res = await handleSendAlert(post({ action: 'info' }), setup({ getUserId: async () => null }).deps);
    expect(res.status).toBe(401);
  });

  it('answers the browser pre-flight request', async () => {
    const { deps } = setup();
    const res = await handleSendAlert(post(null, 'OPTIONS'), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
  });

  it('refuses without sign-in, wrong method, bad body', async () => {
    expect((await handleSendAlert(post({ alert_id: ALERT_ID }), setup({ getUserId: async () => null }).deps)).status).toBe(401);
    expect((await handleSendAlert(post(null, 'GET'), setup().deps)).status).toBe(405);
    expect((await handleSendAlert(post({ alert_id: 'nope' }), setup().deps)).status).toBe(400);
    expect((await handleSendAlert(new Request('https://x', { method: 'POST', body: 'not json' }), setup().deps)).status).toBe(400);
  });

  it('refuses accounts that are not in a family', async () => {
    expect((await handleSendAlert(post({ alert_id: ALERT_ID }), setup({ getUserId: async () => 'stranger' }).deps)).status).toBe(403);
  });

  it('does not reveal or send another family’s alert', async () => {
    const { deps, calls } = setup({}, { household_id: 'other-family' });
    const res = await handleSendAlert(post({ alert_id: ALERT_ID }), deps);
    expect(res.status).toBe(404);
    expect(calls.push).toEqual([]);
    expect(calls.telegram).toEqual([]);
  });

  it('only the person who raised the alert can send it', async () => {
    const { deps, calls } = setup({}, { created_by: 'meena' });
    expect((await handleSendAlert(post({ alert_id: ALERT_ID }), deps)).status).toBe(403);
    expect(calls.push).toEqual([]);
  });

  it('refuses old alerts, answered alerts, and endless repeats', async () => {
    const old = setup({}, { created_at: new Date(NOW - 16 * 60_000).toISOString() });
    expect((await handleSendAlert(post({ alert_id: ALERT_ID }), old.deps)).status).toBe(410);
    const answered = setup({}, { acked_at: new Date(NOW - 1000).toISOString() });
    const res = await handleSendAlert(post({ alert_id: ALERT_ID }), answered.deps);
    expect(await res.json()).toEqual({ push: 0, telegram: 0, answered: true });
    expect(answered.calls.push).toEqual([]);
    const many = setup({}, { notify_count: 12 });
    expect((await handleSendAlert(post({ alert_id: ALERT_ID }), many.deps)).status).toBe(429);
  });

  it('removes phones the push service says are gone, and counts failures honestly', async () => {
    const statuses: Record<string, number> = { 'https://fcm/meena': 410, 'https://apple/sita': 500 };
    const { deps, calls } = setup({
      sendPush: async (s) => statuses[s.endpoint],
      sendTelegram: async (c) => c === 111,
    });
    const res = await handleSendAlert(post({ alert_id: ALERT_ID }), deps);
    expect(await res.json()).toEqual({ push: 0, telegram: 1, failed: 3 });
    expect(calls.deleted).toEqual(['https://fcm/meena']); // 410 gone; a 500 is kept for next time
  });

  it('one broken phone does not stop the others', async () => {
    const { deps } = setup({
      sendPush: async (s) => {
        if (s.endpoint === 'https://fcm/meena') throw new Error('network');
        return 201;
      },
    });
    const res = await handleSendAlert(post({ alert_id: ALERT_ID }), deps);
    expect(await res.json()).toEqual({ push: 1, telegram: 2, failed: 1 });
  });

  it('marks test alerts as not urgent', async () => {
    let urgent: boolean | undefined;
    const { deps } = setup({ sendPush: async (_s, _p, u) => ((urgent = u), 201) }, { kind: 'test' });
    await handleSendAlert(post({ alert_id: ALERT_ID }), deps);
    expect(urgent).toBe(false);
  });
});

describe('messages', () => {
  const base: AlertRecord = {
    id: ALERT_ID, household_id: 'f', kind: 'help', created_by: 'u', created_by_name: 'Ravi', created_at: '', acked_at: null, notify_count: 0,
  };
  it('push payload names who needs help', () => {
    expect(JSON.parse(pushPayload(base))).toEqual({ title: 'HELP: Ravi needs you', body: 'Open Awaaz and tap “I’m coming”.', kind: 'help', alertId: ALERT_ID });
    expect(JSON.parse(pushPayload({ ...base, kind: 'test' })).title).toBe('Test alert from Ravi');
  });
  it('telegram message is English and Hindi with the app link', () => {
    const t = telegramText(base, 'https://x.example/awaaz/');
    expect(t).toContain('HELP: Ravi needs help now');
    expect(t).toContain('https://x.example/awaaz/');
    expect(t).toContain('मदद चाहिए');
  });
  it('control characters and huge names are tamed', () => {
    const t = JSON.parse(pushPayload({ ...base, created_by_name: 'Ra\nvi' + 'x'.repeat(200) }));
    expect(t.title.length).toBeLessThan(90);
    expect(t.title).not.toContain('\n');
    expect(JSON.parse(pushPayload({ ...base, created_by_name: '  ' })).title).toBe('HELP: Someone needs you');
  });
});
