import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createQueryClient } from './app/queryClient';
import { useAuthStore, watchStorage } from './features/auth/authStore';
import { createSessionService } from './features/auth/session';
import { apiBaseUrl } from './shared/api/config';
import { createHttpClient } from './shared/api/http';
import './app/global.scss';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

const baseUrl = apiBaseUrl(import.meta.env);
// The auth client has no hooks: refreshing must never trigger another refresh.
const session = createSessionService(createHttpClient(baseUrl));
watchStorage();
const client = createHttpClient(baseUrl, undefined, {
  getToken: () => useAuthStore.getState().accessToken,
  refresh: session.refresh,
});

createRoot(rootElement).render(
  <StrictMode>
    <App client={client} session={session} queryClient={createQueryClient()} />
  </StrictMode>,
);
