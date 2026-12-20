import { describe, expect, it } from 'vitest';
import { ErrorCode, PlatformError, PluginState } from '@platform/plugin-sdk';
import type { FindOptions, PluginContract, PluginRequest } from '@platform/plugin-sdk';
import { matchPath } from './plugin-runtime.js';
import { codeOf, createHost, makeManifest } from './testing/fakes.js';
import type { Host } from './testing/fakes.js';

const REQ: PluginRequest = { params: {}, query: {}, body: null, requestId: 'r1' };

function plugin(handler: () => Promise<{ body: unknown }>): PluginContract {
  return {
    onActivate: async (ctx) => ctx.registerRoute({ method: 'GET', path: '/x', handler }),
    onDeactivate: async () => undefined,
  };
}

async function setup(handler: () => Promise<{ body: unknown }>, threshold = 3): Promise<Host> {
  const host = createHost(threshold);
  host.loader.plugins.set('plugins/demo/api', plugin(handler));
  await host.registry.register(makeManifest());
  await host.lifecycle.enable('demo');
  return host;
}

describe('PluginDispatcher', () => {
  it('returns the plugin response for an active plugin', async () => {
    const host = await setup(async () => ({ body: { ok: true } }));
    await expect(host.dispatcher.dispatch('demo', 'GET', '/x', REQ)).resolves.toEqual({ body: { ok: true } });
  });

  it('returns PLUGIN_NOT_FOUND for an unknown plugin and an unknown route', async () => {
    const host = await setup(async () => ({ body: 1 }));
    expect(await codeOf(host.dispatcher.dispatch('ghost', 'GET', '/x', REQ))).toBe('PLUGIN_NOT_FOUND');
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/nope', REQ))).toBe('PLUGIN_NOT_FOUND');
  });

  it('returns PLUGIN_DISABLED for a disabled plugin', async () => {
    const host = await setup(async () => ({ body: 1 }));
    await host.lifecycle.disable('demo');
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ))).toBe('PLUGIN_DISABLED');
  });

  it('returns PLUGIN_INCOMPATIBLE for an incompatible plugin', async () => {
    const host = createHost();
    await host.registry.register(makeManifest({ apiVersion: '5.x' }));
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ))).toBe('PLUGIN_INCOMPATIBLE');
  });

  it('hides handler internals: unexpected errors become INTERNAL_ERROR and count as failures', async () => {
    const host = await setup(async () => {
      throw new Error('secret stack detail');
    });
    try {
      await host.dispatcher.dispatch('demo', 'GET', '/x', REQ);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(PlatformError);
      expect((error as PlatformError).code).toBe(ErrorCode.InternalError);
      expect((error as PlatformError).message).not.toContain('secret');
    }
    expect(host.registry.require('demo').failureCount).toBe(1);
  });

  it('passes validation errors through without counting a failure', async () => {
    const host = await setup(async () => {
      throw new PlatformError(ErrorCode.ValidationError, 'bad input');
    });
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ))).toBe('VALIDATION_ERROR');
    expect(host.registry.require('demo').failureCount).toBe(0);
  });

  it('stops calling the plugin after the circuit opens (503 PLUGIN_FAILED)', async () => {
    let calls = 0;
    const host = await setup(async () => {
      calls += 1;
      throw new Error('x');
    }, 2);
    await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ));
    await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ));
    expect(host.registry.require('demo').state).toBe(PluginState.Failed);
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ))).toBe('PLUGIN_FAILED');
    expect(calls).toBe(2);
  });
});

describe('capability facade', () => {
  it('denies storage use without storage:own', async () => {
    const host = createHost();
    host.loader.plugins.set('plugins/demo/api', {
      onActivate: async (ctx) =>
        ctx.registerRoute({
          method: 'GET',
          path: '/x',
          handler: async () => ({ body: await ctx.storage.find('items') }),
        }),
      onDeactivate: async () => undefined,
    });
    await host.registry.register(makeManifest({ permissions: ['http:routes'] }));
    await host.lifecycle.enable('demo');
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/x', REQ))).toBe('PERMISSION_DENIED');
  });

  it('denies route registration without http:routes', async () => {
    const host = createHost();
    host.loader.plugins.set(
      'plugins/demo/api',
      plugin(async () => ({ body: 1 })),
    );
    await host.registry.register(makeManifest({ permissions: [] }));
    expect(await codeOf(host.lifecycle.enable('demo'))).toBe('PLUGIN_FAILED');
  });

  it('namespaces storage per plugin and rejects bad collection names', async () => {
    const host = createHost();
    host.loader.plugins.set('plugins/demo/api', {
      onActivate: async (ctx) => {
        await ctx.storage.insertOne('items', { _id: '1' });
        await expect(ctx.storage.insertOne('../other', {})).rejects.toBeInstanceOf(PlatformError);
      },
      onDeactivate: async () => undefined,
    });
    await host.registry.register(makeManifest());
    await host.lifecycle.enable('demo');
    expect([...host.storage.collections.keys()]).toEqual(['demo_items']);
  });
});

