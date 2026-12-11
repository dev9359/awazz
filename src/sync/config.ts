/**
 * The "connection code": one line of text that tells a phone which free Supabase project
 * to use. It holds the project's public address and its public (anon) key, which are meant
 * to be public. It never holds a password or a secret key.
 */
export interface ConnectionConfig {
  /** Supabase project URL */
  u: string;
  /** Supabase anon / publishable key */
  k: string;
  /** VAPID public key for alert notifications (optional) */
  v?: string;
}

const PREFIX = 'AWAAZ1.';

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeConnectionCode(cfg: ConnectionConfig): string {
  return PREFIX + b64urlEncode(JSON.stringify(cfg.v ? { u: cfg.u, k: cfg.k, v: cfg.v } : { u: cfg.u, k: cfg.k }));
}

export class ConnectionCodeError extends Error {}

export function validateConfig(cfg: unknown): ConnectionConfig {
  const c = (cfg ?? {}) as Partial<ConnectionConfig>;
  if (typeof c.u !== 'string' || typeof c.k !== 'string') throw new ConnectionCodeError('This code is incomplete.');
  let url: URL;
  try {
    url = new URL(c.u);
  } catch {
    throw new ConnectionCodeError('The address inside this code is not valid.');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new ConnectionCodeError('The address must start with https://');
  }
  if (c.k.length < 20 || c.k.length > 600 || /\s/.test(c.k)) throw new ConnectionCodeError('The key inside this code is not valid.');
  if (/service_role/i.test(c.k)) throw new ConnectionCodeError('This looks like a secret key. Never put a secret key in the app.');
  if (c.k.split('.').length === 3) {
    // legacy JWT keys say which role they carry; refuse the powerful one
    try {
      const payload = JSON.parse(b64urlDecode(c.k.split('.')[1]));
      if (payload?.role && payload.role !== 'anon') throw new ConnectionCodeError('This is not the public key. Use the "anon" or "publishable" key.');
    } catch (e) {
      if (e instanceof ConnectionCodeError) throw e;
    }
  }
  if (c.k.startsWith('sb_secret_')) throw new ConnectionCodeError('This looks like a secret key. Never put a secret key in the app.');
  if (c.v !== undefined && !(typeof c.v === 'string' && /^[A-Za-z0-9_-]{60,120}$/.test(c.v))) {
    throw new ConnectionCodeError('The notification key inside this code is not valid.');
  }
  return { u: url.origin, k: c.k, ...(c.v ? { v: c.v } : {}) };
}

export function decodeConnectionCode(text: string): ConnectionConfig {
  const t = text.replace(/\s+/g, '');
  if (!t.startsWith(PREFIX)) throw new ConnectionCodeError('This is not an Awaaz connection code. It starts with AWAAZ1.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(b64urlDecode(t.slice(PREFIX.length)));
  } catch {
    throw new ConnectionCodeError('This code is damaged. Copy it again, all of it.');
  }
  return validateConfig(parsed);
}

/** Optional build-time defaults, for people who host their own copy with their own project. */
export function envConfig(): ConnectionConfig | null {
  const e = import.meta.env as Record<string, string | undefined>;
  if (!e.VITE_SUPABASE_URL || !e.VITE_SUPABASE_ANON_KEY) return null;
  try {
    return validateConfig({ u: e.VITE_SUPABASE_URL, k: e.VITE_SUPABASE_ANON_KEY, v: e.VITE_VAPID_PUBLIC_KEY || undefined });
  } catch {
    return null;
  }
}
