import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../../shared/api/http';
import { errorBody, sessionBody } from '../../test/fixtures';
import { API, server } from '../../test/server';
import { useAuthStore, watchStorage } from './authStore';
import { createSessionService } from './session';
import { readStoredSession, STORAGE_KEY } from './tokenStorage';
import type { SessionResponse } from './types';

const service = (): ReturnType<typeof createSessionService> => createSessionService(createHttpClient(API));

const signIn = (token = 'old', remember = true): void =>
  useAuthStore.getState().signIn(sessionBody(token) as unknown as SessionResponse, remember);

beforeEach(() => {
  useAuthStore.getState().signOut();
});

describe('refresh', () => {
  it('sends the saved refresh token, then saves and returns the new tokens', async () => {
    signIn('old');
    let body: unknown;
    server.use(
      http.post(`${API}/auth/refresh`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(sessionBody('new'));
      }),
    );
    await expect(service().refresh('old')).resolves.toBe('new');
    expect(body).toEqual({ refreshToken: 'refresh-for-old' });
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', accessToken: 'new' });
    expect(readStoredSession()).toMatchObject({ accessToken: 'new', refreshToken: 'refresh-for-new' });
  });

  it('keeps the login in the same place (sessionStorage stays sessionStorage)', async () => {
    signIn('old', false);
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.json(sessionBody('new'))));
    await service().refresh('old');
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('does not call the API when there is no saved login', async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls += 1;
        return HttpResponse.json(sessionBody());
      }),
    );
    await expect(service().refresh('x')).resolves.toBeNull();
    expect(calls).toBe(0);
  });

  it('uses the token another tab already refreshed, without calling the API', async () => {
    signIn('old');
    // another tab saved a newer login
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readStoredSession(), accessToken: 'from-other-tab', refreshToken: 'r2' }),
    );
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls += 1;
        return HttpResponse.json(sessionBody());
      }),
    );
    await expect(service().refresh('old')).resolves.toBe('from-other-tab');
    expect(calls).toBe(0);
    expect(useAuthStore.getState().accessToken).toBe('from-other-tab');
  });

  it('signs out and clears storage when the server says 401', async () => {
    signIn();
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Session expired'), { status: 401 }),
      ),
    );
    await expect(service().refresh('old')).resolves.toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', accessToken: null, user: null });
    expect(readStoredSession()).toBeNull();
  });

  it('keeps the login when the network is down', async () => {
    signIn();
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.error()));
    await expect(service().refresh('old')).resolves.toBeNull();
    expect(useAuthStore.getState().status).toBe('signedIn');
    expect(readStoredSession()).not.toBeNull();
  });

  it('shares one request between calls made together, because a refresh token works only once', async () => {
    signIn('old');
    let requests = 0;
    server.use(
      http.post(`${API}/auth/refresh`, async () => {
        requests += 1;
        await new Promise((r) => setTimeout(r, 20));
        return HttpResponse.json(sessionBody('shared'));
      }),
    );
    const s = service();
    const results = await Promise.all([s.refresh('old'), s.refresh('old'), s.refresh('old')]);
    expect(results).toEqual(['shared', 'shared', 'shared']);
    expect(requests).toBe(1);
  });
});

describe('login and logout', () => {
  it('login sends only username and password and saves both tokens', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(sessionBody('after-login'));
      }),
    );
    await service().login({ username: 'Admin', password: 'Admin@1234', remember: true });
    expect(body).toEqual({ username: 'Admin', password: 'Admin@1234' });
    expect(useAuthStore.getState().accessToken).toBe('after-login');
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('login without remember me saves to sessionStorage', async () => {
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.json(sessionBody())));
    await service().login({ username: 'Admin', password: 'Admin@1234', remember: false });
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('a failed login leaves the user signed out and passes the error on', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid username or password'), { status: 401 }),
      ),
    );
    await expect(service().login({ username: 'Admin', password: 'wrong-pass', remember: false })).rejects.toMatchObject(
      { status: 401 },
    );
    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(readStoredSession()).toBeNull();
  });

  it('logout sends the refresh token and clears everything, even if the server cannot be reached', async () => {
    signIn('a');
    let body: unknown;
    server.use(
      http.post(`${API}/auth/logout`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.error();
      }),
    );
    await service().logout();
    expect(body).toEqual({ refreshToken: 'refresh-for-a' });
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', accessToken: null });
    expect(readStoredSession()).toBeNull();
  });
});

describe('store', () => {
  it('starts signed in when a login is saved, so no network call is needed', async () => {
    signIn('kept');
    useAuthStore.getState().syncFromStorage();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', accessToken: 'kept' });
  });

  it('follows sign-out and token changes made in another tab', () => {
    signIn('one');
    const stop = watchStorage();
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    expect(useAuthStore.getState().status).toBe('signedOut');
    stop();
  });
});
