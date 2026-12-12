import { create } from 'zustand';
import type { Account } from '@/api/account';
import { setMemberToken } from '@/api/client';
import { inviterLabel, parseLaunchParams, type LaunchParams } from '@/lib/links';
import { EGYPT_MOBILE_RE } from '@/lib/phone';
import { storage } from '@/lib/storage';

export type AuthMode = 'signup' | 'login' | 'secure';

export interface AuthPrompt {
  mode: AuthMode;
  phone?: string;
  /** Shown above the form, e.g. why the user was signed out. */
  notice?: string;
  /** Increments on every open so the sheet starts fresh. */
  seq?: number;
}

export interface Referral {
  refPhone: string;
  invitedBy: string;
}

interface SessionState {
  ready: boolean;
  account: Account | null;
  launch: LaunchParams;
  /** Link owner to credit if this device signs up (kept across reloads). */
  referral: Referral | null;
  /** Phone remembered by the old app on this device, without a session. */
  legacyPhone: string | null;
  auth: AuthPrompt | null;

  hydrate: (search: string) => Promise<void>;
  signIn: (account: Account) => void;
  signOut: () => void;
  update: (patch: Partial<Omit<Account, 'token' | 'phone'>>) => void;
  openAuth: (prompt?: AuthPrompt) => void;
  closeAuth: () => void;
}

export const SESSION_KEY = 'fw_session_v1';
export const REFERRAL_KEY = 'fw_referral_v1';
/** Where the single-file app (v11) kept its user, on the same origin. */
export const LEGACY_USER_KEY = 'wa_fb_user_v6';

interface LegacyUser {
  name?: unknown;
  phone?: unknown;
  token?: unknown;
  points?: unknown;
  governorate?: unknown;
  avatar?: unknown;
  invitedBy?: unknown;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Reads the old app's saved user so existing members stay signed in after the upgrade. */
export function readLegacyUser(): { account: Account | null; phone: string | null } {
  let raw: LegacyUser | null;
  try {
    raw = JSON.parse(localStorage.getItem(LEGACY_USER_KEY) ?? 'null') as LegacyUser | null;
  } catch {
    raw = null;
  }
  const phone = str(raw?.phone);
  if (!raw || !EGYPT_MOBILE_RE.test(phone)) return { account: null, phone: null };
  const token = str(raw.token);
  if (!/^[0-9a-f]{64}$/.test(token)) return { account: null, phone };
  return {
    phone,
    account: {
      token,
      phone,
      name: str(raw.name),
      points: Number(raw.points) || 0,
      governorate: str(raw.governorate),
      avatar: str(raw.avatar),
      invitedBy: str(raw.invitedBy) || null,
      registeredAt: null,
    },
  };
}

/**
 * A saved session from an older app version or the old address can miss fields (only the
 * phone and token are checked on the way in). Fill them so no page crashes on them.
 */
export function normalizeAccount(raw: unknown): Account | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const phone = str(a.phone);
  const token = str(a.token);
  if (!phone || !token) return null;
  const points = Number(a.points);
  return {
    token,
    phone,
    name: str(a.name),
    points: Number.isFinite(points) ? points : 0,
    invitedBy: str(a.invitedBy) || null,
    avatar: str(a.avatar),
    governorate: str(a.governorate),
    registeredAt: str(a.registeredAt) || null,
  };
}

const emptyLaunch = parseLaunchParams('');
let authSeq = 0;

export const useSession = create<SessionState>()((set, get) => ({
  ready: false,
  account: null,
  launch: emptyLaunch,
  referral: null,
  legacyPhone: null,
  auth: null,

  hydrate: async (search) => {
    const launch = parseLaunchParams(search);
    let account = normalizeAccount(await storage.get<unknown>(SESSION_KEY));
    let legacyPhone: string | null = null;
    if (!account) {
      const legacy = readLegacyUser();
      account = legacy.account;
      legacyPhone = legacy.phone;
    }

    let referral = await storage.get<Referral>(REFERRAL_KEY);
    if (launch.refPhone && launch.refPhone !== account?.phone) {
      referral = { refPhone: launch.refPhone, invitedBy: inviterLabel(launch) ?? launch.refPhone };
      void storage.set(REFERRAL_KEY, referral);
    }

    setMemberToken(account?.token ?? null);
    set({ ready: true, account, launch, referral, legacyPhone });
    if (account) void storage.set(SESSION_KEY, account);
  },

  signIn: (account) => {
    setMemberToken(account.token);
    void storage.set(SESSION_KEY, account);
    void storage.remove(REFERRAL_KEY);
    set({ account, auth: null, referral: null, legacyPhone: null });
  },

  signOut: () => {
    setMemberToken(null);
    void storage.remove(SESSION_KEY);
    try {
      localStorage.removeItem(LEGACY_USER_KEY);
    } catch {
      // ignore
    }
    set({ account: null });
  },

  update: (patch) => {
    const current = get().account;
    if (!current) return;
    const account = { ...current, ...patch };
    void storage.set(SESSION_KEY, account);
    set({ account });
  },

  openAuth: (prompt) => {
    authSeq += 1;
    set({
      auth: { ...(prompt ?? { mode: get().legacyPhone ? 'login' : 'signup' }), seq: authSeq },
    });
  },
  closeAuth: () => {
    set({ auth: null });
  },
}));
