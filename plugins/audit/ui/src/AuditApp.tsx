import { useEffect, useState } from 'react';
import { formatDateTime } from '@platform/plugin-sdk';
import type { HostApi } from '@platform/plugin-sdk';
import { Pager } from './Pager';
import styles from './styles.scss?inline';
import { useAuditEvents } from './useAuditEvents';
import { useDebounced } from './useDebounced';

const EVENT_LABEL: Readonly<Record<string, string>> = {
  'note.created': 'Created',
  'note.updated': 'Updated',
  'note.deleted': 'Deleted',
};

export function AuditApp({ hostApi }: { hostApi: HostApi }): React.JSX.Element {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText.trim());
  const { state, reload } = useAuditEvents(hostApi.http, { page, pageSize, search });

  useEffect(() => setPage(1), [search]);

  useEffect(() => {
    if (state.status === 'ready' && state.data.items.length === 0 && page > 1 && state.data.total > 0) {
      setPage(state.data.totalPages);
    }
  }, [state, page]);

  return (
    <section className="audit">
      <style>{styles}</style>
      <div className="toolbar">
        <input
          type="search"
          className="search"
          placeholder="Search title or body"
          aria-label="Search events"
          value={searchText}
          maxLength={100}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <button type="button" onClick={reload}>
          Refresh
        </button>
      </div>
      {state.status === 'loading' && <p role="status">Loading events…</p>}
      {state.status === 'error' && (
        <div role="alert" className="error-box">
          <p>{state.message}</p>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && state.data.items.length === 0 && (
        <p className="empty">{search ? 'No events match your search.' : 'No events yet.'}</p>
      )}
      {state.status === 'ready' && state.data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table" aria-label="Latest audit events">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Title</th>
                <th scope="col">Body</th>
                <th scope="col">Created at</th>
              </tr>
            </thead>
            <tbody>
              {state.data.items.map((event) => (
                <tr key={event.id}>
                  <td>
                    <span className={`badge ${event.type.replace('note.', '')}`}>
                      {EVENT_LABEL[event.type] ?? event.type}
                    </span>
                  </td>
                  <th scope="row">{event.title}</th>
                  <td className="body-cell">{event.body || '—'}</td>
                  <td className="date-cell">
                    <time dateTime={event.at}>{formatDateTime(event.at)}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {state.status === 'ready' && state.data.total > 0 && (
        <Pager page={state.data} onPage={setPage} onPageSize={(n) => (setPageSize(n), setPage(1))} />
      )}
    </section>
  );
}
