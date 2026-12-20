import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { waitFor } from '@testing-library/react';
import type { HostApi, PluginUiModule } from '@platform/plugin-sdk';
import { describe, expect, it, vi } from 'vitest';
import { isUiModule } from './loader';

const publicDir = resolve(import.meta.dirname, '../../public/plugins');

function api(id: string): HostApi {
  return {
    pluginId: id,
    http: {
      get: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 1 })),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    } as never,
    notify: vi.fn(),
    reportError: vi.fn(),
    openPlugin: vi.fn(),
  };
}

describe.each([
  ['notes', 'New note'],
  ['audit', 'Refresh'],
])('built %s bundle', (id, buttonLabel) => {
  const file = resolve(publicDir, id, 'index.js');

  it.skipIf(!existsSync(file))('follows the UI contract and renders inside a container', async () => {
    const module: unknown = await import(/* @vite-ignore */ pathToFileURL(file).href);
    expect(isUiModule(module)).toBe(true);
    const { mount, unmount } = module as PluginUiModule;
    const container = document.createElement('div');
    document.body.appendChild(container);
    mount(container, api(id));
    await waitFor(() => expect(container.querySelector('button')?.textContent).toBe(buttonLabel));
    expect(container.querySelector('style')?.textContent).toContain('font-family');
    unmount(container);
    await waitFor(() => expect(container.innerHTML).toBe(''));
  });
});
