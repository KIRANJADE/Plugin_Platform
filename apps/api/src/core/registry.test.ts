import { describe, expect, it } from 'vitest';
import { PluginState } from '@platform/plugin-sdk';
import { codeOf, createHost, makeManifest } from './testing/fakes.js';

describe('PluginRegistry', () => {
  it('registers a valid manifest as installed and persists it', async () => {
    const host = createHost();
    const record = await host.registry.register(makeManifest());
    expect(record.state).toBe(PluginState.Installed);
    expect(host.store.data.get('demo')?.state).toBe('installed');
  });

  it('rejects an invalid manifest without throwing anything but a validation error', async () => {
    const host = createHost();
    expect(await codeOf(host.registry.register({ id: 'Bad Id' }))).toBe('VALIDATION_ERROR');
    expect(host.registry.list()).toHaveLength(0);
  });

  it('rejects a manifest whose published event has no matching permission', async () => {
    const host = createHost();
    const manifest = makeManifest({ publishedEvents: ['note.created'] });
    expect(await codeOf(host.registry.register(manifest))).toBe('VALIDATION_ERROR');
  });

  it('rejects a duplicate id', async () => {
    const host = createHost();
    await host.registry.register(makeManifest());
    expect(await codeOf(host.registry.register(makeManifest()))).toBe('VALIDATION_ERROR');
  });

  it('marks an unsupported apiVersion as incompatible with a reason', async () => {
    const host = createHost();
    const record = await host.registry.register(makeManifest({ apiVersion: '2.x' }));
    expect(record.state).toBe(PluginState.Incompatible);
    expect(record.reason).toContain('2.x');
  });

  it('throws PLUGIN_NOT_FOUND for an unknown id', () => {
    const host = createHost();
    expect(() => host.registry.require('nope')).toThrowError('Plugin not found');
  });

  it('restores the enabled intent from stored state', async () => {
    const host = createHost();
    host.store.data.set('demo', {
      id: 'demo',
      version: '1.0.0',
      apiVersion: '1.x',
      state: 'active',
      enabled: true,
      failureCount: 0,
      lastError: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const record = await host.registry.register(makeManifest());
    expect(record.enabled).toBe(true);
  });
});
