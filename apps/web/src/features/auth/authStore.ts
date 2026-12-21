import { create } from 'zustand';
import type { AuthUser, SessionResponse } from './types';

interface AuthState {
  /** "checking" until the first refresh attempt finishes, so the page does not flash the login form. */
  status: 'checking' | 'signedIn' | 'signedOut';
  user: AuthUser | null;
  /** Lives in memory only: never in localStorage or sessionStorage, so a script cannot read it later. */
  accessToken: string | null;
  signIn: (session: SessionResponse) => void;
  signOut: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'checking',
  user: null,
  accessToken: null,
  signIn: (session) => set({ status: 'signedIn', user: session.user, accessToken: session.accessToken }),
  signOut: () => set({ status: 'signedOut', user: null, accessToken: null }),
}));
