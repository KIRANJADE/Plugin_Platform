import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import type { InitialEntry } from 'react-router';
import { useAuthStore } from '../features/auth/authStore';
import { SessionProvider } from '../features/auth/SessionContext';
import type { SessionService } from '../features/auth/session';
import { ApiProvider } from '../shared/api/ApiContext';
import { createHttpClient } from '../shared/api/http';
import { useUiStore } from '../shared/state/uiStore';
import { ToastHost } from '../shell/ToastHost';
import { API } from './server';

export const adminUser = { id: 'u1', username: 'Admin', role: 'admin' } as const;

/** A session that does nothing on the network. Tests of the real one live in session.test.ts. */
export function fakeSession(overrides: Partial<SessionService> = {}): SessionService {
  return {
    bootstrap: async () => undefined,
    login: async () => undefined,
    logout: async () => void useAuthStore.getState().signOut(),
    refresh: async () => null,
    ...overrides,
  };
}

interface RenderOptions {
  /** Most tests are about pages behind the login, so the user starts signed in. */
  signedIn?: boolean;
  /** Set to "checking" to test the moment before the first refresh finishes. */
  checking?: boolean;
  session?: SessionService;
}

export function renderApp(ui: ReactElement, route: InitialEntry = '/', options: RenderOptions = {}): RenderResult {
  useUiStore.setState({ toasts: [], sidebarOpen: false });
  if (options.signedIn === false) useAuthStore.setState({ status: 'signedOut', user: null, accessToken: null });
  else useAuthStore.setState({ status: 'signedIn', user: adminUser, accessToken: 'test-token' });
  if (options.checking) useAuthStore.setState({ status: 'checking', user: null, accessToken: null });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <ApiProvider client={createHttpClient(API)}>
      <SessionProvider service={options.session ?? fakeSession()}>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[route]}>
            {ui}
            <ToastHost />
          </MemoryRouter>
        </QueryClientProvider>
      </SessionProvider>
    </ApiProvider>,
  );
}
