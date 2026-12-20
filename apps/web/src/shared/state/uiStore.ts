import { create } from 'zustand';

export interface Toast {
  id: number;
  message: string;
  level: 'info' | 'error';
}

interface UiState {
  sidebarOpen: boolean;
  toasts: Toast[];
  toggleSidebar: () => void;
  closeSidebar: () => void;
  pushToast: (message: string, level: Toast['level']) => void;
  dismissToast: (id: number) => void;
}

let nextId = 1;

/** UI-only state. Plugin and server state never live here. Updates are immutable. */
export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  toasts: [],
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  closeSidebar: () => set({ sidebarOpen: false }),
  pushToast: (message, level) => set((s) => ({ toasts: [...s.toasts.slice(-4), { id: nextId++, message, level }] })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
