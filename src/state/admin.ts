import { create } from 'zustand';
import { currentAdminEmail } from '@/api/admin';

interface AdminState {
  /** unknown until the stored Supabase Auth session was checked against is_admin(). */
  status: 'unknown' | 'none' | 'admin';
  email: string | null;
  loginOpen: boolean;
  check: () => Promise<void>;
  setAdmin: (email: string | null) => void;
  openLogin: () => void;
  closeLogin: () => void;
}

export const useAdmin = create<AdminState>()((set) => ({
  status: 'unknown',
  email: null,
  loginOpen: false,
  check: async () => {
    const email = await currentAdminEmail().catch(() => null);
    set({ status: email === null ? 'none' : 'admin', email });
  },
  setAdmin: (email) => {
    set({ status: email === null ? 'none' : 'admin', email });
  },
  openLogin: () => {
    set({ loginOpen: true });
  },
  closeLogin: () => {
    set({ loginOpen: false });
  },
}));
