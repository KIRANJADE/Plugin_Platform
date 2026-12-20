import { ErrorCode, Limits, PlatformError, Permission } from '@platform/plugin-sdk';
import type {
  PluginContext,
  PluginContract,
  PluginLogger,
  PluginManifest,
  RouteDefinition,
  SearchOptions,
  StorageHandle,
} from '@platform/plugin-sdk';
import type { EventBus } from './event-bus.js';
import type { PermissionService } from './permission.service.js';
import type { LoggerPort, PluginLoaderPort, StoragePort } from './ports.js';

const COLLECTION = /^[a-z][a-z0-9_]{0,31}$/;

export type ConfigReader = (pluginId: string) => Readonly<Record<string, string>>;

/** Loads plugin code, builds its facade `ctx`, and tracks routes per plugin. */
export class PluginRuntime {
  private readonly routes = new Map<string, RouteDefinition[]>();
  private readonly instances = new Map<string, PluginContract>();

  constructor(
    private readonly loader: PluginLoaderPort,
    private readonly storage: StoragePort,
    private readonly bus: EventBus,
    private readonly permissions: PermissionService,
    private readonly readConfig: ConfigReader,
    private readonly logger: LoggerPort,
  ) {}

  async activate(manifest: PluginManifest): Promise<void> {
    const id = manifest.id;
    const plugin = await this.loader.load(manifest.backend.entry);
    this.routes.set(id, []);
    try {
      await plugin.onActivate(this.createContext(id));
      this.instances.set(id, plugin);
    } catch (error) {
      this.cleanup(id);
      throw error;
    }
  }

  async deactivate(id: string): Promise<void> {
    const plugin = this.instances.get(id);
    try {
      await plugin?.onDeactivate();
    } catch {
      this.logger.error('onDeactivate failed', { pluginId: id });
    } finally {
      this.cleanup(id);
    }
  }

  findRoute(id: string, method: string, path: string): RouteDefinition | undefined {
    return this.routes.get(id)?.find((r) => r.method === method && r.path === path);
  }

  private cleanup(id: string): void {
    this.routes.delete(id);
    this.instances.delete(id);
    this.bus.unsubscribeAll(id);
  }

  private createContext(id: string): PluginContext {
    return {
      pluginId: id,
      logger: this.createLogger(id),
      storage: this.createStorage(id),
      events: {
        publish: (name, payload) => this.bus.publish(id, name, payload),
        subscribe: (name, handler) => this.bus.subscribe(id, name, handler),
      },
      registerRoute: (route) => this.registerRoute(id, route),
      config: this.readConfig(id),
    };
  }

  private createLogger(id: string): PluginLogger {
    return {
      info: (message, fields) => this.logger.info(message, { ...fields, pluginId: id }),
      warn: (message, fields) => this.logger.warn(message, { ...fields, pluginId: id }),
      error: (message, fields) => this.logger.error(message, { ...fields, pluginId: id }),
    };
  }

  private createStorage(id: string): StorageHandle {
    const guard = (collection: string): void => {
      this.permissions.assert(id, Permission.StorageOwn);
      if (!COLLECTION.test(collection)) {
        throw new PlatformError(ErrorCode.ValidationError, 'Invalid collection name', { pluginId: id });
      }
    };
    return {
      insertOne: async (collection, doc) => {
        guard(collection);
        await this.storage.insertOne(id, collection, doc);
      },
      find: async (collection, options) => {
        guard(collection);
        checkOptions(id, options);
        return this.storage.find(id, collection, options);
      },
      count: async (collection, options) => {
        guard(collection);
        checkOptions(id, options);
        return this.storage.count(id, collection, options);
      },
    };
  }

  private registerRoute(id: string, route: RouteDefinition): void {
    this.permissions.assert(id, Permission.HttpRoutes);
    const list = this.routes.get(id) ?? [];
    if (list.some((r) => r.method === route.method && r.path === route.path)) {
      throw new PlatformError(ErrorCode.ValidationError, 'Duplicate route', { pluginId: id });
    }
    this.routes.set(id, [...list, route]);
  }
}

const FIELD = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*$/;
const MAX_SEARCH_FIELDS = 5;

/** Keeps queries bounded and keeps operators ($...) out of field names. */
function checkOptions(pluginId: string, options: { skip?: number; limit?: number; search?: SearchOptions } = {}): void {
  const bad = (message: string): never => {
    throw new PlatformError(ErrorCode.ValidationError, message, { pluginId });
  };
  if (options.skip !== undefined && (!Number.isInteger(options.skip) || options.skip < 0)) bad('Invalid skip');
  if (options.limit !== undefined && (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100)) {
    bad('Invalid limit');
  }
  const search = options.search;
  if (search) {
    if (search.text.length > Limits.searchMax) bad('Search text is too long');
    if (search.fields.length > MAX_SEARCH_FIELDS || !search.fields.every((f) => FIELD.test(f))) {
      bad('Invalid search fields');
    }
  }
}
