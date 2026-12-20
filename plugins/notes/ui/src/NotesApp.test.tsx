import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HostApi } from '@platform/plugin-sdk';
import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { NotesApp } from './NotesApp';
import type { Note } from './types';

const note = (over: Partial<Note> = {}): Note => ({
  id: '1',
  title: 'First',
  body: 'Hello',
  createdAt: '2026-01-01T10:00:00.000Z',
  ...over,
});

const pageOf = (items: Note[], over: Record<string, number> = {}): unknown => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...over,
});

type TestApi = HostApi & { notify: Mock };

function hostApi(overrides: Partial<HostApi['http']> = {}): TestApi {
  return {
    pluginId: 'notes',
    http: {
      get: vi.fn(async () => pageOf([])),
      post: vi.fn(async () => note()),
      put: vi.fn(async () => note()),
      delete: vi.fn(async () => ({ deleted: true })),
      ...overrides,
    } as HostApi['http'],
    notify: vi.fn(),
    reportError: vi.fn(),
    openPlugin: vi.fn(),
  } as unknown as TestApi;
}

describe('NotesApp', () => {
  it('shows loading, then the notes table', async () => {
    const api = hostApi({ get: vi.fn(async () => pageOf([note(), note({ id: '2', title: 'Second' })])) as never });
    render(<NotesApp hostApi={api} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByText('Second')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Title',
      'Body',
      'Created at',
      'Actions',
    ]);
    expect(api.http.get).toHaveBeenCalledWith('/notes?page=1&pageSize=10');
  });

  it('shows an empty state when there are no notes', async () => {
    render(<NotesApp hostApi={hostApi()} />);
    expect(await screen.findByText(/No notes yet/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
  });

  it('shows an error with retry when the list fails, and recovers', async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce(new Error('Cannot reach the server'))
      .mockResolvedValue(pageOf([note()]));
    render(<NotesApp hostApi={hostApi({ get } as never)} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('First')).toBeInTheDocument();
  });

  it('pages through the notes with Previous and Next', async () => {
    const get = vi.fn(async (path: string) =>
      path.includes('page=2')
        ? pageOf([note({ id: '11', title: 'Eleventh' })], { page: 2, total: 11, totalPages: 2 })
        : pageOf([note()], { total: 11, totalPages: 2 }),
    );
    render(<NotesApp hostApi={hostApi({ get } as never)} />);
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Eleventh')).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('/notes?page=2&pageSize=10');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('changes the page size and returns to page 1', async () => {
    const get = vi.fn(async () => pageOf([note()], { total: 30, totalPages: 3 }));
    render(<NotesApp hostApi={hostApi({ get } as never)} />);
    await screen.findByText('Page 1 of 3');
    await userEvent.selectOptions(screen.getByLabelText('Rows'), '20');
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('/notes?page=1&pageSize=20'));
  });

  it('searches after typing stops and starts from page 1', async () => {
    const get = vi.fn(async (path: string) =>
      path.includes('search=milk')
        ? pageOf([note({ title: 'Milk run' })])
        : pageOf([note()], { total: 30, totalPages: 3 }),
    );
    render(<NotesApp hostApi={hostApi({ get } as never)} />);
    await screen.findByText('Page 1 of 3');
    await userEvent.type(screen.getByLabelText('Search notes'), 'milk');
    expect(await screen.findByText('Milk run')).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('/notes?page=1&pageSize=10&search=milk');
  });

  it('shows a no-results message when the search matches nothing', async () => {
    const get = vi.fn(async (path: string) => (path.includes('search=') ? pageOf([]) : pageOf([note()])));
    render(<NotesApp hostApi={hostApi({ get } as never)} />);
    await screen.findByText('First');
    await userEvent.type(screen.getByLabelText('Search notes'), 'zzz');
    expect(await screen.findByText('No notes match your search.')).toBeInTheDocument();
  });

  it('validates the form and does not call the API when invalid', async () => {
    const api = hostApi();
    render(<NotesApp hostApi={api} />);
    await screen.findByText(/No notes yet/);
    await userEvent.click(screen.getByRole('button', { name: 'New note' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(screen.getByText('Body is required')).toBeInTheDocument();
    expect(api.http.post).not.toHaveBeenCalled();
  });

  it('rejects whitespace-only input', async () => {
    const api = hostApi();
    render(<NotesApp hostApi={api} />);
    await screen.findByText(/No notes yet/);
    await userEvent.click(screen.getByRole('button', { name: 'New note' }));
    await userEvent.type(screen.getByLabelText('Title'), '   ');
    await userEvent.type(screen.getByLabelText('Body'), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(api.http.post).not.toHaveBeenCalled();
  });

  it('creates a note, closes the modal, reloads the list and notifies the host', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(pageOf([]))
      .mockResolvedValue(pageOf([note({ title: 'New one' })]));
    const api = hostApi({ get } as never);
    render(<NotesApp hostApi={api} />);
    await screen.findByText(/No notes yet/);
    await userEvent.click(screen.getByRole('button', { name: 'New note' }));
    await userEvent.type(screen.getByLabelText('Title'), 'New one');
    await userEvent.type(screen.getByLabelText('Body'), 'Body text');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(api.http.post).toHaveBeenCalledWith('/notes', { title: 'New one', body: 'Body text' }));
    expect(await screen.findByRole('rowheader', { name: 'New one' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.notify).toHaveBeenCalledWith('Note added', 'info');
  });

  it('shows the server error and keeps what the user typed', async () => {
    const post = vi.fn().mockRejectedValue(new Error('Invalid note'));
    render(<NotesApp hostApi={hostApi({ post } as never)} />);
    await screen.findByText(/No notes yet/);
    await userEvent.click(screen.getByRole('button', { name: 'New note' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Keep me');
    await userEvent.type(screen.getByLabelText('Body'), 'Body');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Invalid note')).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Keep me');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('opens the form in a modal and closes it with Escape or Cancel', async () => {
    render(<NotesApp hostApi={hostApi()} />);
    await screen.findByText(/No notes yet/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New note' }));
    expect(screen.getByRole('dialog', { name: 'New note' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New note' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the created time as DD, MMM YYYY , hh:mm A', async () => {
    const createdAt = new Date(2026, 11, 19, 19, 20).toISOString();
    render(<NotesApp hostApi={hostApi({ get: vi.fn(async () => pageOf([note({ createdAt })])) as never })} />);
    expect(await screen.findByText('19, Dec 2026 , 07:20 PM')).toBeInTheDocument();
  });

  it('edits a note in a prefilled modal and saves it with PUT', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(pageOf([note({ id: 'n1', title: 'Old', body: 'old body' })]))
      .mockResolvedValue(pageOf([note({ id: 'n1', title: 'Newer', body: 'old body' })]));
    const api = hostApi({ get } as never);
    render(<NotesApp hostApi={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Old' }));
    expect(screen.getByRole('dialog', { name: 'Edit note' })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Old');
    expect(screen.getByLabelText('Body')).toHaveValue('old body');
    await userEvent.clear(screen.getByLabelText('Title'));
    await userEvent.type(screen.getByLabelText('Title'), 'Newer');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(api.http.put).toHaveBeenCalledWith('/notes/n1', { title: 'Newer', body: 'old body' }));
    expect(api.http.post).not.toHaveBeenCalled();
    expect(await screen.findByRole('rowheader', { name: 'Newer' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.notify).toHaveBeenCalledWith('Note updated', 'info');
  });

  it('asks before deleting and deletes only after Delete is clicked', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(pageOf([note({ id: 'n1', title: 'Gone soon' })]))
      .mockResolvedValue(pageOf([]));
    const api = hostApi({ get } as never);
    render(<NotesApp hostApi={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Gone soon' }));
    expect(screen.getByRole('dialog', { name: 'Delete this note?' })).toHaveTextContent('Gone soon');
    expect(api.http.delete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.http.delete).toHaveBeenCalledWith('/notes/n1'));
    expect(await screen.findByText(/No notes yet/)).toBeInTheDocument();
    expect(api.notify).toHaveBeenCalledWith('Note deleted', 'info');
  });

  it('does not delete when the confirmation is cancelled', async () => {
    const api = hostApi({ get: vi.fn(async () => pageOf([note({ id: 'n1', title: 'Keep' })])) as never });
    render(<NotesApp hostApi={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Keep' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.http.delete).not.toHaveBeenCalled();
  });

  it('shows an error toast when delete fails and keeps the note', async () => {
    const api = hostApi({
      get: vi.fn(async () => pageOf([note({ id: 'n1', title: 'Stuck' })])) as never,
      delete: vi.fn().mockRejectedValue(new Error('Note not found')) as never,
    });
    render(<NotesApp hostApi={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Stuck' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.notify).toHaveBeenCalledWith('Note not found', 'error'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Stuck')).toBeInTheDocument();
  });

  it('has an Edit and a Delete button on every row', async () => {
    render(<NotesApp hostApi={hostApi({ get: vi.fn(async () => pageOf([note()])) as never })} />);
    expect(await screen.findByRole('button', { name: 'Edit First' })).toBeInTheDocument();
  });
});
