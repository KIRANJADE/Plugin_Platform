import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HostApi, PluginUiModule } from '@platform/plugin-sdk';
import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { renderApp } from '../test/render';
import { PluginHost } from './PluginHost';
import type { ModuleLoader } from './loader';

const plugin = { id: 'notes', name: 'Notes', uiEntry: '/plugins/notes/index.js' };

function moduleThat(mount: (c: HTMLElement, api: HostApi) => void): PluginUiModule & { unmountSpy: Mock } {
  const unmountSpy = vi.fn();
  return { mount, unmount: unmountSpy, unmountSpy };
}

describe('PluginHost', () => {
  it('mounts the plugin inside a shadow root and gives it a scoped host api', async () => {
    let received: HostApi | undefined;
    const module = moduleThat((container, api) => {
      received = api;
      container.textContent = 'hello from plugin';
    });
    const load: ModuleLoader = async () => module;
    renderApp(<PluginHost plugin={plugin} load={load} />);
    await waitFor(() =>
      expect(screen.getByTestId('plugin-host-notes').shadowRoot?.textContent).toContain('hello from plugin'),
    );
    expect(received?.pluginId).toBe('notes');
    expect(Object.keys(received ?? {}).sort()).toEqual(['http', 'notify', 'openPlugin', 'pluginId', 'reportError']);
  });

  it('unmounts the plugin cleanly when removed', async () => {
    const module = moduleThat(() => undefined);
    const view = renderApp(<PluginHost plugin={plugin} load={async () => module} />);
    await waitFor(() => expect(screen.getByTestId('plugin-host-notes')).toBeVisible());
    view.unmount();
    await waitFor(() => expect(module.unmountSpy).toHaveBeenCalledTimes(1));
  });

  it('shows a failure card when the bundle fails to load, and retry recovers', async () => {
    const load = vi
      .fn<ModuleLoader>()
      .mockRejectedValueOnce(new Error('The plugin could not be loaded.'))
      .mockResolvedValue(moduleThat((c) => void (c.textContent = 'ok')));
    renderApp(
      <div>
        <p>shell is alive</p>
        <PluginHost plugin={plugin} load={load} />
      </div>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Notes failed');
    expect(screen.getByText('shell is alive')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('shows a failure card when mount throws', async () => {
    const module = moduleThat(() => {
      throw new Error('boom in mount');
    });
    renderApp(<PluginHost plugin={plugin} load={async () => module} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('boom in mount');
  });

  it('shows a failure card when the plugin reports a runtime crash', async () => {
    let report: HostApi['reportError'] | undefined;
    const module = moduleThat((_c, api) => void (report = api.reportError));
    renderApp(<PluginHost plugin={plugin} load={async () => module} />);
    await waitFor(() => expect(report).toBeDefined());
    report?.(new Error('render crashed'));
    expect(await screen.findByRole('alert')).toHaveTextContent('render crashed');
  });

  it('shows toasts when the plugin calls notify', async () => {
    const module = moduleThat((_c, api) => api.notify('Saved!', 'info'));
    renderApp(<PluginHost plugin={plugin} load={async () => module} />);
    expect(await screen.findByText('Saved!')).toBeInTheDocument();
  });
});
