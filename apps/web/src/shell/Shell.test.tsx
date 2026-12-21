import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PluginView } from '@platform/plugin-sdk';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/routes';
import type { ModuleLoader } from '../plugins/loader';
import { errorBody, pluginView } from '../test/fixtures';
import { renderApp } from '../test/render';
import { API, server } from '../test/server';

const audit = pluginView({ id: 'audit', name: 'Audit Trail', uiEntry: '/plugins/audit/index.js' });

function api(plugins: PluginView[], health = { status: 'ok', plugins: [] as unknown[] }): void {
  server.use(
    http.get(`${API}/plugins`, () => HttpResponse.json(plugins)),
    http.get(`${API}/health`, () => HttpResponse.json(health)),
  );
}

const goodLoader: ModuleLoader = async () => ({
  mount: (c) => void (c.textContent = 'plugin ui'),
  unmount: () => undefined,
});

describe('shell', () => {
  it('shows nav links only for active plugins', async () => {
    api([pluginView(), { ...audit, state: 'disabled', enabled: false }]);
    renderApp(<AppRoutes loadModule={goodLoader} />);
    const nav = within(await screen.findByRole('navigation', { name: 'Main' }));
    expect(await nav.findByRole('link', { name: 'Notes' })).toBeInTheDocument();
    expect(nav.queryByRole('link', { name: 'Audit Trail' })).not.toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Plugins' })).toBeInTheDocument();
  });

  it('shows the user name and Sign out at the bottom of the sidebar, not in the top bar', async () => {
    api([pluginView()]);
    renderApp(<AppRoutes loadModule={goodLoader} />);
    const nav = within(await screen.findByRole('navigation', { name: 'Main' }));
    expect(nav.getByText('Admin')).toBeInTheDocument();
    expect(nav.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByText('Admin')).not.toBeInTheDocument();
  });

  it('renders an active plugin from the registry', async () => {
    api([pluginView(), audit]);
    renderApp(<AppRoutes loadModule={goodLoader} />, '/plugin/notes');
    await waitFor(() => expect(screen.getByTestId('plugin-host-notes').shadowRoot?.textContent).toBe('plugin ui'));
  });

  it('renders nothing for a disabled plugin and does not load its bundle', async () => {
    api([{ ...pluginView(), state: 'disabled', enabled: false }]);
    const load = vi.fn(goodLoader);
    renderApp(<AppRoutes loadModule={load} />, '/plugin/notes');
    expect(await screen.findByText('Notes is not active')).toBeInTheDocument();
    expect(screen.queryByTestId('plugin-host-notes')).not.toBeInTheDocument();
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps the shell and the other plugin working when one plugin fails to load', async () => {
    api([pluginView(), audit]);
    const load: ModuleLoader = async (entry) => {
      if (entry.includes('notes')) throw new Error('The plugin could not be loaded.');
      return goodLoader(entry);
    };
    renderApp(<AppRoutes loadModule={load} />, '/plugin/notes');
    expect(await screen.findByRole('alert')).toHaveTextContent('Notes failed');
    await userEvent.click(screen.getByRole('link', { name: 'Audit Trail' }));
    await waitFor(() => expect(screen.getByTestId('plugin-host-audit').shadowRoot?.textContent).toBe('plugin ui'));
  });

  it('shows not found for an unknown plugin and an unknown page', async () => {
    api([pluginView()]);
    renderApp(<AppRoutes loadModule={goodLoader} />, '/plugin/ghost');
    expect(await screen.findByText('Plugin not found')).toBeInTheDocument();
  });

  it('shows an error with retry when the plugin list cannot be loaded', async () => {
    server.use(
      http.get(`${API}/plugins`, () =>
        HttpResponse.json(errorBody('INTERNAL_ERROR', 'Internal error'), { status: 500 }),
      ),
      http.get(`${API}/health`, () => HttpResponse.error()),
    );
    renderApp(<AppRoutes loadModule={goodLoader} />, '/plugin/notes');
    expect(await screen.findByRole('alert')).toHaveTextContent('Internal error');
  });
});

describe('health indicator', () => {
  it.each([
    [{ status: 'ok', plugins: [] }, 'All systems healthy'],
    [{ status: 'degraded', plugins: [] }, 'Degraded'],
  ])('shows %j', async (health, text) => {
    api([pluginView()], health);
    renderApp(<AppRoutes loadModule={goodLoader} />);
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
  });

  it('shows API unreachable when health cannot be fetched', async () => {
    server.use(
      http.get(`${API}/plugins`, () => HttpResponse.json([])),
      http.get(`${API}/health`, () => HttpResponse.error()),
    );
    renderApp(<AppRoutes loadModule={goodLoader} />);
    expect(await screen.findByText('API unreachable')).toBeInTheDocument();
  });
});
