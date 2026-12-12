/**
 * An in-memory online service for tests (and for the automated browser test build).
 * It follows the same rules as the real database: one family per account, single-use
 * invites, newest-change-wins records, alerts that reach everyone but the sender.
 */
import { BackendError, type AlertRow, type Backend, type Member, type Membership, type PushSub, type SendResult } from './backend';
import { FakeRemote } from './fakeRemote';
import type { Remote } from './types';

interface User {
  id: string;
  email: string;
  password: string;
}

interface Family {
  id: string;
  name: string;
  members: { userId: string; displayName: string }[];
  remote: FakeRemote;
  alerts: AlertRow[];
  subs: (PushSub & { userId: string })[];
  telegram: number;
  invites: Map<string, { expires: number; used: boolean }>;
}

type Listener = { familyId: string; onRecords: () => void; onAlert: (a: AlertRow) => void };

export class FakeServer {
  users: User[] = [];
  families = new Map<string, Family>();
  listeners = new Set<Listener>();
  /** Every alert fan-out that happened: who was told. */
  sent: { alertId: string; push: string[]; telegram: number }[] = [];
  down = false;
  failSend = 0;
  /** The notification key the server hands out (null = the server has none). */
  pushKey: string | null = null;
  n = 0;

  id(prefix: string): string {
    return `${prefix}${++this.n}`;
  }

  familyOf(userId: string): Family | undefined {
    for (const f of this.families.values()) if (f.members.some((m) => m.userId === userId)) return f;
    return undefined;
  }

  emitRecords(familyId: string, except?: Listener) {
    for (const l of this.listeners) if (l.familyId === familyId && l !== except) l.onRecords();
  }

  emitAlert(familyId: string, a: AlertRow) {
    for (const l of this.listeners) if (l.familyId === familyId) l.onAlert({ ...a });
  }
}

export class FakeBackend implements Backend {
  private userId: string | null = null;
  private email = '';
  constructor(readonly server: FakeServer, private now: () => number = Date.now) {}

  private check() {
    if (this.server.down) throw new BackendError('No internet connection.', 'offline');
  }

  private me(): string {
    this.check();
    if (!this.userId) throw new BackendError('Please sign in again.', 'signed_out');
    return this.userId;
  }

  private family(): Family {
    const f = this.server.familyOf(this.me());
    if (!f) throw new BackendError('This account is not in a family yet.', 'not_in_family');
    return f;
  }

  async getSession() {
    this.check();
    return this.userId ? { userId: this.userId, email: this.email } : null;
  }

  async signUp(email: string, password: string) {
    this.check();
    if (password.length < 8) throw new BackendError('Choose a longer password (at least 8 characters).', 'weak_password');
    if (this.server.users.some((u) => u.email === email)) throw new BackendError('This email already has an account. Sign in instead.', 'exists');
    const u = { id: this.server.id('u'), email, password };
    this.server.users.push(u);
    this.userId = u.id;
    this.email = email;
  }

  async signIn(email: string, password: string) {
    this.check();
    const u = this.server.users.find((x) => x.email === email && x.password === password);
    if (!u) throw new BackendError('Wrong email or password.', 'bad_login');
    this.userId = u.id;
    this.email = email;
  }

  async signOut() {
    this.userId = null;
    this.email = '';
  }

  async getMembership(): Promise<Membership | null> {
    const id = this.me();
    const f = this.server.familyOf(id);
    if (!f) return null;
    return { household: { id: f.id, name: f.name }, userId: id, displayName: f.members.find((m) => m.userId === id)!.displayName };
  }

  async createHousehold(name: string, displayName: string) {
    const id = this.me();
    if (this.server.familyOf(id)) throw new BackendError('This account is already in a family.', 'already_in_family');
    const fid = this.server.id('f');
    this.server.families.set(fid, {
      id: fid,
      name,
      members: [{ userId: id, displayName }],
      remote: new FakeRemote(),
      alerts: [],
      subs: [],
      telegram: 0,
      invites: new Map(),
    });
  }

  async createInvite(): Promise<string> {
    const f = this.family();
    const code = `CODE${String(this.server.n++).padStart(6, '2')}`.slice(0, 10);
    f.invites.set(code, { expires: this.now() + 48 * 3600_000, used: false });
    return code;
  }

