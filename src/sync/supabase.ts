/**
 * The real online service: a free Supabase project. This file is loaded only after a
 * connection code has been entered, so people who never use sync never download it.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { BackendError, type AlertRow, type Backend, type Member, type Membership, type PushSub, type SendResult } from './backend';
import type { ConnectionConfig } from './config';
import type { PulledRecord, Remote, RemoteRecord } from './types';

type Err = { message?: string; code?: string; status?: number; statusCode?: string | number; name?: string } | null | undefined;

/** Turn the many shapes of errors into one with words a family can read. */
export function friendly(e: Err, fallback = 'Something went wrong.'): BackendError {
  const msg = (e?.message ?? '').toString();
  const low = msg.toLowerCase();
  if (e?.name === 'TypeError' && /fetch|network|load failed/i.test(msg)) return new BackendError('No internet connection.', 'offline');
  if (/failed to fetch|networkerror|load failed|network request failed/.test(low)) return new BackendError('No internet connection.', 'offline');
  if (/invalid login credentials/.test(low)) return new BackendError('Wrong email or password.', 'bad_login');
  if (/already registered|already been registered/.test(low)) return new BackendError('This email already has an account. Sign in instead.', 'exists');
  if (/password should be at least|weak password|password.*characters/.test(low)) return new BackendError('Choose a longer password (at least 8 characters).', 'weak_password');
  if (/email.*invalid|invalid.*email|unable to validate email/.test(low)) return new BackendError('That email address does not look right.', 'bad_email');
  if (/rate limit|too many requests|over_email_send_rate_limit|429/.test(low)) return new BackendError('Too many tries. Wait a few minutes and try again.', 'rate_limit');
  if (/email not confirmed/.test(low)) return new BackendError('Email confirmation is switched on in Supabase. Turn off "Confirm email" (see the setup guide).', 'confirm_on');
  if (/already_in_family/.test(low)) return new BackendError('This account is already in a family.', 'already_in_family');
  if (/not_in_family/.test(low)) return new BackendError('This account is not in a family yet.', 'not_in_family');
  if (/too_many_attempts/.test(low)) return new BackendError('Too many wrong codes. Wait ten minutes and try again.', 'too_many_attempts');
  if (/too_many_invites/.test(low)) return new BackendError('There are already many unused invite codes. Use one of them, or wait for them to expire.', 'too_many_invites');
  if (/jwt expired|invalid jwt|not authenticated|not_signed_in/.test(low)) return new BackendError('Please sign in again.', 'signed_out');
  if (/function .* does not exist|could not find the function|schema cache/.test(low))
    return new BackendError('The server is not set up yet. Run the setup SQL from the guide.', 'not_set_up');
  return new BackendError(msg ? `${fallback} (${msg.slice(0, 120)})` : fallback, 'error');
}

function isMissingFile(e: Err): boolean {
  if (!e) return false;
  return String(e.statusCode) === '404' || e.status === 404 || /not found|does not exist/i.test(e.message ?? '');
}

function toMs(iso: string | null | undefined): number | undefined {
  return iso ? new Date(iso).getTime() : undefined;
}

interface AlertDb {
  id: string;
  kind: 'help' | 'test';
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  acked_by_name: string | null;
  acked_at: string | null;
}

function alertRow(a: AlertDb): AlertRow {
  return {
    id: a.id,
    kind: a.kind,
    createdBy: a.created_by,
    createdByName: a.created_by_name,
    createdAt: new Date(a.created_at).getTime(),
    ackedByName: a.acked_by_name ?? undefined,
    ackedAt: toMs(a.acked_at),
  };
}

export class SupabaseBackend implements Backend {
  readonly client: SupabaseClient;

