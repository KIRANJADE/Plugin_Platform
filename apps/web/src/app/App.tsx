import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router';
import { SessionProvider } from '../features/auth/SessionContext';
import type { SessionService } from '../features/auth/session';
import { ApiProvider } from '../shared/api/ApiContext';
import type { HttpClient } from '../shared/api/http';
import { AppRoutes } from './routes';

interface Props {
  client: HttpClient;
  session: SessionService;
  queryClient: QueryClient;
}

export function App({ client, session, queryClient }: Props): React.JSX.Element {
  // Turns the refresh cookie into an access token before any page is shown.
  useEffect(() => {
    void session.bootstrap();
  }, [session]);

  return (
    <ApiProvider client={client}>
      <SessionProvider service={session}>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </QueryClientProvider>
      </SessionProvider>
    </ApiProvider>
  );
}
