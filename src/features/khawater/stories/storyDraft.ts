import { create } from 'zustand';

/**
 * The file picked for a new «حالة», from the stories row or from the writing box. One
 * «حالة جديدة» sheet (in the app shell) shows it. `post`: a video picked beside «بتفكر في إيه»,
 * published in «خواطر» first of all.
 */
export const useStoryDraft = create<{
  file: File | null;
  post: boolean;
  pick: (file: File, post?: boolean) => void;
  clear: () => void;
}>()((set) => ({
  file: null,
  post: false,
  pick: (file, post = false) => set({ file, post }),
  clear: () => set({ file: null }),
}));
