/**
 * Sync manager: the one place that knows whether this phone is connected to a family,
 * keeps data in step, and sends HELP alerts. The screens only read its state and call
 * its methods. It depends on a `Backend` (real or fake), never on Supabase directly.
 */
import Dexie from 'dexie';
import { db as defaultDb, type AwaazDB } from '../core/db';
import { BackendError, type AlertRow, type Backend, type Member } from './backend';
import { decodeConnectionCode, encodeConnectionCode, validateConfig, type ConnectionConfig } from './config';
import { countPending, resetSyncState, syncOnce } from './engine';

export type Phase = 'loading' | 'unconfigured' | 'signed-out' | 'no-family' | 'ready';
export type PushState = 'unsupported' | 'no-key' | 'denied' | 'off' | 'on';

export type HelpState =
  | { state: 'idle' }
  /** This phone is not connected to a family: nothing was sent. */
  | { state: 'not-connected' }
  | { state: 'sending'; tries: number; error?: string }
  | { state: 'sent'; alertId: string; notified: number; at: number }
  | { state: 'acked'; alertId: string; by: string };

export interface SyncState {
  phase: Phase;
  online: boolean;
  syncing: boolean;
  lastSyncAt: number | null;
  /** Last problem while syncing, in words. */
  error: string | null;
  /** Changes on this phone the server has not seen yet. */
  pending: number;
  email: string | null;
  userId: string | null;
  household: { id: string; name: string } | null;
  displayName: string | null;
  members: Member[];
  alerts: AlertRow[];
  push: PushState;
  telegramChats: number;
  help: HelpState;
  configHost: string | null;
  hasVapid: boolean;
}

interface Identity {
  userId: string;
  email: string;
  household: { id: string; name: string };
  displayName: string;
}

export interface ManagerDeps {
  db?: AwaazDB;
  loadBackend: (cfg: ConnectionConfig) => Promise<Backend>;
  envConfig?: () => ConnectionConfig | null;
  now?: () => number;
  /** Seconds are shortened in tests. */
  timing?: Partial<Timing>;
  /** Browser pieces for push notifications. Absent in tests. */
  pushApi?: PushApi;
}

export interface PushApi {
  supported(): boolean;
  permission(): NotificationPermission;
  request(): Promise<NotificationPermission>;
  subscribe(vapidPublicKey: string): Promise<{ endpoint: string; p256dh: string; auth: string }>;
  current(): Promise<{ endpoint: string; p256dh: string; auth: string } | null>;
  unsubscribe(): Promise<string | null>;
}

interface Timing {
  syncDebounceMs: number;
  retryMs: number;
  renotifyMs: number;
  helpGiveUpMs: number;
  maxRenotify: number;
  ackPollMs: number;
}

const DEFAULT_TIMING: Timing = {
  syncDebounceMs: 3000,
  retryMs: 10_000,
  renotifyMs: 60_000,
  helpGiveUpMs: 5 * 60_000,
  maxRenotify: 10,
  ackPollMs: 15_000,
};

const INITIAL: SyncState = {
  phase: 'loading',
  online: true,
  syncing: false,
  lastSyncAt: null,
  error: null,
  pending: 0,
  email: null,
  userId: null,
  household: null,
  displayName: null,
  members: [],
  alerts: [],
  push: 'off',
  telegramChats: 0,
  help: { state: 'idle' },
  configHost: null,
  hasVapid: false,
};

function msg(e: unknown, fallback = 'Something went wrong.'): string {
  return e instanceof BackendError ? e.message : e instanceof Error && e.message ? e.message : fallback;
}

export class SyncManager {
  private state: SyncState = { ...INITIAL };
  private listeners = new Set<() => void>();
  private backend: Backend | null = null;
  private cfg: ConnectionConfig | null = null;
  /** The server's own notification key, asked for once per connection. */
  private serverPushKey: string | null = null;
  private unsubscribe: (() => void) | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private helpToken = 0;
  private helpTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly db: AwaazDB;
  private readonly t: Timing;
  private readonly now: () => number;

  constructor(private deps: ManagerDeps) {
    this.db = deps.db ?? defaultDb;
    this.t = { ...DEFAULT_TIMING, ...deps.timing };
    this.now = deps.now ?? Date.now;
  }