  constructor(cfg: ConnectionConfig) {
    this.client = createClient(cfg.u, cfg.k, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'awaaz-auth' },
    });
  }

  private ok<T>(res: { data: T; error: Err }, fallback?: string): T {
    if (res.error) throw friendly(res.error, fallback);
    return res.data;
  }

  private async guard<T>(fn: () => Promise<T>, fallback?: string): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof BackendError) throw e;
      throw friendly(e as Err, fallback);
    }
  }

  // ---- accounts
  async getSession() {
    return this.guard(async () => {
      const { data, error } = await this.client.auth.getSession();
      if (error) throw error;
      const s = data.session;
      return s ? { userId: s.user.id, email: s.user.email ?? '' } : null;
    });
  }

  async signUp(email: string, password: string) {
    await this.guard(async () => {
      const { data, error } = await this.client.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) throw friendly({ message: 'email not confirmed' });
    });
  }

  async signIn(email: string, password: string) {
    await this.guard(async () => {
      const { error } = await this.client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    });
  }

  async signOut() {
    await this.client.removeAllChannels();
    await this.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }

  // ---- family
  async getMembership(): Promise<Membership | null> {
    return this.guard(async () => {
      const { data: u } = await this.client.auth.getUser();
      if (!u.user) return null;
      const res = await this.client
        .from('members')
        .select('household_id, display_name, households(name)')
        .eq('user_id', u.user.id)
        .maybeSingle();
      const row = this.ok(res) as { household_id: string; display_name: string; households: { name: string } | { name: string }[] | null } | null;
      if (!row) return null;
      const h = Array.isArray(row.households) ? row.households[0] : row.households;
      return { household: { id: row.household_id, name: h?.name ?? '' }, userId: u.user.id, displayName: row.display_name };
    });
  }

  async createHousehold(name: string, displayName: string) {
    await this.guard(async () => this.ok(await this.client.rpc('create_household', { p_name: name, p_display_name: displayName })));
  }

  async createInvite(): Promise<string> {
    return this.guard(async () => this.ok(await this.client.rpc('create_invite')) as string);
  }

  async joinHousehold(code: string, displayName: string): Promise<boolean> {
    return this.guard(async () => {
      const id = this.ok(await this.client.rpc('join_household', { p_code: code, p_display_name: displayName }));
      return !!id;
    });
  }

  async listMembers(): Promise<Member[]> {
    return this.guard(async () => {
      const { data: u } = await this.client.auth.getUser();
      const res = await this.client.from('members').select('user_id, display_name').order('created_at', { ascending: true });
      const rows = this.ok(res) as { user_id: string; display_name: string }[];
      return rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, isMe: r.user_id === u.user?.id }));
    });
  }

  async removeMember(userId: string) {
    await this.guard(async () => this.ok(await this.client.from('members').delete().eq('user_id', userId)));
  }

  async renameMe(displayName: string) {
    await this.guard(async () => {
      const { data: u } = await this.client.auth.getUser();
      if (!u.user) throw friendly({ message: 'not_signed_in' });
      this.ok(await this.client.from('members').update({ display_name: displayName }).eq('user_id', u.user.id));
    });
  }

  // ---- data
  remote(householdId: string): Remote {
    const client = this.client;
    const guard = this.guard.bind(this);
    const ok = this.ok.bind(this);
    const path = (id: string) => `${householdId}/${id}`;
    return {
      pull: (since, limit) =>
        guard(async () => {
          const res = await client
            .from('records')
            .select('kind, id, data, updated_at, deleted, seq')
            .gt('seq', since)
            .order('seq', { ascending: true })
            .limit(limit);
          const rows = ok(res) as { kind: PulledRecord['kind']; id: string; data: unknown; updated_at: number; deleted: boolean; seq: number }[];
          return rows.map((r) => ({ kind: r.kind, id: r.id, data: r.data, updatedAt: Number(r.updated_at), deleted: r.deleted, seq: Number(r.seq) }));
        }),
      push: (records: RemoteRecord[]) =>
        guard(async () => {
          ok(
            await client.rpc('push_records', {
              p_records: records.map((r) => ({ kind: r.kind, id: r.id, data: r.deleted ? null : r.data, updated_at: r.updatedAt, deleted: r.deleted })),
            }),
          );
        }),
      uploadMedia: (id, blob, mime) =>
        guard(async () => {
          const { error } = await client.storage.from('media').upload(path(id), blob, { contentType: mime.split(';')[0], upsert: false });
          if (error && !/already exists|duplicate|resource already exists/i.test(error.message ?? '') && String((error as Err)?.statusCode) !== '409') throw error;
        }),
      downloadMedia: (id) =>
        guard(async () => {
          const { data, error } = await client.storage.from('media').download(path(id));
          if (error) {
            if (isMissingFile(error as Err)) return null;
            throw error;
          }
          return data;
        }),
      deleteMedia: (id) =>
        guard(async () => {
          const { error } = await client.storage.from('media').remove([path(id)]);
          if (error) throw error;
        }),
    };
  }

  subscribe(householdId: string, handlers: { onRecords: () => void; onAlert: (a: AlertRow) => void }): () => void {
    const filter = `household_id=eq.${householdId}`;
    const channel = this.client
      .channel(`awaaz-${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter }, () => handlers.onRecords())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts', filter }, (p) => {
        const row = p.new as Partial<AlertDb> | undefined;
        if (row && row.id) handlers.onAlert(alertRow(row as AlertDb));
      })
      .subscribe();
    return () => {
      void this.client.removeChannel(channel);
    };
  }

  // ---- alerts
  async listAlerts(limit: number): Promise<AlertRow[]> {
    return this.guard(async () => {
      const res = await this.client
        .from('alerts')
        .select('id, kind, created_by, created_by_name, created_at, acked_by_name, acked_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      return (this.ok(res) as AlertDb[]).map(alertRow);
    });
  }

  async raiseAlert(kind: 'help' | 'test'): Promise<string> {
    return this.guard(async () => this.ok(await this.client.rpc('raise_alert', { p_kind: kind })) as string);
  }

  async sendAlert(alertId: string): Promise<SendResult> {
    return this.guard(async () => {
      const { data, error } = await this.client.functions.invoke('send-alert', { body: { alert_id: alertId } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        let detail = '';
        try {
          detail = ctx ? ((await ctx.clone().json()) as { error?: string }).error ?? '' : '';
        } catch {
          /* no body */
        }
        throw friendly({ message: detail || error.message }, 'Could not send the alert.');
      }
      const d = (data ?? {}) as Partial<SendResult>;
      return { push: Number(d.push ?? 0), telegram: Number(d.telegram ?? 0) };
    });
  }

  async ackAlert(id: string) {
    await this.guard(async () => this.ok(await this.client.rpc('ack_alert', { p_id: id })));
  }

  // ---- notification channels
  async pushKey(): Promise<string | null> {
    return this.guard(async () => {
      const { data, error } = await this.client.functions.invoke('send-alert', { body: { action: 'info' } });
      if (error) throw friendly({ message: error.message }, 'Could not reach the alert service.');
      const k = (data as { publicKey?: unknown } | null)?.publicKey;
      return typeof k === 'string' && /^[A-Za-z0-9_-]{60,120}$/.test(k) ? k : null;
    });
  }

  async savePushSubscription(sub: PushSub) {
    await this.guard(async () =>
      this.ok(
        await this.client.rpc('save_push_subscription', {
          p_endpoint: sub.endpoint,
          p_p256dh: sub.p256dh,
          p_auth: sub.auth,
          p_user_agent: sub.userAgent,
        }),
      ),
    );
  }

  async removePushSubscription(endpoint: string) {
    await this.guard(async () => this.ok(await this.client.rpc('remove_push_subscription', { p_endpoint: endpoint })));
  }

  async createTelegramLink(): Promise<string> {
    return this.guard(async () => this.ok(await this.client.rpc('create_telegram_link')) as string);
  }

  async countTelegramChats(): Promise<number> {
    return this.guard(async () => {
      const { count, error } = await this.client.from('telegram_chats').select('chat_id', { count: 'exact', head: true });
      if (error) throw error;
      return count ?? 0;
    });
  }

  async unlinkTelegram() {
    await this.guard(async () => this.ok(await this.client.from('telegram_chats').delete().not('chat_id', 'is', null)));
  }

  async ping(): Promise<number> {
    return this.guard(async () => {
      const res = await this.client.rpc('ping');
      const d = this.ok(res) as { schema?: number } | null;
      return Number(d?.schema ?? 0);
    });
  }
}
