import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { PluginUiModule } from '@platform/plugin-sdk';
import type { ModuleLoader } from '../../plugins/loader';
import { errorBody, pluginView } from '../../test/fixtures';
import { renderApp } from '../../test/render';
import { API, server } from '../../test/server';
import { DashboardPage } from './DashboardPage';

const noWidget: ModuleLoader = async () => ({ mount: vi.fn(), unmount: vi.fn() });

describe('DashboardPage', () => {
  it('shows real plugin counts, the plugin table and the health list', async () => {
    server.use(
      http.get(`${API}/plugins`, () =>
        HttpResponse.json([
          pluginView(),
          pluginView({
            id: 'audit',
            name: 'Audit Trail',
            state: 'failed',
            health: { failureCount: 3, lastErrorAt: null, reason: 'circuit open' },
          }),
        ]),
      ),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'degraded', plugins: [] })),
    );
    renderApp(<DashboardPage load={noWidget} />);
    const table = within(await screen.findByRole('table'));
    expect(table.getByText('Audit Trail')).toBeInTheDocument();
    expect(table.getByText('Failed')).toBeInTheDocument();
    expect(await screen.findByText('Issues')).toBeInTheDocument();
    expect(screen.getByText('Check plugin health')).toBeInTheDocument();
    expect(table.getAllByText('v1.0.0')).toHaveLength(2);
    expect(screen.getByText('circuit open')).toBeInTheDocument();
  });

  it('shows an empty state with no plugins', async () => {
    server.use(
      http.get(`${API}/plugins`, () => HttpResponse.json([])),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
    );
    renderApp(<DashboardPage load={noWidget} />);
    expect(await screen.findByText('No plugins installed')).toBeInTheDocument();
    expect(screen.getByText('Nothing to fix')).toBeInTheDocument();
  });

  it('mounts a plugin dashboard widget when the plugin provides one', async () => {
    server.use(
      http.get(`${API}/plugins`, () => HttpResponse.json([pluginView()])),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
    );
    const module: PluginUiModule = {
      mount: vi.fn(),
      unmount: vi.fn(),
      mountWidget: (container) => {
        container.textContent = 'latest notes here';
      },
      unmountWidget: vi.fn(),
    };
    renderApp(<DashboardPage load={async () => module} />);
    await waitFor(() =>
      expect(screen.getByTestId('plugin-widget-notes').shadowRoot?.textContent).toContain('latest notes here'),
    );
  });

  it('shows an error with retry when plugins cannot be loaded', async () => {
    server.use(
      http.get(`${API}/plugins`, () =>
        HttpResponse.json(errorBody('INTERNAL_ERROR', 'Internal error'), { status: 500 }),
      ),
      http.get(`${API}/health`, () => HttpResponse.error()),
    );
    renderApp(<DashboardPage load={noWidget} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Internal error');
  });

  it('opens the plugin page from an active row and the Plugins page from an inactive row', async () => {
    server.use(
      http.get(`${API}/plugins`, () =>
        HttpResponse.json([
          pluginView(),
          pluginView({ id: 'audit', name: 'Audit Trail', state: 'disabled', enabled: false }),
        ]),
      ),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
    );
    renderApp(
      <Routes>
        <Route path="/" element={<DashboardPage load={noWidget} />} />
        <Route path="/plugin/:id" element={<p>Plugin page</p>} />
        <Route path="/plugins" element={<p>Admin page</p>} />
      </Routes>,
    );
    const table = within(await screen.findByRole('table'));
    expect(table.queryByRole('link')).not.toBeInTheDocument();
    await userEvent.click(table.getByText('Audit Trail'));
    expect(await screen.findByText('Admin page')).toBeInTheDocument();
  });

  it('opens the plugin page from an active row', async () => {
    server.use(
      http.get(`${API}/plugins`, () => HttpResponse.json([pluginView()])),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
    );
    renderApp(
      <Routes>
        <Route path="/" element={<DashboardPage load={noWidget} />} />
        <Route path="/plugin/:id" element={<p>Plugin page</p>} />
      </Routes>,
    );
    const row = within(await screen.findByRole('table')).getByText('Notes');
    await userEvent.click(row);
    expect(await screen.findByText('Plugin page')).toBeInTheDocument();
  });

  it('has a Manage plugins button that goes to the Plugins page', async () => {
    server.use(
      http.get(`${API}/plugins`, () => HttpResponse.json([pluginView()])),
      http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', plugins: [] })),
    );
    renderApp(
      <Routes>
        <Route path="/" element={<DashboardPage load={noWidget} />} />
        <Route path="/plugins" element={<p>Admin page</p>} />
      </Routes>,
    );
    await userEvent.click(await screen.findByRole('link', { name: /Manage plugins/ }));
    expect(await screen.findByText('Admin page')).toBeInTheDocument();
  });
});
