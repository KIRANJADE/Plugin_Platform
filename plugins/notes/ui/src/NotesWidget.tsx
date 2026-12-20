import type { HostApi } from '@platform/plugin-sdk';
import { NoteList } from './NoteList';
import styles from './styles.scss?inline';
import { useNotes } from './useNotes';

const LATEST = 10;
const QUERY = { page: 1, pageSize: LATEST, search: '' } as const;

/** Dashboard card: the latest few notes and a link to the full page. */
export function NotesWidget({ hostApi }: { hostApi: HostApi }): React.JSX.Element {
  const { state, reload } = useNotes(hostApi.http, QUERY);

  return (
    <section className="widget" aria-labelledby="notes-widget-title">
      <style>{styles}</style>
      <header className="widget-head">
        <h2 id="notes-widget-title">Notes</h2>
        <a
          href="/plugin/notes"
          onClick={(event) => {
            event.preventDefault();
            hostApi.openPlugin();
          }}
        >
          View all
        </a>
      </header>
      {state.status === 'loading' && <p role="status">Loading notes…</p>}
      {state.status === 'error' && (
        <div role="alert" className="error-box">
          <p>{state.message}</p>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      )}
      {state.status === 'ready' && <NoteList notes={state.data.items} searching={false} emptyMessage="No notes yet." />}
    </section>
  );
}
