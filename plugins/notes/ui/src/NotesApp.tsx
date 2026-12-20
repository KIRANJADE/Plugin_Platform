import { useCallback, useEffect, useState } from 'react';
import type { HostApi } from '@platform/plugin-sdk';
import { Modal } from './Modal';
import { NoteForm } from './NoteForm';
import { NoteList } from './NoteList';
import { Pager } from './Pager';
import styles from './styles.scss?inline';
import type { Note } from './types';
import { useDebounced } from './useDebounced';
import { useNotes } from './useNotes';
import type { NoteFormValues } from './schema';

export function NotesApp({ hostApi }: { hostApi: HostApi }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText.trim());
  const { state, reload } = useNotes(hostApi.http, { page, pageSize, search });
  const close = useCallback(() => setOpen(false), []);

  // A new search starts from page 1.
  useEffect(() => setPage(1), [search]);

  // If the current page no longer exists (for example after a search), go to the last one.
  useEffect(() => {
    if (state.status === 'ready' && state.data.items.length === 0 && page > 1 && state.data.total > 0) {
      setPage(state.data.totalPages);
    }
  }, [state, page]);

  const create = async (values: NoteFormValues): Promise<void> => {
    await hostApi.http.post<Note>('/notes', values);
    hostApi.notify('Note added', 'info');
    setOpen(false);
    setPage(1);
    reload();
  };

  return (
    <section className="notes">
      <style>{styles}</style>
      <div className="toolbar">
        <input
          type="search"
          className="search"
          placeholder="Search title or body"
          aria-label="Search notes"
          value={searchText}
          maxLength={100}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <button type="button" onClick={() => setOpen(true)}>
          New note
        </button>
      </div>
      {state.status === 'loading' && <p role="status">Loading notes…</p>}
      {state.status === 'error' && (
        <div role="alert" className="error-box">
          <p>{state.message}</p>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          <NoteList notes={state.data.items} searching={search !== ''} />
          {state.data.total > 0 && (
            <Pager page={state.data} onPage={setPage} onPageSize={(n) => (setPageSize(n), setPage(1))} />
          )}
        </>
      )}
      {open && (
        <Modal title="New note" onClose={close}>
          <NoteForm onCreate={create} onCancel={close} />
        </Modal>
      )}
    </section>
  );
}
