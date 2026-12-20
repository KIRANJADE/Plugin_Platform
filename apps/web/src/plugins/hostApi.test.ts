import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '../shared/api/http';
import { createScopedHttp } from './hostApi';
import { isUiModule, loadPluginModule } from './loader';

function fakeClient(): HttpClient & { get: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn> } {
  return { get: vi.fn(async () => []), post: vi.fn(async () => ({})) } as never;
}

describe('createScopedHttp', () => {
  it('prefixes every call with the plugin own path', async () => {
    const client = fakeClient();
    const scoped = createScopedHttp(client, 'notes');
    await scoped.get('/notes');
    await scoped.post('/notes', { a: 1 });
    expect(client.get).toHaveBeenCalledWith('/plugins/notes/notes');
    expect(client.post).toHaveBeenCalledWith('/plugins/notes/notes', { a: 1 });
  });

  it.each(['/../audit/events', '//evil.example/x', 'http://evil.example', 'notes', '/a/../b', '/x\\y'])(
    'rejects the path %s without making a request',
    (path) => {
      const client = fakeClient();
      expect(() => createScopedHttp(client, 'notes').get(path)).toThrow('not allowed');
      expect(client.get).not.toHaveBeenCalled();
    },
  );
});

describe('plugin module contract', () => {
  it('accepts a module with mount and unmount only', () => {
    expect(isUiModule({ mount: () => undefined, unmount: () => undefined })).toBe(true);
    expect(isUiModule({ mount: () => undefined })).toBe(false);
    expect(isUiModule(null)).toBe(false);
    expect(isUiModule({ mount: 'x', unmount: 'y' })).toBe(false);
  });

  it('treats the widget exports as optional', () => {
    expect(isUiModule({ mount: () => undefined, unmount: () => undefined, mountWidget: () => undefined })).toBe(true);
  });

  it('refuses entries outside /plugins/', async () => {
    await expect(loadPluginModule('https://evil.example/x.js')).rejects.toThrow('Invalid plugin entry');
    await expect(loadPluginModule('/other/x.js')).rejects.toThrow('Invalid plugin entry');
  });
});
