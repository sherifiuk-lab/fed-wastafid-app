import { create } from 'zustand';

/** The «ميلادي» sheet can be opened from the header button and from the invitation on Home. */
export const useBirthdayUi = create<{ open: boolean; setOpen: (open: boolean) => void }>()(
  (set) => ({ open: false, setOpen: (open) => set({ open }) }),
);
