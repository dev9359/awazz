import type { Remote } from './types';

export interface Member {
  userId: string;
  displayName: string;
  isMe: boolean;
}

export interface AlertRow {
  id: string;
  kind: 'help' | 'test';
  createdBy: string | null;
  createdByName: string;
  createdAt: number;
  ackedByName?: string;
  ackedAt?: number;
}

export interface Membership {
  household: { id: string; name: string };
  userId: string;
  displayName: string;
}

export interface PushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
}

export interface SendResult {
  push: number;
  telegram: number;
}

export class BackendError extends Error {
  constructor(
    message: string,
    /** Stable code for the app to react to, e.g. 'bad_login', 'invalid_invite', 'offline' */
    readonly code: string = 'error',
  ) {
    super(message);
  }
}

/** Everything the app needs from the online service. Supabase implements it; tests use a fake. */
export interface Backend {
  getSession(): Promise<{ userId: string; email: string } | null>;
  signUp(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;

  getMembership(): Promise<Membership | null>;
  createHousehold(name: string, displayName: string): Promise<void>;
  createInvite(): Promise<string>;
  /** false when the code is wrong, used or expired */
  joinHousehold(code: string, displayName: string): Promise<boolean>;
  listMembers(): Promise<Member[]>;
  removeMember(userId: string): Promise<void>;
  renameMe(displayName: string): Promise<void>;

  remote(householdId: string): Remote;
  /** Calls back when another phone changed data or an alert appeared or was acknowledged. */
  subscribe(householdId: string, handlers: { onRecords: () => void; onAlert: (a: AlertRow) => void }): () => void;

  listAlerts(limit: number): Promise<AlertRow[]>;
  raiseAlert(kind: 'help' | 'test'): Promise<string>;
  /** Asks the server to push the alert to family phones and Telegram. */
  sendAlert(alertId: string): Promise<SendResult>;
  ackAlert(id: string): Promise<void>;

  /** The server's public notification key (null when the server has none). Lets a phone turn alerts on without any key in its connection code. */
  pushKey(): Promise<string | null>;
  savePushSubscription(sub: PushSub): Promise<void>;
  removePushSubscription(endpoint: string): Promise<void>;
  createTelegramLink(): Promise<string>;
  countTelegramChats(): Promise<number>;
  unlinkTelegram(): Promise<void>;
  ping(): Promise<number>;
}
