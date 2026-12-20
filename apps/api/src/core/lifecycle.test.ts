import { describe, expect, it, vi } from 'vitest';
import type { PluginContract } from '@platform/plugin-sdk';
import { PluginState } from '@platform/plugin-sdk';
import { codeOf, createHost, makeManifest } from './testing/fakes.js';
import type { Host } from './testing/fakes.js';

function plugin(overrides: Partial<PluginContract> = {}): PluginContract {
  return {
    onActivate: vi.fn(async (ctx) => {
      ctx.registerRoute({ method: 'GET', path: '/ping', handler: async () => ({ body: 'pong' }) });
    }),
    onDeactivate: vi.fn(async () => undefined),
    ...overrides,
  };
}

async function setup(contract: PluginContract = plugin()): Promise<Host> {
  const host = createHost();
  host.loader.plugins.set('plugins/demo/api', contract);
  await host.registry.register(makeManifest());
  return host;
}

describe('PluginLifecycleService', () => {
  it('enables a plugin, persists it and registers its routes', async () => {
    const host = await setup();
    const record = await host.lifecycle.enable('demo');
    expect(record.state).toBe(PluginState.Active);
    expect(host.store.data.get('demo')).toMatchObject({ state: 'active', enabled: true });
    expect(host.runtime.findRoute('demo', 'GET', '/ping')).toBeDefined();
  });

  it('disables a plugin, persists it and removes its routes', async () => {
    const contract = plugin();
    const host = await setup(contract);
    await host.lifecycle.enable('demo');
    const record = await host.lifecycle.disable('demo');
    expect(record.state).toBe(PluginState.Disabled);
    expect(host.store.data.get('demo')).toMatchObject({ state: 'disabled', enabled: false });
    expect(host.runtime.findRoute('demo', 'GET', '/ping')).toBeUndefined();
    expect(contract.onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('is safe to enable or disable twice', async () => {
    const contract = plugin();
    const host = await setup(contract);
    await host.lifecycle.enable('demo');
    await host.lifecycle.enable('demo');
    await host.lifecycle.disable('demo');
    await host.lifecycle.disable('demo');
    expect(contract.onActivate).toHaveBeenCalledTimes(1);
    expect(contract.onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('serializes simultaneous enable calls (double click)', async () => {
    const contract = plugin();
    const host = await setup(contract);
    await Promise.all([host.lifecycle.enable('demo'), host.lifecycle.enable('demo'), host.lifecycle.enable('demo')]);
    expect(contract.onActivate).toHaveBeenCalledTimes(1);
  });

  it('returns PLUGIN_NOT_FOUND for an unknown plugin', async () => {
    const host = await setup();
    expect(await codeOf(host.lifecycle.enable('ghost'))).toBe('PLUGIN_NOT_FOUND');
    expect(await codeOf(host.lifecycle.disable('ghost'))).toBe('PLUGIN_NOT_FOUND');
  });

  it('refuses to enable an incompatible plugin', async () => {
    const host = createHost();
    await host.registry.register(makeManifest({ apiVersion: '9.x' }));
    expect(await codeOf(host.lifecycle.enable('demo'))).toBe('PLUGIN_INCOMPATIBLE');
    expect(host.registry.require('demo').state).toBe(PluginState.Incompatible);
  });

  it('marks the plugin failed when onActivate throws, and cleans up', async () => {
    const host = await setup(
      plugin({
        onActivate: async (ctx) => {
          ctx.registerRoute({ method: 'GET', path: '/ping', handler: async () => ({ body: 1 }) });
          throw new Error('boom');
        },
      }),
    );
    expect(await codeOf(host.lifecycle.enable('demo'))).toBe('PLUGIN_FAILED');
    expect(host.registry.require('demo').state).toBe(PluginState.Failed);
    expect(host.runtime.findRoute('demo', 'GET', '/ping')).toBeUndefined();
  });

  it('can re-enable a failed plugin once it works again', async () => {
    let broken = true;
    const host = await setup(
      plugin({
        onActivate: async () => {
          if (broken) throw new Error('boom');
        },
      }),
    );
    await codeOf(host.lifecycle.enable('demo'));
    broken = false;
    const record = await host.lifecycle.enable('demo');
    expect(record.state).toBe(PluginState.Active);
    expect(record.failureCount).toBe(0);
  });

  it('restoreEnabled activates enabled plugins and survives one failure', async () => {
    const host = createHost();
    host.loader.plugins.set('plugins/good/api', plugin());
    host.loader.plugins.set(
      'plugins/bad/api',
      plugin({
        onActivate: async () => {
          throw new Error('x');
        },
      }),
    );
    for (const id of ['bad', 'good']) {
      host.store.data.set(id, {
        id,
        version: '1.0.0',
        apiVersion: '1.x',
        state: 'active',
        enabled: true,
        failureCount: 0,
        lastError: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      await host.registry.register(
        makeManifest({ id, backend: { entry: `plugins/${id}/api` }, ui: { entry: `/plugins/${id}/index.js` } }),
      );
    }
    await host.lifecycle.restoreEnabled();
    expect(host.registry.require('good').state).toBe(PluginState.Active);
    expect(host.registry.require('bad').state).toBe(PluginState.Failed);
  });

  it('uninstall keeps data by default and drops it with purge', async () => {
    const host = await setup();
    await host.lifecycle.enable('demo');
    await host.storage.insertOne('demo', 'items', { _id: '1' });
    await host.lifecycle.uninstall('demo');
    expect(host.registry.get('demo')).toBeUndefined();
    expect(host.storage.collections.get('demo_items')).toHaveLength(1);
    await host.registry.register(makeManifest());
    await host.lifecycle.uninstall('demo', { purge: true });
    expect(host.storage.collections.get('demo_items')).toBeUndefined();
  });
});
