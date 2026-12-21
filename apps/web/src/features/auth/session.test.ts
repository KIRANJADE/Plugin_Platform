import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHttpClient } from '../../shared/api/http';
import { errorBody, sessionBody } from '../../test/fixtures';
import { API, server } from '../../test/server';
import { useAuthStore } from './authStore';
import { createSessionService } from './session';

const service = (): ReturnType<typeof createSessionService> => createSessionService(createHttpClient(API));

beforeEach(() => useAuthStore.setState({ status: 'checking', user: null, accessToken: null }));

describe('session bootstrap', () => {
  it('signs in from the refresh cookie and keeps the token in memory', async () => {
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.json(sessionBody('tok-9'))));
    await service().bootstrap();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', accessToken: 'tok-9' });
    expect(useAuthStore.getState().user?.username).toBe('Admin');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('ends up signed out when there is no valid cookie (401)', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Not signed in'), { status: 401 }),
      ),
    );
    await service().bootstrap();
    expect(useAuthStore.getState().status).toBe('signedOut');
  });

  it('shows the login page instead of waiting forever when the server cannot be reached', async () => {
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.error()));
    await service().bootstrap();
    expect(useAuthStore.getState().status).toBe('signedOut');
  });

  it('keeps a signed-in user signed in when a later refresh fails only because of the network', async () => {
    useAuthStore.setState({
      status: 'signedIn',
      user: { id: 'u', username: 'Admin', role: 'admin' },
      accessToken: 'a',
    });
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.error()));
    await expect(service().refresh()).resolves.toBeNull();
    expect(useAuthStore.getState().status).toBe('signedIn');
  });

  it('signs a signed-in user out when the server says the session is over', async () => {
    useAuthStore.setState({
      status: 'signedIn',
      user: { id: 'u', username: 'Admin', role: 'admin' },
      accessToken: 'a',
    });
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Session expired'), { status: 401 }),
      ),
    );
    await expect(service().refresh()).resolves.toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', accessToken: null, user: null });
  });
});

describe('refresh calls made at the same time', () => {
  it('share one request, because a refresh token works only once', async () => {
    let requests = 0;
    server.use(
      http.post(`${API}/auth/refresh`, async () => {
        requests += 1;
        await new Promise((r) => setTimeout(r, 20));
        return HttpResponse.json(sessionBody('shared'));
      }),
    );
    const s = service();
    const results = await Promise.all([s.refresh(), s.refresh(), s.refresh()]);
    expect(results).toEqual(['shared', 'shared', 'shared']);
    expect(requests).toBe(1);
  });

  it('allows a new refresh after the first one finished', async () => {
    let requests = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        requests += 1;
        return HttpResponse.json(sessionBody(`t${requests}`));
      }),
    );
    const s = service();
    await s.refresh();
    await expect(s.refresh()).resolves.toBe('t2');
  });
});

describe('login and logout', () => {
  it('login sends the details and signs in', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(sessionBody('after-login'));
      }),
    );
    await service().login({ username: 'Admin', password: 'Admin@1234', remember: true });
    expect(body).toEqual({ username: 'Admin', password: 'Admin@1234', remember: true });
    expect(useAuthStore.getState().accessToken).toBe('after-login');
  });

  it('a failed login leaves the user signed out and passes the error on', async () => {
    useAuthStore.setState({ status: 'signedOut' });
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid username or password'), { status: 401 }),
      ),
    );
    await expect(service().login({ username: 'Admin', password: 'wrong-pass', remember: false })).rejects.toMatchObject(
      {
        status: 401,
      },
    );
    expect(useAuthStore.getState().status).toBe('signedOut');
  });

  it('logout clears the token even when the server cannot be reached', async () => {
    useAuthStore.setState({
      status: 'signedIn',
      user: { id: 'u', username: 'Admin', role: 'admin' },
      accessToken: 'a',
    });
    server.use(http.post(`${API}/auth/logout`, () => HttpResponse.error()));
    await service().logout();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', accessToken: null });
  });
});
