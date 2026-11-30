import { create } from 'zustand';
import type { ContactCandidate } from '@/lib/contacts/parse';
import { EGYPT_MOBILE_RE } from '@/lib/phone';
import { storage } from '@/lib/storage';
import { LEGACY_USER_KEY } from './session';

/** One number in the member's "شجرتك" list (kept on this device, like the current app). */
export interface TreeContact {
  phone: string;
  name: string;
  addedAt: number;
  /** The admin already had this number (registered or sent by someone): no points. */
  known: boolean;
  /** Sent to the admin by this member as a new number (earned points). */
  adminSentAt: number | null;
  /** Ad/invite sent to this number on WhatsApp. */
  waSentAt: number | null;
}

export type TreeFilter = 'all' | 'new' | 'sent';

/** "جديد" = not with the admin yet, so sending it earns points. */
export const isNewContact = (c: TreeContact) => !c.known && !c.adminSentAt;

export function filterContacts(list: readonly TreeContact[], filter: TreeFilter): TreeContact[] {
  if (filter === 'new') return list.filter(isNewContact);
  if (filter === 'sent') return list.filter((c) => c.waSentAt);
  return [...list];
}

const keyFor = (owner: string) => `fw_tree_v1:${owner}`;
/** The single-file app kept the list here. */
export const LEGACY_STAGING_KEY = 'wa_fb_staging_v6';

interface LegacyStagingItem {
  name?: unknown;
  phone?: unknown;
  alreadySent?: unknown;
  adminSentAt?: unknown;
  sentAt?: unknown;
}

/** Imports the old app's list for the member who was signed in there. */
export function readLegacyStaging(owner: string): TreeContact[] {
  try {
    const user = JSON.parse(localStorage.getItem(LEGACY_USER_KEY) ?? 'null') as {
      phone?: unknown;
    } | null;
    if (user?.phone && user.phone !== owner) return [];
    const items = JSON.parse(
      localStorage.getItem(LEGACY_STAGING_KEY) ?? '[]',
    ) as LegacyStagingItem[];
    if (!Array.isArray(items)) return [];
    const now = Date.now();
    const seen = new Set<string>();
    return items.flatMap((item) => {
      const phone = typeof item.phone === 'string' ? item.phone : '';
      if (!EGYPT_MOBILE_RE.test(phone) || phone === owner || seen.has(phone)) return [];
      seen.add(phone);
      const adminSentAt = typeof item.adminSentAt === 'number' ? item.adminSentAt : null;
      return [
        {
          phone,
          name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '',
          addedAt: now,
          known: Boolean(item.alreadySent) && !adminSentAt,
          adminSentAt,
          waSentAt: typeof item.sentAt === 'number' ? item.sentAt : null,
        },
      ];
    });
  } catch {
    return [];
  }
}

interface TreeState {
  owner: string | null;
  contacts: TreeContact[];
  load: (owner: string | null) => Promise<void>;
  /** Adds new numbers at the top; returns how many were new to the list. */
  add: (list: readonly ContactCandidate[]) => { added: string[]; duplicates: number };
  markKnown: (phones: readonly string[]) => void;
  markSentToAdmin: (phones: readonly string[], known: readonly string[]) => void;
  markWhatsAppSent: (phone: string) => void;
  remove: (phone: string) => void;
}

export const useTree = create<TreeState>()((set, get) => {
  const save = (contacts: TreeContact[]) => {
    const { owner } = get();
    set({ contacts });
    if (owner) void storage.set(keyFor(owner), contacts);
  };
  const patch = (phones: readonly string[], fn: (c: TreeContact) => TreeContact) => {
    const wanted = new Set(phones);
    save(get().contacts.map((c) => (wanted.has(c.phone) ? fn(c) : c)));
  };

  return {
    owner: null,
    contacts: [],

    load: async (owner) => {
      if (!owner) {
        set({ owner: null, contacts: [] });
        return;
      }
      let contacts = await storage.get<TreeContact[]>(keyFor(owner));
      if (!contacts) {
        contacts = readLegacyStaging(owner);
        if (contacts.length) void storage.set(keyFor(owner), contacts);
      }
      set({ owner, contacts });
    },

    add: (list) => {
      const { owner, contacts } = get();
      const existing = new Set(contacts.map((c) => c.phone));
      const now = Date.now();
      const fresh: TreeContact[] = [];
      let duplicates = 0;
      for (const item of list) {
        if (item.phone === owner || existing.has(item.phone)) {
          duplicates += 1;
          continue;
        }
        existing.add(item.phone);
        fresh.push({
          phone: item.phone,
          name: item.name,
          addedAt: now,
          known: false,
          adminSentAt: null,
          waSentAt: null,
        });
      }
      if (fresh.length) save([...fresh, ...contacts]);
      return { added: fresh.map((c) => c.phone), duplicates };
    },

    markKnown: (phones) => {
      patch(phones, (c) => (c.adminSentAt ? c : { ...c, known: true }));
    },

    markSentToAdmin: (phones, known) => {
      const knownSet = new Set(known);
      const now = Date.now();
      patch(phones, (c) =>
        knownSet.has(c.phone) ? { ...c, known: true } : { ...c, adminSentAt: c.adminSentAt ?? now },
      );
    },

    markWhatsAppSent: (phone) => {
      patch([phone], (c) => ({ ...c, waSentAt: Date.now() }));
    },

    remove: (phone) => {
      save(get().contacts.filter((c) => c.phone !== phone));
    },
  };
});
