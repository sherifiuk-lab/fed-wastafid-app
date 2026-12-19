import { create } from 'zustand';

/**
 * The file picked for a new «حالة», from the stories row or from the writing box. One
 * «حالة جديدة» sheet (in the app shell) shows it.
 */
export const useStoryDraft = create<{
  file: File | null;
  pick: (file: File) => void;
  clear: () => void;
}>()((set) => ({
  file: null,
  pick: (file) => set({ file }),
  clear: () => set({ file: null }),
}));
