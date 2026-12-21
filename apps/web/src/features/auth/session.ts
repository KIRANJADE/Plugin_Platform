import { ApiError } from '../../shared/api/http';
import type { HttpClient } from '../../shared/api/http';
import { useAuthStore } from './authStore';
import type { LoginInput, SessionResponse } from './types';

export interface SessionService {
  /** Called once on start: turns the refresh cookie into an access token, or leaves the user signed out. */
  bootstrap: () => Promise<void>;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
  /** Returns a fresh access token, or null when the session is over. Calls made together share one request. */
  refresh: () => Promise<string | null>;
}

/** `authHttp` must be a client without auth hooks, so refreshing can never trigger a refresh. */
export function createSessionService(authHttp: HttpClient): SessionService {
  let inflight: Promise<string | null> | null = null;

  async function doRefresh(): Promise<string | null> {
    try {
      const session = await authHttp.post<SessionResponse>('/auth/refresh');
      useAuthStore.getState().signIn(session);
      return session.accessToken;
    } catch (error) {
      // 401: the session is really over. Anything else (offline): keep the state, but never stay "checking".
      const ended = error instanceof ApiError && error.status === 401;
      if (ended || useAuthStore.getState().status === 'checking') useAuthStore.getState().signOut();
      return null;
    }
  }

  // Refresh tokens work once, so two refreshes at the same time would make the second one look like theft.
  const refresh = (): Promise<string | null> => {
    inflight ??= doRefresh().finally(() => {
      inflight = null;
    });
    return inflight;
  };

  return {
    refresh,
    bootstrap: async () => void (await refresh()),
    login: async (input) => {
      const session = await authHttp.post<SessionResponse>('/auth/login', input);
      useAuthStore.getState().signIn(session);
    },
    logout: async () => {
      try {
        await authHttp.post('/auth/logout');
      } catch {
        // Signing out locally still matters even when the server cannot be reached.
      }
      useAuthStore.getState().signOut();
    },
  };
}
