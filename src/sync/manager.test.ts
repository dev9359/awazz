import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AwaazDB, ensureSeeded } from '../core/db';
import { saveItem } from '../core/store';
import { BackendError } from './backend';
import { encodeConnectionCode } from './config';
import { FakeBackend, FakeServer } from './fakeBackend';
import { SyncManager } from './manager';

const CODE = encodeConnectionCode({ u: 'https://abc.supabase.co', k: 'sb_publishable_' + 'x'.repeat(30) });
const FAST = { syncDebounceMs: 20, retryMs: 25, renotifyMs: 60, helpGiveUpMs: 5000, maxRenotify: 10, ackPollMs: 20 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let server: FakeServer;
let n = 0;

async function phone(opts: { backend?: FakeBackend; db?: AwaazDB } = {}) {
  const db = opts.db ?? new AwaazDB(`mgr-${++n}-${Math.random()}`);
  if (!opts.db) await ensureSeeded(db);
  const backend = opts.backend ?? new FakeBackend(server);
  const m = new SyncManager({ db, loadBackend: async () => backend, timing: FAST });
  await m.init();
  return { m, db, backend };
}

/** Joining a family starts a background sync. Let it finish so tests start from quiet. */
async function settle(m: SyncManager) {
  await wait(10);
  await m.syncNow();
}

async function inFamily(name: string, email: string) {
  const p = await phone();
  await p.m.connect(CODE);
  await p.m.signUp(email, 'password123');
  await p.m.createFamily('Sharma family', name);
  await settle(p.m);
  return p;
}

async function joined(name: string, email: string, code: string) {
  const p = await phone();
  await p.m.connect(CODE);
  await p.m.signUp(email, 'password123');
  await p.m.joinFamily(code, name);
  await settle(p.m);
  return p;
}

beforeEach(() => {
  server = new FakeServer();
});

describe('connecting', () => {
  it('starts unconfigured and refuses a bad code', async () => {
    const { m } = await phone();
    expect(m.getState().phase).toBe('unconfigured');
    await expect(m.connect('hello')).rejects.toThrow(/AWAAZ1/);
    expect(m.getState().phase).toBe('unconfigured');
  });

  it('moves through sign up, creating a family, and inviting', async () => {
    const a = await phone();
    await a.m.connect(CODE);
    expect(a.m.getState().phase).toBe('signed-out');
    expect(a.m.getState().configHost).toBe('abc.supabase.co');
    await a.m.signUp('ravi@example.com', 'password123');
    expect(a.m.getState().phase).toBe('no-family');
    await a.m.createFamily('Sharma family', 'Ravi');
    const s = a.m.getState();
    expect(s.phase).toBe('ready');
    expect(s.household?.name).toBe('Sharma family');
    expect(s.displayName).toBe('Ravi');
    expect(s.members.map((x) => x.displayName)).toEqual(['Ravi']);
  });

  it('lets a second person join with the code, once', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    const code = await a.m.createInvite();
    const b = await phone();
    await b.m.connect(CODE);
    await b.m.signUp('meena@example.com', 'password123');
    await expect(b.m.joinFamily('WRONGCODE1', 'Meena')).rejects.toThrow(/wrong, already used, or has expired/);
    expect(b.m.getState().phase).toBe('no-family');
    await b.m.joinFamily(code, 'Meena');
    expect(b.m.getState().phase).toBe('ready');
    const c = await phone();
    await c.m.connect(CODE);
    await c.m.signUp('sita@example.com', 'password123');
    await expect(c.m.joinFamily(code, 'Sita')).rejects.toThrow(BackendError);
  });

  it('signs back in with the same account', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    await a.m.signOut();
    expect(a.m.getState().phase).toBe('signed-out');
    await expect(a.m.signIn('ravi@example.com', 'wrongpassword')).rejects.toThrow(/Wrong email or password/);
    await a.m.signIn('ravi@example.com', 'password123');
    expect(a.m.getState().phase).toBe('ready');
    expect(a.m.getState().household?.name).toBe('Sharma family');
  });

  it('comes back from a restart without internet', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    server.down = true;
    const again = new SyncManager({ db: a.db, loadBackend: async () => a.backend, timing: FAST });
    await again.init();
    expect(again.getState().phase).toBe('ready');
    expect(again.getState().household?.name).toBe('Sharma family');
  });

  it('forgets the server on disconnect but keeps the tiles', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    await saveItem({ id: 'water', labels: { en: 'My water' } }, a.db);
    await a.m.disconnect();
    expect(a.m.getState().phase).toBe('unconfigured');
    expect((await a.db.items.get('water'))?.labels.en).toBe('My water');
  });
});

