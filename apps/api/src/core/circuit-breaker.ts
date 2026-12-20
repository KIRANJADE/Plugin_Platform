import { CIRCUIT_BREAKER_THRESHOLD, PluginState } from '@platform/plugin-sdk';
import type { LoggerPort, Clock } from './ports.js';
import type { PluginRegistry } from './registry.js';

/** Counts consecutive plugin failures; opens (state `failed`) at the threshold. */
export class CircuitBreaker {
  constructor(
    private readonly registry: PluginRegistry,
    private readonly logger: LoggerPort,
    private readonly clock: Clock,
    private readonly threshold: number = CIRCUIT_BREAKER_THRESHOLD,
  ) {}

  async recordFailure(pluginId: string, error: unknown): Promise<void> {
    const record = this.registry.get(pluginId);
    if (!record) return;
    const failureCount = record.failureCount + 1;
    const open = failureCount >= this.threshold && record.state === PluginState.Active;
    const message = error instanceof Error ? error.message : 'unknown error';
    this.logger.error('plugin failure', { pluginId, failureCount, circuitOpen: open });
    await this.registry.update(pluginId, {
      failureCount,
      lastError: message.slice(0, 200),
      lastErrorAt: this.clock().toISOString(),
      ...(open ? { state: PluginState.Failed, reason: `circuit open after ${failureCount} consecutive failures` } : {}),
    });
  }

  async recordSuccess(pluginId: string): Promise<void> {
    const record = this.registry.get(pluginId);
    if (!record || record.failureCount === 0) return;
    await this.registry.update(pluginId, { failureCount: 0 });
  }
}
