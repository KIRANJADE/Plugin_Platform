import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from '../features/auth/authStore';
import { STORAGE_KEY } from '../features/auth/tokenStorage';
import type { SessionResponse } from '../features/auth/types';
import { createSessionService } from '../features/auth/session';
import { createHttpClient } from '../shared/api/http';
import { errorBody, sessionBody } from '../test/fixtures';
import { API, server } from '../test/server';
import { App } from './App';

/** The real client, the real session and the real routes. Only the network is faked. */
function start(path: string): void {
  window.history.pushState({}, '', path);
  const authHttp = createHttpClient(API);
  const session = createSessionService(authHttp);
  const client = createHttpClient(API, undefined, {
    getToken: () => useAuthStore.getState().accessToken,
    refresh: (stale) => session.refresh(stale),
  });
  render(
    <App
      client={client}
      session={session}
      queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    />,
  );
}

const data = (): void =>
  server.use(
    http.get(`${API}/plugins`, () => HttpResponse.json([])),
    http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
  );

/** Like a visit where the user signed in earlier: the saved login is read when the store is created. */
function saveLogin(token = 'first'): void {
  useAuthStore.getState().signIn(sessionBody(token) as unknown as SessionResponse, true);
}

beforeEach(() => useAuthStore.getState().signOut());

describe('App sign-in flow', () => {
  it('opens the dashboard straight away when a login is saved, with no refresh call', async () => {
    data();
    let refreshCalls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json(sessionBody());
      }),
    );
    saveLogin();
    start('/');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(refreshCalls).toBe(0);
  });

  it('sends a signed-in user from the login page to the dashboard', async () => {
    data();
    saveLogin();
    start('/login');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('shows the login page when nothing is saved, and returns to the wanted page after signing in', async () => {
    data();
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.json(sessionBody('tok'))));
    start('/plugins');
    expect(await screen.findByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    await userEvent.type(screen.getByLabelText('Username'), 'Admin');
    await userEvent.type(screen.getByLabelText('Password'), 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/plugins'));
    // "Remember me" is unticked by default, so the login is kept for this tab only
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('calls refresh only after a 401, then repeats the request with the new token', async () => {
    let refreshCalls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json(sessionBody('second'));
      }),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
      http.get(`${API}/plugins`, ({ request }) =>
        request.headers.get('authorization') === 'Bearer first'
          ? HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid or expired token'), { status: 401 })
          : HttpResponse.json([]),
      ),
    );
    saveLogin('first');
    start('/');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    await waitFor(() => expect(useAuthStore.getState().accessToken).toBe('second'));
    expect(refreshCalls).toBe(1);
  });

  it('signs out: calls the server, clears the saved login and shows the login page', async () => {
    data();
    let loggedOut = false;
    server.use(
      http.post(`${API}/auth/logout`, () => {
        loggedOut = true;
        return HttpResponse.json({ signedOut: true });
      }),
    );
    saveLogin();
    start('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
    expect(loggedOut).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', accessToken: null });
  });

  it('sends the user to the login page when the refresh token is no longer valid', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Session expired'), { status: 401 }),
      ),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
      http.get(`${API}/plugins`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid or expired token'), { status: 401 }),
      ),
    );
    saveLogin();
    start('/');
    expect(await screen.findByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
