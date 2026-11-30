import { create } from 'zustand';
import { storage } from '@/lib/storage';

const SEND_AD_KEY = 'fw_send_ad';

interface SendState {
  /** Ad to send on WhatsApp; '' = invite link only; null = first live ad. */
  adId: string | null;
  setAd: (adId: string) => void;
  loadChoice: () => Promise<void>;

  /** Sequential send: numbers still to open in WhatsApp, one tap each. */
  queue: string[];
  done: number;
  startQueue: (phones: string[]) => void;
  /** Removes and returns the next number. */
  shift: () => string | null;
  stopQueue: () => number;

  /** Bump to ask the tree section to scroll into view. */
  focusTree: number;
  requestFocusTree: () => void;
}

export const useSendState = create<SendState>()((set, get) => ({
  adId: null,
  setAd: (adId) => {
    set({ adId });
    void storage.set(SEND_AD_KEY, adId);
  },
  loadChoice: async () => {
    const saved = await storage.get<string>(SEND_AD_KEY);
    if (typeof saved === 'string') set({ adId: saved });
  },

  queue: [],
  done: 0,
  startQueue: (phones) => {
    set({ queue: phones, done: 0 });
  },
  shift: () => {
    const [next, ...rest] = get().queue;
    if (!next) return null;
    set({ queue: rest, done: get().done + 1 });
    return next;
  },
  stopQueue: () => {
    const { done } = get();
    set({ queue: [], done: 0 });
    return done;
  },

  focusTree: 0,
  requestFocusTree: () => {
    set({ focusTree: get().focusTree + 1 });
  },
}));
