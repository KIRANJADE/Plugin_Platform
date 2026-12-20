import { describe, expect, it, vi } from 'vitest';
import type { PluginContract } from '@platform/plugin-sdk';
import { PluginState } from '@platform/plugin-sdk';
import { codeOf, createHost, makeManifest } from './testing/fakes.js';
import type { Host } from './testing/fakes.js';

const NOTE = { noteId: 'n1', title: 'Hi', at: '2026-01-01T00:00:00.000Z' };

async function withPlugins(publisher: PluginContract, subscriber: PluginContract, threshold = 3): Promise<Host> {
  const host = createHost(threshold);
  host.loader.plugins.set('plugins/pub/api', publisher);
  host.loader.plugins.set('plugins/sub/api', subscriber);
  await host.registry.register(
    makeManifest({
      id: 'pub',
      backend: { entry: 'plugins/pub/api' },
      ui: { entry: '/plugins/pub/index.js' },
      permissions: ['events:publish:note.created'],
      publishedEvents: ['note.created'],
    }),
  );
  await host.registry.register(
    makeManifest({
      id: 'sub',
      backend: { entry: 'plugins/sub/api' },
      ui: { entry: '/plugins/sub/index.js' },
      permissions: ['events:subscribe:note.created'],
      subscribedEvents: ['note.created'],
    }),
  );
  return host;
}

function publisher(): { contract: PluginContract; publish: (e: string, p: unknown) => Promise<void> } {
  let publish: (e: string, p: unknown) => Promise<void> = async () => undefined;
  return {
    contract: {
      onActivate: async (ctx) => {
        publish = ctx.events.publish;
      },
      onDeactivate: async () => undefined,
    },
    publish: (e, p) => publish(e, p),
  };
}

function subscriber(handler: (p: unknown) => Promise<void>): PluginContract {
  return {
    onActivate: async (ctx) => ctx.events.subscribe('note.created', handler),
    onDeactivate: async () => undefined,
  };
}

describe('EventBus', () => {
  it('delivers a published event to an active subscriber', async () => {
    const handler = vi.fn(async () => undefined);
    const pub = publisher();
    const host = await withPlugins(pub.contract, subscriber(handler));
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    await pub.publish('note.created', NOTE);
    expect(handler).toHaveBeenCalledWith(NOTE);
  });

  it('skips a disabled subscriber without error', async () => {
    const handler = vi.fn(async () => undefined);
    const pub = publisher();
    const host = await withPlugins(pub.contract, subscriber(handler));
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    await host.lifecycle.disable('sub');
    await expect(pub.publish('note.created', NOTE)).resolves.toBeUndefined();
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not fail the publisher when a subscriber throws, and counts the failure', async () => {
    const pub = publisher();
    const host = await withPlugins(
      pub.contract,
      subscriber(async () => {
        throw new Error('audit down');
      }),
    );
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    await expect(pub.publish('note.created', NOTE)).resolves.toBeUndefined();
    expect(host.registry.require('sub').failureCount).toBe(1);
    expect(host.logger.lines.some((l) => l.message === 'event delivery failed')).toBe(true);
  });

  it('denies publishing without the events:publish permission', async () => {
    const pub = publisher();
    const host = await withPlugins(
      pub.contract,
      subscriber(async () => undefined),
    );
    await host.lifecycle.enable('pub');
    host.registry.require('pub').manifest.permissions.length = 0; // simulate a manifest without the permission
    expect(await codeOf(pub.publish('note.created', NOTE))).toBe('PERMISSION_DENIED');
  });

  it('denies subscribing without the events:subscribe permission', async () => {
    const pub = publisher();
    const host = await withPlugins(
      pub.contract,
      subscriber(async () => undefined),
    );
    host.registry.require('sub').manifest.permissions.length = 0;
    expect(await codeOf(host.lifecycle.enable('sub'))).toBe('PLUGIN_FAILED');
    expect(host.registry.require('sub').state).toBe(PluginState.Failed);
  });

  it('rejects an invalid payload for a known event', async () => {
    const handler = vi.fn(async () => undefined);
    const pub = publisher();
    const host = await withPlugins(pub.contract, subscriber(handler));
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    expect(await codeOf(pub.publish('note.created', { title: '' }))).toBe('VALIDATION_ERROR');
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('CircuitBreaker', () => {
  it('opens after N consecutive failures and stops delivering', async () => {
    const handler = vi.fn(async () => {
      throw new Error('x');
    });
    const pub = publisher();
    const host = await withPlugins(pub.contract, subscriber(handler), 3);
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    for (let i = 0; i < 5; i += 1) await pub.publish('note.created', NOTE);
    expect(host.registry.require('sub').state).toBe(PluginState.Failed);
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it('resets the failure count after a success', async () => {
    let fail = true;
    const handler = vi.fn(async () => {
      if (fail) throw new Error('x');
    });
    const pub = publisher();
    const host = await withPlugins(pub.contract, subscriber(handler), 3);
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    await pub.publish('note.created', NOTE);
    await pub.publish('note.created', NOTE);
    fail = false;
    await pub.publish('note.created', NOTE);
    expect(host.registry.require('sub').failureCount).toBe(0);
    expect(host.registry.require('sub').state).toBe(PluginState.Active);
  });

  it('resets on re-enable after the circuit opened', async () => {
    const pub = publisher();
    const host = await withPlugins(
      pub.contract,
      subscriber(async () => {
        throw new Error('x');
      }),
      2,
    );
    await host.lifecycle.enable('pub');
    await host.lifecycle.enable('sub');
    await pub.publish('note.created', NOTE);
    await pub.publish('note.created', NOTE);
    expect(host.registry.require('sub').state).toBe(PluginState.Failed);
    const record = await host.lifecycle.enable('sub');
    expect(record.state).toBe(PluginState.Active);
    expect(record.failureCount).toBe(0);
  });
});
