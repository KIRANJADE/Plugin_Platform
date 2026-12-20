import { formatDateTime } from '@platform/plugin-sdk';
import type { Note } from './types';

interface Props {
  notes: Note[];
  searching: boolean;
  /** Shown when there are no notes and no search is active. */
  emptyMessage?: string;
}

export function NoteList({ notes, searching, emptyMessage }: Props): React.JSX.Element {
  if (notes.length === 0) {
    return (
      <p className="empty">
        {searching
          ? 'No notes match your search.'
          : (emptyMessage ?? 'No notes yet. Click “New note” to add the first one.')}
      </p>
    );
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col">Body</th>
            <th scope="col">Created at</th>
          </tr>
        </thead>
        <tbody>
          {notes.map((note) => (
            <tr key={note.id}>
              <th scope="row">{note.title}</th>
              <td className="body-cell">{note.body}</td>
              <td className="date-cell">
                <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
