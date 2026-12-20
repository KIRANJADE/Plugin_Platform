import { ErrorCode, PlatformError, PluginState } from '@platform/plugin-sdk';
import type { PluginRequest, PluginResponse } from '@platform/plugin-sdk';
import type { CircuitBreaker } from './circuit-breaker.js';
import type { PluginRuntime } from './plugin-runtime.js';
import type { PluginRegistry } from './registry.js';

/** The single entry for /api/plugins/:id/*: checks existence, state, route, then runs the handler isolated. */
export class PluginDispatcher {
  constructor(
    private readonly registry: PluginRegistry,
    private readonly runtime: PluginRuntime,
    private readonly breaker: CircuitBreaker,
  ) {}

  async dispatch(pluginId: string, method: string, path: string, req: PluginRequest): Promise<PluginResponse> {
    const record = this.registry.require(pluginId);
    this.assertCallable(pluginId, record.state, record.reason);
    const match = this.runtime.matchRoute(pluginId, method, path);
    if (!match) throw new PlatformError(ErrorCode.PluginNotFound, 'Route not found', { pluginId });
    try {
      const response = await match.route.handler({ ...req, params: match.params });
      await this.breaker.recordSuccess(pluginId);
      return response;
    } catch (error) {
      if (error instanceof PlatformError) throw withPlugin(error, pluginId);
      await this.breaker.recordFailure(pluginId, error);
      throw new PlatformError(ErrorCode.InternalError, 'Plugin request failed', { pluginId });
    }
  }

  private assertCallable(pluginId: string, state: PluginState, reason: string | null): void {
    if (state === PluginState.Active) return;
    if (state === PluginState.Failed) {
      throw new PlatformError(ErrorCode.PluginFailed, 'Plugin has failed and is not accepting calls', { pluginId });
    }
    if (state === PluginState.Incompatible) {
      throw new PlatformError(ErrorCode.PluginIncompatible, reason ?? 'Plugin is incompatible', { pluginId });
    }
    throw new PlatformError(ErrorCode.PluginDisabled, 'Plugin is disabled', { pluginId });
  }
}

function withPlugin(error: PlatformError, pluginId: string): PlatformError {
  return error.pluginId ? error : new PlatformError(error.code, error.message, { pluginId, details: error.details });
}
