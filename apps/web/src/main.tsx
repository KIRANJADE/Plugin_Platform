import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createQueryClient } from './app/queryClient';
import { apiBaseUrl } from './shared/api/config';
import { createHttpClient } from './shared/api/http';
import './app/global.scss';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

createRoot(rootElement).render(
  <StrictMode>
    <App client={createHttpClient(apiBaseUrl(import.meta.env))} queryClient={createQueryClient()} />
  </StrictMode>,
);
