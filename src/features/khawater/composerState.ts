import { create } from 'zustand';
import type { Post } from '@/api/posts';
import type { SharedIn } from '@/lib/videoLink';

export interface ComposerOpen {
  /** Editing one of my posts. */
  edit?: Post;
  /** Answering «سؤال النهارده». */
  question?: { id: string; body: string };
  /** Start with a colour card / the mood row open. */
  start?: 'colour' | 'mood';
  /** A photo picked with «📷 صورة» before the sheet opened. */
  photo?: File;
  /** Shared from another app: a video link, or some words. */
  shared?: SharedIn;
}

/** The «خاطرة جديدة» sheet opens from the feed, the ✎ button, the question card and «تعديل». */
export const useComposer = create<{
  open: ComposerOpen | null;
  show: (o?: ComposerOpen) => void;
  close: () => void;
}>()((set) => ({
  open: null,
  show: (o = {}) => set({ open: o }),
  close: () => set({ open: null }),
}));