describe('storage query validation', () => {
  it.each([
    ['operator in field name', { search: { text: 'x', fields: ['$where'] } }],
    ['too many fields', { search: { text: 'x', fields: ['a', 'b', 'c', 'd', 'e', 'f'] } }],
    ['negative skip', { skip: -1 }],
    ['fractional limit', { limit: 1.5 }],
    ['huge limit', { limit: 5000 }],
    ['very long search', { search: { text: 'x'.repeat(101), fields: ['a'] } }],
  ])('rejects %s', async (_name, options: FindOptions) => {
    const host = createHost();
    const results: unknown[] = [];
    host.loader.plugins.set('plugins/demo/api', {
      onActivate: async (ctx) => {
        results.push(await ctx.storage.find('items', options).catch((e: unknown) => e));
        if (options.search) {
          results.push(await ctx.storage.count('items', { search: options.search }).catch((e: unknown) => e));
        }
      },
      onDeactivate: async () => undefined,
    });
    await host.registry.register(makeManifest());
    await host.lifecycle.enable('demo');
    expect(results.length).toBeGreaterThanOrEqual(1);
    for (const r of results) expect((r as PlatformError).code).toBe(ErrorCode.ValidationError);
  });

  it('accepts a normal search, skip and limit', async () => {
    const host = createHost();
    let found: unknown[] = [];
    host.loader.plugins.set('plugins/demo/api', {
      onActivate: async (ctx) => {
        await ctx.storage.insertOne('items', { _id: '1', title: 'Hello World' });
        await ctx.storage.insertOne('items', { _id: '2', title: 'other' });
        found = await ctx.storage.find('items', {
          skip: 0,
          limit: 10,
          search: { text: 'hello', fields: ['title'] },
        });
      },
      onDeactivate: async () => undefined,
    });
    await host.registry.register(makeManifest());
    await host.lifecycle.enable('demo');
    expect(found).toHaveLength(1);
  });
});

describe('route paths with parameters', () => {
  it('matches :name segments and returns the values', () => {
    expect(matchPath('/notes/:id', '/notes/abc-1')).toEqual({ id: 'abc-1' });
    expect(matchPath('/a/:x/b/:y', '/a/1/b/2')).toEqual({ x: '1', y: '2' });
    expect(matchPath('/notes', '/notes')).toEqual({});
  });

  it.each([
    ['/notes/:id', '/notes'],
    ['/notes/:id', '/notes/a/b'],
    ['/notes/:id', '/other/a'],
    ['/notes/:id', '/notes/'],
    ['/notes/:id', '/notes/a b'],
    ['/notes/:id', '/notes/../x'],
    ['/notes/:id', '/notes/' + 'a'.repeat(65)],
  ])('does not match %s with %s', (pattern, path) => {
    expect(matchPath(pattern, path)).toBeNull();
  });

  it('passes the parameters to the handler and respects the method', async () => {
    const host = createHost();
    host.loader.plugins.set('plugins/demo/api', {
      onActivate: async (ctx) => {
        ctx.registerRoute({
          method: 'DELETE',
          path: '/things/:id',
          handler: async (req) => ({ body: { id: req.params['id'] } }),
        });
      },
      onDeactivate: async () => undefined,
    });
    await host.registry.register(makeManifest());
    await host.lifecycle.enable('demo');
    await expect(host.dispatcher.dispatch('demo', 'DELETE', '/things/42', REQ)).resolves.toEqual({
      body: { id: '42' },
    });
    expect(await codeOf(host.dispatcher.dispatch('demo', 'GET', '/things/42', REQ))).toBe('PLUGIN_NOT_FOUND');
  });
});

describe('storage findOne, updateOne and deleteOne', () => {
  it('works on own documents and rejects bad ids and patches', async () => {
    const host = createHost();
    const out: Record<string, unknown> = {};
    host.loader.plugins.set('plugins/demo/api', {
      onActivate: async (ctx) => {
        await ctx.storage.insertOne('items', { _id: 'a1', title: 'x' });
        out['found'] = await ctx.storage.findOne('items', 'a1');
        out['missing'] = await ctx.storage.findOne('items', 'zzz');
        out['updated'] = await ctx.storage.updateOne('items', 'a1', { title: 'y' });
        out['updatedMissing'] = await ctx.storage.updateOne('items', 'zzz', { title: 'y' });
        out['after'] = await ctx.storage.findOne('items', 'a1');
        out['badId'] = await ctx.storage.findOne('items', '../x').catch((e: unknown) => (e as PlatformError).code);
        out['badPatch'] = await ctx.storage
          .updateOne('items', 'a1', { $set: 1 })
          .catch((e: unknown) => (e as PlatformError).code);
        out['idPatch'] = await ctx.storage
          .updateOne('items', 'a1', { _id: 'b' })
          .catch((e: unknown) => (e as PlatformError).code);
        out['deleted'] = await ctx.storage.deleteOne('items', 'a1');
        out['deletedAgain'] = await ctx.storage.deleteOne('items', 'a1');
      },
      onDeactivate: async () => undefined,
    });
    await host.registry.register(makeManifest());
    await host.lifecycle.enable('demo');
    expect(out).toMatchObject({
      found: { _id: 'a1', title: 'x' },
      missing: null,
      updated: true,
      updatedMissing: false,
      after: { title: 'y' },
      badId: 'VALIDATION_ERROR',
      badPatch: 'VALIDATION_ERROR',
      idPatch: 'VALIDATION_ERROR',
      deleted: true,
      deletedAgain: false,
    });
  });
});