  // ------------------------------------------------------------ store plumbing
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = (): SyncState => this.state;

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  // ------------------------------------------------------------ start up
  /** Load saved settings and, if the phone was connected before, pick up where it left off. */
  async init(): Promise<void> {
    const saved = (await this.db.kv.get('syncConfig'))?.value as ConnectionConfig | undefined;
    let cfg: ConnectionConfig | null = null;
    try {
      cfg = saved ? validateConfig(saved) : (this.deps.envConfig?.() ?? null);
    } catch {
      cfg = null;
    }
    if (!cfg) {
      this.cfg = null;
      this.backend = null;
      this.set({ ...INITIAL, phase: 'unconfigured', online: this.state.online });
      return;
    }
    this.cfg = cfg;
    this.set({ configHost: new URL(cfg.u).host, hasVapid: !!cfg.v });
    this.backend = await this.deps.loadBackend(cfg);

    const cached = (await this.db.kv.get('syncIdentity'))?.value as Identity | undefined;
    if (cached) {
      // Work offline from what we knew; confirm in the background.
      this.applyIdentity(cached);
      this.set({ phase: 'ready' });
      this.enterReady();
      void this.verifySession();
      return;
    }
    await this.resolveSession();
  }

  private applyIdentity(i: Identity) {
    this.set({ email: i.email, userId: i.userId, household: i.household, displayName: i.displayName });
  }

  /** Ask the server who we are. Offline is not an answer. */
  private async resolveSession(): Promise<void> {
    const b = this.backend!;
    try {
      const s = await b.getSession();
      if (!s) {
        this.set({ phase: 'signed-out', email: null, userId: null, household: null, displayName: null });
        return;
      }
      const m = await b.getMembership();
      if (!m) {
        this.set({ phase: 'no-family', email: s.email, userId: s.userId, household: null, displayName: null });
        return;
      }
      const id: Identity = { userId: s.userId, email: s.email, household: m.household, displayName: m.displayName };
      await this.db.kv.put({ key: 'syncIdentity', value: id });
      const prev = (await this.db.kv.get('syncHousehold'))?.value;
      if (prev !== m.household.id) {
        await resetSyncState(this.db);
        await this.db.kv.put({ key: 'syncHousehold', value: m.household.id });
      }
      this.applyIdentity(id);
      this.set({ phase: 'ready', error: null });
      this.enterReady();
    } catch (e) {
      if (e instanceof BackendError && e.code === 'offline') {
        this.set({ phase: this.state.household ? 'ready' : 'signed-out', online: false, error: e.message });
        return;
      }
      this.set({ error: msg(e) });
      throw e;
    }
  }

  private async verifySession(): Promise<void> {
    try {
      const s = await this.backend!.getSession();
      if (!s) {
        await this.forgetIdentity();
        this.set({ phase: 'signed-out' });
        return;
      }
      const m = await this.backend!.getMembership();
      if (!m) {
        await this.forgetIdentity();
        this.set({ phase: 'no-family', email: s.email, userId: s.userId });
        return;
      }
      const id: Identity = { userId: s.userId, email: s.email, household: m.household, displayName: m.displayName };
      await this.db.kv.put({ key: 'syncIdentity', value: id });
      this.applyIdentity(id);
    } catch {
      /* offline: keep working from what we knew */
    }
  }

  private async forgetIdentity() {
    this.leaveReady();
    await this.db.kv.delete('syncIdentity');
    await resetSyncState(this.db);
    this.set({ household: null, displayName: null, members: [], alerts: [], pending: 0, lastSyncAt: null });
  }

  private enterReady() {
    const b = this.backend!;
    const hid = this.state.household!.id;
    this.unsubscribe?.();
    this.unsubscribe = b.subscribe(hid, {
      onRecords: () => this.scheduleSync(400),
      onAlert: (a) => this.onAlert(a),
    });
    void this.refreshPeople();
    void this.refreshAlerts();
    void this.refreshPush();
    this.scheduleSync(0);
  }

