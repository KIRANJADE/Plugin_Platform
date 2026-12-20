import { useCallback, useEffect, useState } from 'react';
import type { Page, ScopedHttp } from '@platform/plugin-sdk';

export interface AuditEvent {
  id: string;
  type: string;
  title: string;
  body: string;
  at: string;
}

export type AuditState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: Page<AuditEvent> };

export interface AuditQuery {
  page: number;
  pageSize: number;
  search: string;
}

const REFRESH_MS = 5000;

export function eventsPath({ page, pageSize, search }: AuditQuery): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search) params.set('search', search);
  return `/events?${params.toString()}`;
}

export function useAuditEvents(http: ScopedHttp, query: AuditQuery): { state: AuditState; reload: () => void } {
  const [state, setState] = useState<AuditState>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const { page, pageSize, search } = query;

  useEffect(() => {
    let cancelled = false;
    http
      .get<Page<AuditEvent>>(eventsPath({ page, pageSize, search }))
      .then((data) => !cancelled && setState({ status: 'ready', data }))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Something went wrong';
        if (!cancelled) setState({ status: 'error', message });
      });
    return () => {
      cancelled = true;
    };
  }, [http, page, pageSize, search, tick]);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { state, reload };
}
