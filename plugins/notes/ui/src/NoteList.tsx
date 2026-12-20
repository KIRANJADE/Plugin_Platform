import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import NotesIcon from '@mui/icons-material/StickyNote2Outlined';
import { formatDateTime } from '@platform/plugin-sdk';
import type { Note } from './types';

interface Props {
  notes: Note[];
  searching: boolean;
  /** Shown when there are no notes and no search is active. */
  emptyMessage?: string;
  /** When given, each row gets Edit and Delete buttons. */
  onEdit?: (note: Note) => void;
  onDelete?: (note: Note) => void;
}

export function NoteList({ notes, searching, emptyMessage, onEdit, onDelete }: Props): React.JSX.Element {
  if (notes.length === 0) {
    return (
      <p className="empty">
        <NotesIcon fontSize="inherit" className="empty-icon" />
        <span>
          {searching
            ? 'No notes match your search.'
            : (emptyMessage ?? 'No notes yet. Click “New note” to add the first one.')}
        </span>
      </p>
    );
  }
  const actions = onEdit !== undefined || onDelete !== undefined;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col">Body</th>
            <th scope="col">Created at</th>
            {actions && (
              <th scope="col" className="actions-col">
                Actions
              </th>
            )}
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
              {actions && (
                <td className="actions-cell">
                  {onEdit && (
                    <button
                      type="button"
                      className="icon-action"
                      aria-label={`Edit ${note.title}`}
                      title="Edit"
                      onClick={() => onEdit(note)}
                    >
                      <EditIcon fontSize="inherit" />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      className="icon-action danger"
                      aria-label={`Delete ${note.title}`}
                      title="Delete"
                      onClick={() => onDelete(note)}
                    >
                      <DeleteIcon fontSize="inherit" />
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
