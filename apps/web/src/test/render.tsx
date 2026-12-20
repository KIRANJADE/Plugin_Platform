import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { ApiProvider } from '../shared/api/ApiContext';
import { createHttpClient } from '../shared/api/http';
import { useUiStore } from '../shared/state/uiStore';
import { ToastHost } from '../shell/ToastHost';
import { API } from './server';

export function renderApp(ui: ReactElement, route = '/'): RenderResult {
  useUiStore.setState({ toasts: [], sidebarOpen: false });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <ApiProvider client={createHttpClient(API)}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>
          {ui}
          <ToastHost />
        </MemoryRouter>
      </QueryClientProvider>
    </ApiProvider>,
  );
}