describe('keeping phones in step', () => {
  it('shows an edit on the other phone after both sync', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    const b = await joined('Meena', 'meena@example.com', await a.m.createInvite());
    await saveItem({ id: 'water', labels: { en: 'Cold water' } }, a.db);
    await a.m.syncNow();
    expect(a.m.getState().pending).toBe(0);
    expect(a.m.getState().lastSyncAt).not.toBeNull();
    await b.m.syncNow();
    expect((await b.db.items.get('water'))?.labels.en).toBe('Cold water');
  });

  it('syncs the other phone by itself when the server says something changed', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    const b = await joined('Meena', 'meena@example.com', await a.m.createInvite());
    await saveItem({ id: 'water', labels: { en: 'Live edit' } }, a.db);
    await a.m.syncNow();
    await expect
      .poll(async () => (await b.db.items.get('water'))?.labels.en, { timeout: 3000, interval: 50 })
      .toBe('Live edit');
  });

  it('reports a failed sync and recovers', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    await saveItem({ id: 'water', labels: { en: 'Edit' } }, a.db);
    server.down = true;
    await a.m.syncNow();
    expect(a.m.getState().error).toMatch(/No internet/);
    expect(a.m.getState().online).toBe(false);
    expect(a.m.getState().pending).toBe(1);
    server.down = false;
    a.m.setOnline(true);
    await expect.poll(() => a.m.getState().pending, { timeout: 3000, interval: 50 }).toBe(0);
  });

  it('sends only when something is waiting', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    await a.m.syncNow();
    const calls = () => server.families.values().next().value!.remote.pushCalls;
    const before = calls();
    a.m.noteLocalChange();
    await wait(80);
    expect(calls()).toBe(before);
    await saveItem({ id: 'water', labels: { en: 'Edit' } }, a.db);
    a.m.noteLocalChange();
    await expect.poll(calls, { timeout: 3000, interval: 25 }).toBeGreaterThan(before);
  });

  it('removing a member shuts them out', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    const b = await joined('Meena', 'meena@example.com', await a.m.createInvite());
    await a.m.refreshPeople();
    const meena = a.m.getState().members.find((x) => x.displayName === 'Meena')!;
    await a.m.removeMember(meena.userId);
    expect(a.m.getState().members.map((x) => x.displayName)).toEqual(['Ravi']);
    await b.m.syncNow();
    expect(b.m.getState().phase).toBe('no-family');
  });

  it('leaving a family keeps the tiles', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    await saveItem({ id: 'water', labels: { en: 'Mine' } }, a.db);
    await a.m.leaveFamily();
    expect(a.m.getState().phase).toBe('no-family');
    expect((await a.db.items.get('water'))?.labels.en).toBe('Mine');
  });
});

describe('HELP', () => {
  async function pair() {
    const a = await inFamily('Ravi', 'ravi@example.com'); // the patient's phone
    const b = await joined('Meena', 'meena@example.com', await a.m.createInvite());
    // Meena's phone has notifications on
    await b.backend.savePushSubscription({ endpoint: 'https://push/meena', p256dh: 'p', auth: 'a', userAgent: 'x' });
    return { a, b };
  }

  it('tells the patient phone nothing was sent when it is not connected', async () => {
    const { m } = await phone();
    m.startHelp();
    expect(m.getState().help.state).toBe('not-connected');
  });

  it('alerts the family and shows how many were told', async () => {
    const { a, b } = await pair();
    a.m.startHelp();
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sent');
    const h = a.m.getState().help;
    expect(h.state === 'sent' && h.notified).toBe(1);
    expect(server.sent[0].push).toEqual(['https://push/meena']);
    await b.m.refreshAlerts();
    expect(b.m.incoming().map((x) => x.createdByName)).toEqual(['Ravi']);
    expect(a.m.incoming()).toHaveLength(0); // not shown to the sender
    a.m.stopHelp();
  });

  it('says so when nobody has notifications on', async () => {
    const a = await inFamily('Ravi', 'ravi@example.com');
    a.m.startHelp();
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sent');
    const h = a.m.getState().help;
    expect(h.state === 'sent' && h.notified).toBe(0);
    a.m.stopHelp();
  });

  it('shows who is coming once a family member answers', async () => {
    const { a, b } = await pair();
    a.m.startHelp();
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sent');
    await b.m.refreshAlerts();
    await b.m.acknowledge(b.m.incoming()[0].id);
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('acked');
    const h = a.m.getState().help;
    expect(h.state === 'acked' && h.by).toBe('Meena');
    expect(b.m.incoming()).toHaveLength(0);
  });

  it('keeps trying while the internet is down, then gets through', async () => {
    const { a } = await pair();
    server.down = true;
    a.m.startHelp();
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sending');
    await wait(120);
    const h1 = a.m.getState().help;
    expect(h1.state === 'sending' && h1.tries).toBeGreaterThan(1);
    expect(server.sent).toHaveLength(0);
    server.down = false;
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sent');
    expect(server.sent.length).toBeGreaterThan(0);
    a.m.stopHelp();
  });

  it('retries the notification step if only that failed, without making a second alert', async () => {
    const { a } = await pair();
    server.failSend = 2;
    a.m.startHelp();
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sent');
    expect(server.families.values().next().value!.alerts.filter((x) => x.kind === 'help')).toHaveLength(1);
    a.m.stopHelp();
  });

  it('nudges the family again until someone answers, then stops', async () => {
    const { a, b } = await pair();
    a.m.startHelp();
    await expect.poll(() => server.sent.length, { timeout: 4000, interval: 20 }).toBeGreaterThanOrEqual(3);
    await b.m.refreshAlerts();
    await b.m.acknowledge(b.m.incoming()[0].id);
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('acked');
    const count = server.sent.length;
    await wait(200);
    expect(server.sent.length).toBe(count);
  });

  it('stops everything when the patient says "I am here"', async () => {
    const { a } = await pair();
    a.m.startHelp();
    await expect.poll(() => a.m.getState().help.state, { timeout: 3000, interval: 20 }).toBe('sent');
    a.m.stopHelp();
    expect(a.m.getState().help.state).toBe('idle');
    const count = server.sent.length;
    await wait(250);
    expect(server.sent.length).toBe(count);
  });

  it('test alerts reach other phones but are marked as tests', async () => {
    const { a, b } = await pair();
    const r = await a.m.sendTest();
    expect(r.push).toBe(1);
    await b.m.refreshAlerts();
    expect(b.m.incoming()[0].kind).toBe('test');
  });
});

