import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { SessionService } from './session';

const SessionContext = createContext<SessionService | null>(null);

export function SessionProvider({
  service,
  children,
}: {
  service: SessionService;
  children: ReactNode;
}): React.JSX.Element {
  return <SessionContext.Provider value={service}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionService {
  const service = useContext(SessionContext);
  if (!service) throw new Error('useSession must be used inside SessionProvider');
  return service;
}
