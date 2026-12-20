import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { ApiProvider } from '../shared/api/ApiContext';
import type { HttpClient } from '../shared/api/http';
import { AppRoutes } from './routes';

interface Props {
  client: HttpClient;
  queryClient: QueryClient;
}

export function App({ client, queryClient }: Props): React.JSX.Element {
  return (
    <ApiProvider client={client}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </QueryClientProvider>
    </ApiProvider>
  );
}
