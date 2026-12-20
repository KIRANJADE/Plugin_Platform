import { CircuitBreaker } from './circuit-breaker.js';
import { PluginDispatcher } from './dispatcher.js';
import { EventBus } from './event-bus.js';
import { HealthService } from './health.service.js';
import { PluginLifecycleService } from './lifecycle.service.js';
import { PermissionService } from './permission.service.js';
import { PluginRuntime } from './plugin-runtime.js';
import type { ConfigReader } from './plugin-runtime.js';
import type { Clock, LoggerPort, PluginLoaderPort, PluginStatePort, StoragePort } from './ports.js';
import { PluginRegistry } from './registry.js';

export interface HostDependencies {
  store: PluginStatePort;
  storage: StoragePort;
  loader: PluginLoaderPort;
  logger: LoggerPort;
  clock?: Clock;
  readConfig?: ConfigReader;
  breakerThreshold?: number;
}

export interface HostServices {
  registry: PluginRegistry;
  permissions: PermissionService;
  breaker: CircuitBreaker;
  bus: EventBus;
  runtime: PluginRuntime;
  lifecycle: PluginLifecycleService;
  dispatcher: PluginDispatcher;
  health: HealthService;
  logger: LoggerPort;
}

/** Wires the host core. The only place that knows how the parts fit together. */
export function composeHost(deps: HostDependencies): HostServices {
  const clock = deps.clock ?? ((): Date => new Date());
  const readConfig = deps.readConfig ?? ((): Readonly<Record<string, string>> => ({}));
  const registry = new PluginRegistry(deps.store, clock);
  const permissions = new PermissionService(registry, deps.logger);
  const breaker = new CircuitBreaker(registry, deps.logger, clock, deps.breakerThreshold);
  const bus = new EventBus(permissions, registry, breaker, deps.logger);
  const runtime = new PluginRuntime(deps.loader, deps.storage, bus, permissions, readConfig, deps.logger);
  const lifecycle = new PluginLifecycleService(registry, runtime, deps.storage, deps.logger, clock);
  const dispatcher = new PluginDispatcher(registry, runtime, breaker);
  const health = new HealthService(registry);
  return { registry, permissions, breaker, bus, runtime, lifecycle, dispatcher, health, logger: deps.logger };
}
