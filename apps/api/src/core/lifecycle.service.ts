import { ErrorCode, PlatformError, PluginState } from '@platform/plugin-sdk';
import type { PluginRuntime } from './plugin-runtime.js';
import type { LoggerPort, Clock, StoragePort } from './ports.js';
import type { PluginRecord, PluginRegistry } from './registry.js';

/** install / activate / deactivate / uninstall. Transitions are idempotent and serialized per plugin. */
export class PluginLifecycleService {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly registry: PluginRegistry,
    private readonly runtime: PluginRuntime,
    private readonly storage: StoragePort,
    private readonly logger: LoggerPort,
    private readonly clock: Clock,
  ) {}

  enable(id: string): Promise<PluginRecord> {
    return this.serialize(id, () => this.doEnable(id));
  }

  disable(id: string): Promise<PluginRecord> {
    return this.serialize(id, () => this.doDisable(id));
  }

  async uninstall(id: string, options: { purge?: boolean } = {}): Promise<void> {
    await this.serialize(id, async () => {
      this.registry.require(id);
      await this.runtime.deactivate(id);
      await this.registry.remove(id);
      if (options.purge) await this.storage.dropNamespace(id);
    });
  }

  /** On boot: activate every compatible plugin the admin left enabled. One failure never blocks the rest. */
  async restoreEnabled(): Promise<void> {
    for (const record of this.registry.list()) {
      if (!record.enabled || record.state === PluginState.Incompatible) continue;
      try {
        await this.enable(record.manifest.id);
      } catch {
        this.logger.error('restore failed', { pluginId: record.manifest.id });
      }
    }
  }

  private async doEnable(id: string): Promise<PluginRecord> {
    const record = this.registry.require(id);
    if (record.state === PluginState.Incompatible) {
      throw new PlatformError(ErrorCode.PluginIncompatible, record.reason ?? 'Plugin is incompatible', {
        pluginId: id,
      });
    }
    if (record.state === PluginState.Active) return record;
    if (record.state === PluginState.Failed) await this.runtime.deactivate(id);
    try {
      await this.runtime.activate(record.manifest);
    } catch (error) {
      this.logger.error('activation failed', { pluginId: id });
      await this.registry.update(id, {
        state: PluginState.Failed,
        enabled: true,
        failureCount: record.failureCount + 1,
        lastError: (error instanceof Error ? error.message : 'activation failed').slice(0, 200),
        lastErrorAt: this.clock().toISOString(),
        reason: 'activation failed',
      });
      throw new PlatformError(ErrorCode.PluginFailed, 'Plugin failed to activate', { pluginId: id });
    }
    return this.registry.update(id, {
      state: PluginState.Active,
      enabled: true,
      failureCount: 0,
      lastError: null,
      lastErrorAt: null,
      reason: null,
    });
  }

  private async doDisable(id: string): Promise<PluginRecord> {
    const record = this.registry.require(id);
    if (record.state === PluginState.Disabled) return record;
    if (record.state === PluginState.Incompatible) return record;
    await this.runtime.deactivate(id);
    return this.registry.update(id, { state: PluginState.Disabled, enabled: false, reason: null });
  }

  private serialize<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.locks.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  }
}
