import { create } from 'zustand';
import { clearStoredSession, readStoredSession, STORAGE_KEY, writeStoredSession } from './tokenStorage';
import type { AuthUser, SessionResponse } from './types';

interface AuthState {
  status: 'signedIn' | 'signedOut';
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  remember: boolean;
  /** Saves the login (see tokenStorage) and marks the user as signed in. */
  signIn: (session: SessionResponse, remember: boolean) => void;
  /** Forgets the login everywhere in this browser. */
  signOut: () => void;
  /** Re-reads the saved login, for when another tab changed it. */
  syncFromStorage: () => void;
}

const signedOut = {
  status: 'signedOut',
  user: null,
  accessToken: null,
  refreshToken: null,
  remember: false,
} as const;

function fromStorage(): Pick<AuthState, 'status' | 'user' | 'accessToken' | 'refreshToken' | 'remember'> {
  const saved = readStoredSession();
  if (!saved) return signedOut;
  return {
    status: 'signedIn',
    user: saved.user,
    accessToken: saved.accessToken,
    refreshToken: saved.refreshToken,
    remember: saved.remember,
  };
}

/** A saved login means the user starts signed in: no network call is needed to open the dashboard. */
export const useAuthStore = create<AuthState>((set) => ({
  ...fromStorage(),
  signIn: (session, remember) => {
    writeStoredSession({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: session.user,
      remember,
    });
    set({
      status: 'signedIn',
      user: session.user,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      remember,
    });
  },
  signOut: () => {
    clearStoredSession();
    set(signedOut);
  },
  syncFromStorage: () => set(fromStorage()),
}));

/** Keeps every open tab in step: signing out, or refreshing the token, in one tab is seen by the others. */
export function watchStorage(): () => void {
  const onChange = (event: StorageEvent): void => {
    if (event.key === null || event.key === STORAGE_KEY) useAuthStore.getState().syncFromStorage();
  };
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}