  private leaveReady() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
  }

  // ------------------------------------------------------------ connect / accounts
  async connect(codeText: string): Promise<void> {
    const cfg = decodeConnectionCode(codeText);
    this.serverPushKey = null;
    await this.db.kv.put({ key: 'syncConfig', value: cfg });
    await this.init();
  }

  /** The code other family phones paste to connect to the same server. Public by design. */
  getConnectionCode(): string | null {
    return this.cfg ? encodeConnectionCode(this.cfg) : null;
  }

  async disconnect(): Promise<void> {
    this.stopHelp();
    try {
      await this.backend?.signOut();
    } catch {
      /* ignore */
    }
    this.leaveReady();
    await this.db.kv.delete('syncConfig');
    await this.db.kv.delete('syncIdentity');
    await this.db.kv.delete('syncHousehold');
    await resetSyncState(this.db);
    this.backend = null;
    this.cfg = null;
    this.serverPushKey = null;
    this.set({ ...INITIAL, phase: 'unconfigured', online: this.state.online });
  }

  async signUp(email: string, password: string): Promise<void> {
    await this.need().signUp(email.trim(), password);
    await this.resolveSession();
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.need().signIn(email.trim(), password);
    await this.resolveSession();
  }

  async signOut(): Promise<void> {
    this.stopHelp();
    await this.dropPushOnThisPhone();
    try {
      await this.backend?.signOut();
    } catch {
      /* ignore */
    }
    await this.forgetIdentity();
    await this.db.kv.delete('syncHousehold');
    this.set({ phase: 'signed-out', email: null, userId: null });
  }

  async createFamily(familyName: string, displayName: string): Promise<void> {
    await this.need().createHousehold(familyName.trim(), displayName.trim());
    await this.resolveSession();
  }

  async joinFamily(code: string, displayName: string): Promise<void> {
    const ok = await this.need().joinHousehold(code, displayName.trim());
    if (!ok) throw new BackendError('That code is wrong, already used, or has expired. Ask for a new one.', 'invalid_invite');
    await this.resolveSession();
  }

  async leaveFamily(): Promise<void> {
    const id = this.state.userId;
    if (!id) return;
    this.stopHelp();
    await this.dropPushOnThisPhone();
    await this.need().removeMember(id);
    await this.forgetIdentity();
    await this.db.kv.delete('syncHousehold');
    this.set({ phase: 'no-family' });
  }

  async createInvite(): Promise<string> {
    return this.need().createInvite();
  }

  async removeMember(userId: string): Promise<void> {
    if (userId === this.state.userId) return this.leaveFamily();
    await this.need().removeMember(userId);
    await this.refreshPeople();
  }

  async renameMe(name: string): Promise<void> {
    await this.need().renameMe(name.trim());
    const id = (await this.db.kv.get('syncIdentity'))?.value as Identity | undefined;
    if (id) await this.db.kv.put({ key: 'syncIdentity', value: { ...id, displayName: name.trim() } });
    this.set({ displayName: name.trim() });
    await this.refreshPeople();
  }

  private need(): Backend {
    if (!this.backend) throw new BackendError('Not connected to a server yet.', 'not_configured');
    return this.backend;
  }

  async refreshPeople(): Promise<void> {
    if (!this.backend || this.state.phase !== 'ready') return;
    try {
      const [members, telegramChats] = await Promise.all([this.backend.listMembers(), this.backend.countTelegramChats()]);
      this.set({ members, telegramChats });
    } catch {
      /* shown next time */
    }
  }

  // ------------------------------------------------------------ syncing
  setOnline(online: boolean) {
    if (online === this.state.online) return;
    this.set({ online });
    if (online) this.scheduleSync(0);
  }

  /** Call when local data changed (debounced). */
  noteLocalChange() {
    this.scheduleSync(this.t.syncDebounceMs, true);
  }

  scheduleSync(delayMs: number, onlyIfPending = false) {
    if (this.state.phase !== 'ready') return;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(async () => {
      this.syncTimer = null;
      if (onlyIfPending && (await countPending(this.db)) === 0) {
        this.set({ pending: 0 });
        return;
      }
      void this.syncNow();
    }, delayMs);
  }

  /** Runs one full sync and resolves when it is finished. Calls queue up, one at a time. */
  async syncNow(): Promise<void> {
    while (this.inFlight) await this.inFlight;
    if (!this.backend || this.state.phase !== 'ready' || !this.state.household) return;
    this.inFlight = this.runSync().finally(() => {
      this.inFlight = null;
    });
    await this.inFlight;
  }

  private async runSync(): Promise<void> {
    const b = this.backend!;
    this.set({ syncing: true, error: null });
    try {
      await syncOnce(b.remote(this.state.household!.id), this.db);
      this.set({ lastSyncAt: this.now(), online: true, pending: await countPending(this.db) });
    } catch (e) {
      const be = e instanceof BackendError ? e : null;
      const patch: Partial<SyncState> = { error: msg(e, 'Sync failed.'), pending: await countPending(this.db).catch(() => 0) };
      if (be?.code === 'offline') patch.online = false;
      if (be?.code === 'signed_out') patch.phase = 'signed-out';
      if (be?.code === 'not_in_family') patch.phase = 'no-family';
      this.set(patch);
    } finally {
      this.set({ syncing: false });
    }
  }

  // ------------------------------------------------------------ alerts (family side)
  async refreshAlerts(): Promise<void> {
    if (!this.backend || this.state.phase !== 'ready') return;
    try {
      this.set({ alerts: await this.backend.listAlerts(30) });
    } catch {
      /* ignore */
    }
  }

  private onAlert(a: AlertRow) {
    const rest = this.state.alerts.filter((x) => x.id !== a.id);
    this.set({ alerts: [a, ...rest].sort((x, y) => y.createdAt - x.createdAt).slice(0, 30) });
    const h = this.state.help;
    if ((h.state === 'sent' || h.state === 'sending') && a.ackedAt && a.ackedByName) {
      const mine = h.state === 'sent' ? h.alertId === a.id : true;
      if (mine && a.createdBy === this.state.userId) this.set({ help: { state: 'acked', alertId: a.id, by: a.ackedByName } });
    }
  }

  async acknowledge(id: string): Promise<void> {
    await this.need().ackAlert(id);
    await this.refreshAlerts();
  }

  async sendTest(): Promise<{ push: number; telegram: number }> {
    const b = this.need();
    const id = await b.raiseAlert('test');
    return b.sendAlert(id);
  }

  /** Alerts from other people that nobody has answered yet. */
  incoming(): AlertRow[] {
    const cutoff = this.now() - 30 * 60_000;
    return this.state.alerts.filter((a) => !a.ackedAt && a.createdBy !== this.state.userId && a.createdAt > cutoff);
  }

  // ------------------------------------------------------------ HELP (patient side)
  /** Called the moment HELP is confirmed. Never throws: the local alarm does not depend on this. */
  startHelp(): void {
    this.stopHelp();
    if (this.state.phase !== 'ready' || !this.backend) {
      this.set({ help: { state: 'not-connected' } });
      return;
    }
    const token = ++this.helpToken;
    const started = this.now();
    this.set({ help: { state: 'sending', tries: 0 } });
    void this.helpLoop(token, started);
  }

  stopHelp(): void {
    this.helpToken++;
    for (const t of this.helpTimers) clearTimeout(t);
    this.helpTimers.clear();
    if (this.state.help.state !== 'idle') this.set({ help: { state: 'idle' } });
  }

  private sleep(ms: number, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.helpTimers.delete(t);
        resolve(token === this.helpToken);
      }, ms);
      this.helpTimers.add(t);
    });
  }

  private async helpLoop(token: number, started: number): Promise<void> {
    const b = this.backend!;
    let tries = 0;
    let alertId: string | null = null;
    // 1. get the alert to the server and the first notification out
    while (token === this.helpToken) {
      try {
        alertId = alertId ?? (await b.raiseAlert('help'));
        const r = await b.sendAlert(alertId);
        if (token !== this.helpToken) return;
        this.set({ help: { state: 'sent', alertId, notified: r.push + r.telegram, at: this.now() } });
        break;
      } catch (e) {
        tries++;
        if (token !== this.helpToken) return;
        this.set({ help: { state: 'sending', tries, error: msg(e) } });
        if (this.now() - started > this.t.helpGiveUpMs) return; // keep showing "not sent"
        if (!(await this.sleep(this.t.retryMs, token))) return;
      }
    }
    if (token !== this.helpToken || !alertId) return;
    // 2. until someone answers: look for the answer, and nudge the family again each minute
    let renotifies = 0;
    let sinceNudge = 0;
    while (token === this.helpToken) {
      if (!(await this.sleep(this.t.ackPollMs, token))) return;
      try {
        const list = await b.listAlerts(10);
        const a = list.find((x) => x.id === alertId);
        if (a?.ackedAt && a.ackedByName) {
          this.set({ alerts: list, help: { state: 'acked', alertId, by: a.ackedByName } });
          return;
        }
      } catch {
        /* keep trying */
      }
      sinceNudge += this.t.ackPollMs;
      if (sinceNudge >= this.t.renotifyMs && renotifies < this.t.maxRenotify) {
        sinceNudge = 0;
        renotifies++;
        try {
          const r = await b.sendAlert(alertId);
          if (token === this.helpToken && this.state.help.state === 'sent') {
            this.set({ help: { state: 'sent', alertId, notified: r.push + r.telegram, at: this.now() } });
          }
        } catch {
          /* the first notification already went out */
        }
      }
    }
  }

  // ------------------------------------------------------------ push notifications on this phone
  /**
   * The key to subscribe with: the one in the connection code if there is one, otherwise the
   * server's own (asked once, signed in). known=false means we could not ask (not signed in yet, or offline).
   */
  private async lookupPushKey(): Promise<{ key: string | null; known: boolean }> {
    if (this.cfg?.v) return { key: this.cfg.v, known: true };
    if (this.serverPushKey) return { key: this.serverPushKey, known: true };
    if (!this.backend || this.state.phase !== 'ready') return { key: null, known: false };
    const key = await this.backend.pushKey();
    this.serverPushKey = key;
    return { key, known: true };
  }

  async refreshPush(): Promise<void> {
    const api = this.deps.pushApi;
    if (!api || !api.supported()) return this.set({ push: 'unsupported' });
    if (api.permission() === 'denied') return this.set({ push: 'denied' });
    let found: { key: string | null; known: boolean } = { key: null, known: false };
    try {
      found = await this.lookupPushKey();
    } catch {
      /* offline: carry on with what this phone already knows */
    }
    if (found.known && !found.key) return this.set({ push: 'no-key' });
    const wanted = (await this.db.kv.get('pushWanted'))?.value === true;
    try {
      const sub = await api.current();
      if (sub && wanted && api.permission() === 'granted') {
        // Re-send quietly: the server may have lost it, or the phone may have been handed to someone else.
        if (this.backend && this.state.phase === 'ready') await this.backend.savePushSubscription({ ...sub, userAgent: navigator.userAgent });
        return this.set({ push: 'on' });
      }
      this.set({ push: 'off' });
    } catch {
      this.set({ push: wanted ? 'on' : 'off' });
    }
  }

  async enablePush(): Promise<void> {
    const api = this.deps.pushApi;
    if (!api || !api.supported()) throw new BackendError('This phone or browser cannot receive notifications. On iPhone, add Awaaz to the Home Screen first (iOS 16.4 or newer).', 'unsupported');
    const { key } = await this.lookupPushKey();
    if (!key) {
      this.set({ push: 'no-key' });
      throw new BackendError('The server is not set up for alerts yet. Whoever set it up needs to add the notification keys (VAPID_KEYS) in Supabase. See the setup guide.', 'no_key');
    }
    const perm = await api.request();
    if (perm !== 'granted') {
      this.set({ push: perm === 'denied' ? 'denied' : 'off' });
      throw new BackendError('Notifications are blocked. Allow them in the phone settings for this app, then try again.', 'denied');
    }
    const sub = await api.subscribe(key);
    await this.need().savePushSubscription({ ...sub, userAgent: navigator.userAgent });
    await this.db.kv.put({ key: 'pushWanted', value: true });
    this.set({ push: 'on' });
  }

  async disablePush(): Promise<void> {
    await this.dropPushOnThisPhone();
    this.set({ push: 'off' });
  }

  private async dropPushOnThisPhone(): Promise<void> {
    await this.db.kv.put({ key: 'pushWanted', value: false });
    const api = this.deps.pushApi;
    if (!api || !api.supported()) return;
    try {
      const endpoint = await api.unsubscribe();
      if (endpoint && this.backend) await this.backend.removePushSubscription(endpoint);
    } catch {
      /* the server drops dead subscriptions by itself */
    }
  }

  // ------------------------------------------------------------ telegram
  async telegramCode(): Promise<string> {
    return this.need().createTelegramLink();
  }

  async unlinkTelegram(): Promise<void> {
    await this.need().unlinkTelegram();
    await this.refreshPeople();
  }

  // ------------------------------------------------------------ browser wiring
  /** Hooks that only make sense in a real browser. Returns a function that removes them. */
  attachBrowser(): () => void {
    const onMutated = () => this.noteLocalChange();
    Dexie.on('storagemutated', onMutated as never);
    const onOnline = () => this.setOnline(true);
    const onOffline = () => this.setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        this.scheduleSync(0);
        void this.refreshAlerts();
        void this.refreshPush();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.scheduleSync(0);
    }, 5 * 60_000);
    this.setOnline(navigator.onLine);
    return () => {
      Dexie.on('storagemutated').unsubscribe(onMutated as never);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }
}
