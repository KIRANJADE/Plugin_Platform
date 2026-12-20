import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HostApi } from '@platform/plugin-sdk';
import { describe, expect, it, vi } from 'vitest';
import { AuditApp } from './AuditApp';
import type { AuditEvent } from './useAuditEvents';

const event = (over: Partial<AuditEvent> = {}): AuditEvent => ({
  id: 'e1',
  type: 'note.created',
  title: 'Welcome',
  body: 'Hello body',
  at: '2026-01-01T10:00:00.000Z',
  ...over,
});

const pageOf = (items: AuditEvent[], over: Record<string, number> = {}): unknown => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...over,
});

function hostApi(get: ReturnType<typeof vi.fn>): HostApi {
  return {
    pluginId: 'audit',
    http: { get, post: vi.fn(), put: vi.fn(), delete: vi.fn() } as never,
    notify: vi.fn(),
    reportError: vi.fn(),
    openPlugin: vi.fn(),
  };
}

describe('AuditApp', () => {
  it('requests the first page and lists events in a table', async () => {
    const get = vi.fn(async () => pageOf([event(), event({ id: 'e2', title: 'Second' })]));
    render(<AuditApp hostApi={hostApi(get)} />);
    expect(await screen.findByText('Second')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/events?page=1&pageSize=10');
    expect(screen.getAllByText('Hello body')).toHaveLength(2);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Event',
      'Title',
      'Body',
      'Created at',
    ]);
  });

  it('shows an empty state', async () => {
    render(<AuditApp hostApi={hostApi(vi.fn(async () => pageOf([])))} />);
    expect(await screen.findByText('No events yet.')).toBeInTheDocument();
  });

  it('shows an error with retry', async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce(new Error('Plugin is disabled'))
      .mockResolvedValue(pageOf([event()]));
    render(<AuditApp hostApi={hostApi(get)} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Plugin is disabled');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Welcome')).toBeInTheDocument();
  });

  it('refreshes on demand', async () => {
    const get = vi.fn(async () => pageOf([event()]));
    render(<AuditApp hostApi={hostApi(get)} />);
    await screen.findByText('Welcome');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('moves to the next page', async () => {
    const get = vi.fn(async (path: string) =>
      path.includes('page=2')
        ? pageOf([event({ id: 'e11', title: 'Eleventh' })], { page: 2, total: 11, totalPages: 2 })
        : pageOf([event()], { total: 11, totalPages: 2 }),
    );
    render(<AuditApp hostApi={hostApi(get)} />);
    await screen.findByText('Page 1 of 2');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Eleventh')).toBeInTheDocument();
  });

  it('searches and shows a no-results message', async () => {
    const get = vi.fn(async (path: string) => (path.includes('search=zzz') ? pageOf([]) : pageOf([event()])));
    render(<AuditApp hostApi={hostApi(get)} />);
    await screen.findByText('Welcome');
    await userEvent.type(screen.getByLabelText('Search events'), 'zzz');
    expect(await screen.findByText('No events match your search.')).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('/events?page=1&pageSize=10&search=zzz');
  });

  it('labels created, updated and deleted events', async () => {
    const get = vi.fn(async () =>
      pageOf([
        event({ id: 'a', type: 'note.deleted', title: 'D' }),
        event({ id: 'b', type: 'note.updated', title: 'U' }),
        event({ id: 'c', type: 'note.created', title: 'C' }),
      ]),
    );
    render(<AuditApp hostApi={hostApi(get)} />);
    await screen.findByText('D');
    expect(screen.getByText('Deleted')).toBeInTheDocument();
    expect(screen.getByText('Updated')).toBeInTheDocument();
    expect(screen.getByText('Created')).toBeInTheDocument();
  });
});
