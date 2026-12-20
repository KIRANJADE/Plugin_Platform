import type { FindOptions, PluginContract, PluginState, SearchOptions } from '@platform/plugin-sdk';

export interface LoggerPort {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

/** What is persisted per plugin (collection `plugins`). */
export interface StoredPluginState {
  id: string;
  version: string;
  apiVersion: string;
  state: PluginState;
  enabled: boolean;
  failureCount: number;
  lastError: string | null;
  updatedAt: string;
}

export interface PluginStatePort {
  find(id: string): Promise<StoredPluginState | null>;
  save(state: StoredPluginState): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Storage with plugin namespacing applied by the caller (host), never by the plugin. */
export interface StoragePort {
  insertOne(namespace: string, collection: string, doc: Record<string, unknown>): Promise<void>;
  find(namespace: string, collection: string, options?: FindOptions): Promise<Record<string, unknown>[]>;
  count(namespace: string, collection: string, options?: { search?: SearchOptions }): Promise<number>;
  findOne(namespace: string, collection: string, id: string): Promise<Record<string, unknown> | null>;
  updateOne(namespace: string, collection: string, id: string, patch: Record<string, unknown>): Promise<boolean>;
  deleteOne(namespace: string, collection: string, id: string): Promise<boolean>;
  dropNamespace(namespace: string): Promise<void>;
}

export interface PluginLoaderPort {
  load(backendEntry: string): Promise<PluginContract>;
}

export type Clock = () => Date;