  async joinHousehold(code: string, displayName: string): Promise<boolean> {
    const id = this.me();
    if (this.server.familyOf(id)) throw new BackendError('This account is already in a family.', 'already_in_family');
    const c = code.trim().toUpperCase();
    for (const f of this.server.families.values()) {
      const inv = f.invites.get(c);
      if (inv && !inv.used && inv.expires > this.now()) {
        inv.used = true;
        f.members.push({ userId: id, displayName });
        return true;
      }
    }
    return false;
  }

  async listMembers(): Promise<Member[]> {
    const id = this.me();
    return this.family().members.map((m) => ({ ...m, isMe: m.userId === id }));
  }

  async removeMember(userId: string) {
    const f = this.family();
    f.members = f.members.filter((m) => m.userId !== userId);
    f.subs = f.subs.filter((s) => s.userId !== userId);
  }

  async renameMe(displayName: string) {
    const id = this.me();
    const m = this.family().members.find((x) => x.userId === id);
    if (m) m.displayName = displayName;
  }

  remote(householdId: string): Remote {
    const server = this.server;
    const self = this;
    const get = () => {
      self.me();
      const f = server.families.get(householdId);
      if (!f || !f.members.some((m) => m.userId === self.userId)) throw new BackendError('This account is not in a family yet.', 'not_in_family');
      return f;
    };
    return {
      pull: async (since, limit) => get().remote.pull(since, limit),
      push: async (records) => {
        const f = get();
        await f.remote.push(records);
        server.emitRecords(f.id);
      },
      uploadMedia: async (id, blob) => get().remote.uploadMedia(id, blob),
      downloadMedia: async (id) => get().remote.downloadMedia(id),
      deleteMedia: async (id) => get().remote.deleteMedia(id),
    };
  }

  subscribe(householdId: string, handlers: { onRecords: () => void; onAlert: (a: AlertRow) => void }): () => void {
    const l: Listener = { familyId: householdId, ...handlers };
    this.server.listeners.add(l);
    return () => this.server.listeners.delete(l);
  }

  async listAlerts(limit: number): Promise<AlertRow[]> {
    const f = this.family();
    return [...f.alerts].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  }

  async raiseAlert(kind: 'help' | 'test'): Promise<string> {
    const f = this.family();
    const id = this.me();
    const open = f.alerts.find((a) => a.kind === kind && !a.ackedAt && a.createdAt > this.now() - 120_000);
    if (open) return open.id;
    const a: AlertRow = {
      id: this.server.id('a'),
      kind,
      createdBy: id,
      createdByName: f.members.find((m) => m.userId === id)!.displayName,
      createdAt: this.now(),
    };
    f.alerts.push(a);
    this.server.emitAlert(f.id, a);
    return a.id;
  }

  async sendAlert(alertId: string): Promise<SendResult> {
    const f = this.family();
    const me = this.me();
    if (this.server.failSend > 0) {
      this.server.failSend--;
      throw new BackendError('Could not send the alert.', 'error');
    }
    const a = f.alerts.find((x) => x.id === alertId);
    if (!a) throw new BackendError('Could not send the alert.', 'error');
    const targets = f.subs.filter((s) => s.userId !== me).map((s) => s.endpoint);
    this.server.sent.push({ alertId, push: targets, telegram: f.telegram });
    return { push: targets.length, telegram: f.telegram };
  }

  async ackAlert(id: string) {
    const f = this.family();
    const me = this.me();
    const a = f.alerts.find((x) => x.id === id);
    if (a && !a.ackedAt) {
      a.ackedAt = this.now();
      a.ackedByName = f.members.find((m) => m.userId === me)!.displayName;
      this.server.emitAlert(f.id, a);
    }
  }

  async pushKey(): Promise<string | null> {
    return this.server.pushKey;
  }

  async savePushSubscription(sub: PushSub) {
    const f = this.family();
    const me = this.me();
    for (const fam of this.server.families.values()) fam.subs = fam.subs.filter((s) => s.endpoint !== sub.endpoint);
    f.subs.push({ ...sub, userId: me });
  }

  async removePushSubscription(endpoint: string) {
    const f = this.family();
    f.subs = f.subs.filter((s) => s.endpoint !== endpoint);
  }

  async createTelegramLink(): Promise<string> {
    this.family();
    return 'TGCODE23';
  }

  async countTelegramChats(): Promise<number> {
    return this.family().telegram;
  }

  async unlinkTelegram() {
    this.family().telegram = 0;
  }

  async ping(): Promise<number> {
    this.check();
    return 1;
  }
}
