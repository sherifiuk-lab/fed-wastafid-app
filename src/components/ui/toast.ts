import { create } from 'zustand';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

interface ToastState {
  toasts: Toast[];
  show: (text: string, tone?: Toast['tone']) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToasts = create<ToastState>()((set) => ({
  toasts: [],
  show: (text, tone = 'info') => {
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id: nextId++, text, tone }] }));
  },
  dismiss: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

export const toast = (text: string) => {
  useToasts.getState().show(text, 'info');
};
export const toastError = (text: string) => {
  useToasts.getState().show(text, 'error');
};
