import { create } from 'zustand';

const PENDING = 'fw_follow_after_join';

/** «تابع ناس تعرفهم» opens once, right after signing up. */
export const useOnboarding = create<{
  open: boolean;
  inviter: string | null;
  show: (inviter: string | null) => void;
  close: () => void;
}>()((set) => ({
  open: false,
  inviter: null,
  show: (inviter) => set({ open: true, inviter }),
  close: () => set({ open: false }),
}));

/** A shared profile opened before signing in: follow that member once the visitor has an account. */
export function rememberFollow(id: string) {
  try {
    localStorage.setItem(PENDING, id);
  } catch {
    /* private mode: they can still follow by hand */
  }
}

export function takePendingFollow(): string | null {
  try {
    const id = localStorage.getItem(PENDING);
    localStorage.removeItem(PENDING);
    return id;
  } catch {
    return null;
  }
}
