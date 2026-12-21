import { ApiError } from '../../shared/api/http';
import type { HttpClient } from '../../shared/api/http';
import { useAuthStore } from './authStore';
import { readStoredSession } from './tokenStorage';
import type { LoginInput, SessionResponse } from './types';

export interface SessionService {
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
  /**
   * Called only after the API answered 401. `staleToken` is the access token that was rejected.
   * Returns a working access token, or null when the user has to sign in again.
   */
  refresh: (staleToken?: string | null) => Promise<string | null>;
}

const LOCK_NAME = 'plugin-platform-refresh';

/** One refresh at a time across all tabs of this browser, when the browser supports locks. */
function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? locks.request(LOCK_NAME, task) : task();
}

/** `authHttp` must be a client without auth hooks, so refreshing can never trigger a refresh. */
export function createSessionService(authHttp: HttpClient): SessionService {
  let inflight: Promise<string | null> | null = null;

  async function doRefresh(staleToken: string | null): Promise<string | null> {
    const store = useAuthStore.getState();
    // The saved login is the truth: another tab may have refreshed or signed out already.
    const saved = readStoredSession();
    if (!saved) {
      store.syncFromStorage();
      return null;
    }
    if (staleToken && saved.accessToken !== staleToken) {
      store.syncFromStorage();
      return saved.accessToken;
    }
    try {
      const session = await authHttp.post<SessionResponse>('/auth/refresh', { refreshToken: saved.refreshToken });
      store.signIn(session, saved.remember);
      return session.accessToken;
    } catch (error) {
      // 401: the refresh token is used, expired or revoked, so the login is over. Offline or 5xx: keep it and try later.
      if (error instanceof ApiError && error.status === 401) store.signOut();
      return null;
    }
  }

  // A refresh token works only once, so calls made together must share one request.
  const refresh = (staleToken: string | null = null): Promise<string | null> => {
    inflight ??= exclusive(() => doRefresh(staleToken)).finally(() => {
      inflight = null;
    });
    return inflight;
  };

  return {
    refresh,
    login: async (input) => {
      const session = await authHttp.post<SessionResponse>('/auth/login', {
        username: input.username,
        password: input.password,
      });
      useAuthStore.getState().signIn(session, input.remember);
    },
    logout: async () => {
      const { refreshToken } = useAuthStore.getState();
      useAuthStore.getState().signOut();
      if (!refreshToken) return;
      try {
        await authHttp.post('/auth/logout', { refreshToken });
      } catch {
        // Signed out here already. The token expires by itself on the server.
      }
    },
  };
}
