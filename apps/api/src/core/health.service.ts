import { PluginState } from '@platform/plugin-sdk';
import type { HealthReport } from '@platform/plugin-sdk';
import type { PluginRegistry } from './registry.js';

/** Only safe fields: no error messages or internals leave the host. */
export class HealthService {
  constructor(private readonly registry: PluginRegistry) {}

  report(): HealthReport {
    const plugins = this.registry.list().map((r) => ({
      id: r.manifest.id,
      state: r.state,
      failureCount: r.failureCount,
      lastErrorAt: r.lastErrorAt,
      reason: r.reason,
    }));
    const degraded = plugins.some((p) => p.state === PluginState.Failed || p.state === PluginState.Incompatible);
    return { status: degraded ? 'degraded' : 'ok', plugins };
  }
}
