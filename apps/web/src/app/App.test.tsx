import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from '../features/auth/authStore';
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
    refresh: session.refresh,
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

beforeEach(() => useAuthStore.setState({ status: 'checking', user: null, accessToken: null }));

describe('App sign-in flow', () => {
  it('opens the dashboard straight away when the refresh cookie is valid', async () => {
    data();
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.json(sessionBody())));
    start('/');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
  });

  it('shows the login page when there is no session, and remembers where the user wanted to go', async () => {
    data();
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Not signed in'), { status: 401 }),
      ),
      http.post(`${API}/auth/login`, () => HttpResponse.json(sessionBody('tok'))),
    );
    start('/plugins');
    expect(await screen.findByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    await userEvent.type(screen.getByLabelText('Username'), 'Admin');
    await userEvent.type(screen.getByLabelText('Password'), 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/plugins'));
  });

  it('refreshes an expired access token by itself and repeats the request', async () => {
    let plugins = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.json(sessionBody(plugins === 0 ? 'first' : 'second'))),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
      http.get(`${API}/plugins`, ({ request }) => {
        plugins += 1;
        if (request.headers.get('authorization') === 'Bearer first') {
          return HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid or expired token'), { status: 401 });
        }
        return HttpResponse.json([]);
      }),
    );
    start('/');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    await waitFor(() => expect(useAuthStore.getState().accessToken).toBe('second'));
  });

  it('signs out: calls the server, clears the token and shows the login page', async () => {
    data();
    let loggedOut = false;
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.json(sessionBody())),
      http.post(`${API}/auth/logout`, () => {
        loggedOut = true;
        return HttpResponse.json({ signedOut: true });
      }),
    );
    start('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
    expect(loggedOut).toBe(true);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', accessToken: null });
  });

  it('sends the user to the login page when the session ends in the middle of using the app', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, ({ request }) => {
        void request;
        return useAuthStore.getState().status === 'checking'
          ? HttpResponse.json(sessionBody('first'))
          : HttpResponse.json(errorBody('UNAUTHORIZED', 'Session expired'), { status: 401 });
      }),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
      http.get(`${API}/plugins`, () =>
        HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid or expired token'), { status: 401 }),
      ),
    );
    start('/');
    expect(await screen.findByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
  });
});
