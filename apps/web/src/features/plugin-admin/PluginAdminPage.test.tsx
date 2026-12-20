import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PluginView } from '@platform/plugin-sdk';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { errorBody, pluginView } from '../../test/fixtures';
import { renderApp } from '../../test/render';
import { API, server } from '../../test/server';
import { PluginAdminPage } from './PluginAdminPage';

function statefulApi(initial: PluginView[]): { posts: string[] } {
  const plugins = [...initial];
  const posts: string[] = [];
  server.use(
    http.get(`${API}/plugins`, () => HttpResponse.json(plugins)),
    http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
    http.post(`${API}/plugins/:id/:action`, async ({ params }) => {
      const index = plugins.findIndex((p) => p.id === params['id']);
      const enable = params['action'] === 'enable';
      plugins[index] = { ...plugins[index]!, state: enable ? 'active' : 'disabled', enabled: enable };
      posts.push(`${String(params['id'])}:${String(params['action'])}`);
      await new Promise((r) => setTimeout(r, 30));
      return HttpResponse.json(plugins[index]);
    }),
  );
  return { posts };
}

describe('PluginAdminPage', () => {
  it('lists plugins with version and status', async () => {
    statefulApi([pluginView(), pluginView({ id: 'audit', name: 'Audit Trail', state: 'disabled', enabled: false })]);
    renderApp(<PluginAdminPage />);
    const list = await screen.findByRole('list', { name: 'Installed plugins' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('Active')).toBeInTheDocument();
    expect(within(list).getByText('Disabled')).toBeInTheDocument();
  });

  it('disables a plugin through the API and shows the new state', async () => {
    const { posts } = statefulApi([pluginView()]);
    renderApp(<PluginAdminPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable Notes' }));
    expect(await screen.findByRole('button', { name: 'Enable Notes' })).toBeInTheDocument();
    expect(posts).toEqual(['notes:disable']);
    expect(screen.getByText('Notes disabled')).toBeInTheDocument();
  });

  it('handles a double click: only one request is sent', async () => {
    const { posts } = statefulApi([pluginView()]);
    renderApp(<PluginAdminPage />);
    const button = await screen.findByRole('button', { name: 'Disable Notes' });
    await userEvent.dblClick(button);
    await screen.findByRole('button', { name: 'Enable Notes' });
    expect(posts).toHaveLength(1);
  });

  it('shows an empty state when there are no plugins', async () => {
    statefulApi([]);
    renderApp(<PluginAdminPage />);
    expect(await screen.findByText('No plugins installed')).toBeInTheDocument();
  });

  it('shows an error with retry when the list fails to load', async () => {
    server.use(
      http.get(`${API}/plugins`, () =>
        HttpResponse.json(errorBody('INTERNAL_ERROR', 'Internal error'), { status: 500 }),
      ),
    );
    renderApp(<PluginAdminPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Internal error');
    server.use(http.get(`${API}/plugins`, () => HttpResponse.json([pluginView()])));
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Notes')).toBeInTheDocument();
  });

  it('shows an error toast when a toggle fails and keeps the old state', async () => {
    server.use(
      http.get(`${API}/plugins`, () => HttpResponse.json([pluginView()])),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
      http.post(`${API}/plugins/:id/:action`, () =>
        HttpResponse.json(errorBody('PLUGIN_FAILED', 'Plugin failed to activate'), { status: 503 }),
      ),
    );
    renderApp(<PluginAdminPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable Notes' }));
    expect(await screen.findByText('Plugin failed to activate')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable Notes' })).toBeEnabled());
  });

  it('disables the toggle for an incompatible plugin and shows why', async () => {
    statefulApi([
      pluginView({
        state: 'incompatible',
        enabled: false,
        health: { failureCount: 0, lastErrorAt: null, reason: 'apiVersion 9.x is not supported' },
      }),
    ]);
    renderApp(<PluginAdminPage />);
    expect(await screen.findByRole('button', { name: 'Enable Notes' })).toBeDisabled();
    expect(screen.getByText(/9\.x is not supported/)).toBeInTheDocument();
  });
});