describe('alerts on a family phone', () => {
  const SERVER_KEY = 'B' + 'k'.repeat(86);

  function pushApiFake() {
    const used: string[] = [];
    let sub: { endpoint: string; p256dh: string; auth: string } | null = null;
    let perm: NotificationPermission = 'default';
    return {
      used,
      api: {
        supported: () => true,
        permission: () => perm,
        request: async (): Promise<NotificationPermission> => (perm = 'granted'),
        subscribe: async (key: string) => {
          used.push(key);
          sub = { endpoint: `https://push.example/${used.length}`, p256dh: 'p', auth: 'a' };
          return sub;
        },
        current: async () => sub,
        unsubscribe: async () => {
          const e = sub?.endpoint ?? null;
          sub = null;
          return e;
        },
      },
    };
  }

  async function familyPhone(codeText: string) {
    const fake = pushApiFake();
    const db = new AwaazDB(`mgr-${++n}-${Math.random()}`);
    await ensureSeeded(db);
    const backend = new FakeBackend(server);
    const m = new SyncManager({ db, loadBackend: async () => backend, timing: FAST, pushApi: fake.api });
    await m.init();
    await m.connect(codeText);
    await m.signUp(`a${n}@example.com`, 'password123');
    await m.createFamily('Sharma family', 'Ravi');
    await settle(m);
    return { m, fake, backend };
  }

  it('uses the key the server hands out when the connection code has none', async () => {
    server.pushKey = SERVER_KEY;
    const { m, fake } = await familyPhone(CODE);
    await m.refreshPush();
    expect(m.getState().push).toBe('off');
    await m.enablePush();
    expect(m.getState().push).toBe('on');
    expect(fake.used).toEqual([SERVER_KEY]);
    expect(server.families.values().next().value!.subs).toHaveLength(1);
  });

  it('prefers the key in the connection code', async () => {
    server.pushKey = SERVER_KEY;
    const own = 'B' + 'c'.repeat(86);
    const { m, fake } = await familyPhone(encodeConnectionCode({ u: 'https://abc.supabase.co', k: 'sb_publishable_' + 'x'.repeat(30), v: own }));
    await m.enablePush();
    expect(fake.used).toEqual([own]);
  });

  it('says the server is not ready when it has no key, and recovers once it has one', async () => {
    server.pushKey = null;
    const { m, fake } = await familyPhone(CODE);
    await m.refreshPush();
    expect(m.getState().push).toBe('no-key');
    await expect(m.enablePush()).rejects.toThrow(/not set up for alerts/);
    expect(fake.used).toEqual([]);
    // a connection change forgets the old answer
    await m.disconnect();
    server.pushKey = SERVER_KEY;
    await m.connect(CODE);
    await m.signIn(`a${n}@example.com`, 'password123');
    await m.refreshPush();
    expect(m.getState().push).toBe('off');
  });
});
