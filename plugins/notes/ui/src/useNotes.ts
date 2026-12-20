import { useCallback, useEffect, useState } from 'react';
import type { Page, ScopedHttp } from '@platform/plugin-sdk';
import type { Note } from './types';

export type NotesState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: Page<Note> };

export interface NotesQuery {
  page: number;
  pageSize: number;
  search: string;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong';
}

export function notesPath({ page, pageSize, search }: NotesQuery): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search) params.set('search', search);
  return `/notes?${params.toString()}`;
}

export function useNotes(http: ScopedHttp, query: NotesQuery): { state: NotesState; reload: () => void } {
  const [state, setState] = useState<NotesState>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const { page, pageSize, search } = query;

  useEffect(() => {
    let cancelled = false;
    http
      .get<Page<Note>>(notesPath({ page, pageSize, search }))
      .then((data) => !cancelled && setState({ status: 'ready', data }))
      .catch((error: unknown) => !cancelled && setState({ status: 'error', message: messageOf(error) }));
    return () => {
      cancelled = true;
    };
  }, [http, page, pageSize, search, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { state, reload };
}
