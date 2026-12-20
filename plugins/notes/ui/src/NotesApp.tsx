import { useCallback, useEffect, useState } from 'react';
import type { HostApi } from '@platform/plugin-sdk';
import { Modal } from './Modal';
import { NoteForm } from './NoteForm';
import { NoteList } from './NoteList';
import { Pager } from './Pager';
import styles from './styles.scss?inline';
import type { Note } from './types';
import { useDebounced } from './useDebounced';
import { messageOf, useNotes } from './useNotes';
import type { NoteFormValues } from './schema';

export function NotesApp({ hostApi }: { hostApi: HostApi }): React.JSX.Element {
  /** `null`: closed. `'new'`: creating. A note: editing it. */
  const [editing, setEditing] = useState<Note | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText.trim());
  const { state, reload } = useNotes(hostApi.http, { page, pageSize, search });
  const close = useCallback(() => setEditing(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);

  // A new search starts from page 1.
  useEffect(() => setPage(1), [search]);

  // If the current page no longer exists (for example after a search), go to the last one.
  useEffect(() => {
    if (state.status === 'ready' && state.data.items.length === 0 && page > 1 && state.data.total > 0) {
      setPage(state.data.totalPages);
    }
  }, [state, page]);

  const save = async (values: NoteFormValues): Promise<void> => {
    if (editing !== null && editing !== 'new') {
      await hostApi.http.put<Note>(`/notes/${editing.id}`, values);
      hostApi.notify('Note updated', 'info');
    } else {
      await hostApi.http.post<Note>('/notes', values);
      hostApi.notify('Note added', 'info');
      setPage(1);
    }
    setEditing(null);
    reload();
  };

  const confirmDelete = async (): Promise<void> => {
    if (!deleting) return;
    try {
      await hostApi.http.delete<unknown>(`/notes/${deleting.id}`);
      hostApi.notify('Note deleted', 'info');
      setDeleting(null);
      reload();
    } catch (error) {
      hostApi.notify(messageOf(error), 'error');
      setDeleting(null);
    }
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
        <button type="button" onClick={() => setEditing('new')}>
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
          <NoteList notes={state.data.items} searching={search !== ''} onEdit={setEditing} onDelete={setDeleting} />
          {state.data.total > 0 && (
            <Pager page={state.data} onPage={setPage} onPageSize={(n) => (setPageSize(n), setPage(1))} />
          )}
        </>
      )}
      {editing !== null && (
        <Modal title={editing === 'new' ? 'New note' : 'Edit note'} onClose={close}>
          <NoteForm
            onSave={save}
            onCancel={close}
            {...(editing === 'new' ? {} : { initial: { title: editing.title, body: editing.body } })}
          />
        </Modal>
      )}
      {deleting && (
        <Modal title="Delete this note?" onClose={closeDelete}>
          <p className="confirm-text">“{deleting.title}” will be removed. This cannot be undone.</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={closeDelete}>
              Cancel
            </button>
            <button type="button" className="danger-btn" onClick={() => void confirmDelete()}>
              Delete
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
