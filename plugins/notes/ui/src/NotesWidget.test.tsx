import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HostApi } from '@platform/plugin-sdk';
import { describe, expect, it, vi } from 'vitest';
import { NotesWidget } from './NotesWidget';
import type { Note } from './types';

const note = (n: number): Note => ({
  id: String(n),
  title: `Note ${n}`,
  body: `Body ${n}`,
  createdAt: '2026-01-01T10:00:00.000Z',
});

const pageOf = (items: Note[]): unknown => ({ items, total: items.length, page: 1, pageSize: 10, totalPages: 1 });

function hostApi(get: ReturnType<typeof vi.fn>): HostApi & { openPlugin: ReturnType<typeof vi.fn> } {
  return {
    pluginId: 'notes',
    http: { get, post: vi.fn(), put: vi.fn(), delete: vi.fn() } as never,
    notify: vi.fn(),
    reportError: vi.fn(),
    openPlugin: vi.fn(),
  } as never;
}

describe('NotesWidget', () => {
  it('shows the latest notes as a table, up to 10, without pagination', async () => {
    const get = vi.fn(async () => pageOf([1, 2, 3].map(note)));
    render(<NotesWidget hostApi={hostApi(get)} />);
    expect(await screen.findByText('Note 1')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Title', 'Body', 'Created at']);
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Edit|Delete) / })).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/notes?page=1&pageSize=10');
  });

  it('opens the Notes page from View all', async () => {
    const api = hostApi(vi.fn(async () => pageOf([])));
    render(<NotesWidget hostApi={api} />);
    expect(await screen.findByText('No notes yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'View all' }));
    expect(api.openPlugin).toHaveBeenCalledTimes(1);
  });

  it('shows an error with retry', async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce(new Error('Plugin is disabled'))
      .mockResolvedValue(pageOf([note(1)]));
    render(<NotesWidget hostApi={hostApi(get)} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Plugin is disabled');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Note 1')).toBeInTheDocument();
  });
});
