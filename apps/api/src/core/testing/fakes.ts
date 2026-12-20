import { PlatformError } from '@platform/plugin-sdk';
import type { PluginContract, PluginManifest } from '@platform/plugin-sdk';
import { composeHost } from '../compose.js';
import type { HostServices } from '../compose.js';
import type { FindOptions, SearchOptions } from '@platform/plugin-sdk';
import type { LoggerPort, PluginLoaderPort, PluginStatePort, StoragePort, StoredPluginState } from '../ports.js';

export class InMemoryStatePort implements PluginStatePort {
  readonly data = new Map<string, StoredPluginState>();
  async find(id: string): Promise<StoredPluginState | null> {
    return this.data.get(id) ?? null;
  }
  async save(state: StoredPluginState): Promise<void> {
    this.data.set(state.id, state);
  }
  async remove(id: string): Promise<void> {
    this.data.delete(id);
  }
}

export class InMemoryStoragePort implements StoragePort {
  readonly collections = new Map<string, Record<string, unknown>[]>();
  async insertOne(namespace: string, collection: string, doc: Record<string, unknown>): Promise<void> {
    const key = `${namespace}_${collection}`;
    this.collections.set(key, [...(this.collections.get(key) ?? []), doc]);
  }
  private matching(namespace: string, collection: string, search?: SearchOptions): Record<string, unknown>[] {
    const docs = [...(this.collections.get(`${namespace}_${collection}`) ?? [])];
    if (!search || search.text === '') return docs;
    const needle = search.text.toLowerCase();
    return docs.filter((doc) =>
      search.fields.some((field) => {
        const value = field
          .split('.')
          .reduce<unknown>((acc, key) => (acc as Record<string, unknown> | undefined)?.[key], doc);
        return typeof value === 'string' && value.toLowerCase().includes(needle);
      }),
    );
  }
  async find(namespace: string, collection: string, options: FindOptions = {}): Promise<Record<string, unknown>[]> {
    const docs = this.matching(namespace, collection, options.search);
    const sorts = Object.entries(options.sort ?? {});
    docs.sort((a, b) => {
      for (const [field, dir] of sorts) {
        const x = String(a[field]);
        const y = String(b[field]);
        if (x !== y) return x < y ? -dir : dir;
      }
      return 0;
    });
    const start = options.skip ?? 0;
    return docs.slice(start, options.limit ? start + options.limit : undefined);
  }
  async count(namespace: string, collection: string, options: { search?: SearchOptions } = {}): Promise<number> {
    return this.matching(namespace, collection, options.search).length;
  }
  async findOne(namespace: string, collection: string, id: string): Promise<Record<string, unknown> | null> {
    return (this.collections.get(`${namespace}_${collection}`) ?? []).find((d) => d['_id'] === id) ?? null;
  }
  async updateOne(namespace: string, collection: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
    const key = `${namespace}_${collection}`;
    const docs = this.collections.get(key) ?? [];
    if (!docs.some((d) => d['_id'] === id)) return false;
    this.collections.set(
      key,
      docs.map((d) => (d['_id'] === id ? { ...d, ...patch } : d)),
    );
    return true;
  }
  async deleteOne(namespace: string, collection: string, id: string): Promise<boolean> {
    const key = `${namespace}_${collection}`;
    const docs = this.collections.get(key) ?? [];
    if (!docs.some((d) => d['_id'] === id)) return false;
    this.collections.set(
      key,
      docs.filter((d) => d['_id'] !== id),
    );
    return true;
  }
  async dropNamespace(namespace: string): Promise<void> {
    for (const key of [...this.collections.keys()]) if (key.startsWith(`${namespace}_`)) this.collections.delete(key);
  }
}

export class CollectingLogger implements LoggerPort {
  readonly lines: { level: string; message: string; fields: Record<string, unknown> | undefined }[] = [];
  info(message: string, fields?: Record<string, unknown>): void {
    this.lines.push({ level: 'info', message, fields });
  }
  warn(message: string, fields?: Record<string, unknown>): void {
    this.lines.push({ level: 'warn', message, fields });
  }
  error(message: string, fields?: Record<string, unknown>): void {
    this.lines.push({ level: 'error', message, fields });
  }
}

export class FakeLoader implements PluginLoaderPort {
  readonly plugins = new Map<string, PluginContract>();
  async load(entry: string): Promise<PluginContract> {
    const plugin = this.plugins.get(entry);
    if (!plugin) throw new Error(`no plugin for ${entry}`);
    return plugin;
  }
}

export function makeManifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
  return {
    id: 'demo',
    name: 'Demo',
    version: '1.0.0',
    apiVersion: '1.x',
    ui: { entry: '/plugins/demo/index.js' },
    backend: { entry: 'plugins/demo/api' },
    permissions: ['storage:own', 'http:routes'],
    publishedEvents: [],
    subscribedEvents: [],
    ...overrides,
  };
}

export interface Host extends HostServices {
  store: InMemoryStatePort;
  storage: InMemoryStoragePort;
  logger: CollectingLogger;
  loader: FakeLoader;
}

export function createHost(threshold = 3): Host {
  const store = new InMemoryStatePort();
  const storage = new InMemoryStoragePort();
  const logger = new CollectingLogger();
  const loader = new FakeLoader();
  const clock = (): Date => new Date('2026-01-01T00:00:00.000Z');
  const services = composeHost({ store, storage, loader, logger, clock, breakerThreshold: threshold });
  return { ...services, store, storage, logger, loader };
}

export async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'NO_ERROR';
  } catch (error) {
    return error instanceof PlatformError ? error.code : `UNEXPECTED:${String(error)}`;
  }
}
