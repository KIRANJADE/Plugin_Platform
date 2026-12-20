import { ErrorCode, PlatformError, Permission, eventSchemas } from '@platform/plugin-sdk';
import type { EventHandler } from '@platform/plugin-sdk';
import type { CircuitBreaker } from './circuit-breaker.js';
import type { PermissionService } from './permission.service.js';
import type { LoggerPort } from './ports.js';

interface Subscription {
  pluginId: string;
  handler: EventHandler;
}

export interface ActivityGate {
  isActive(pluginId: string): boolean;
}

/** Observer. Delivery to each subscriber is isolated: a throw never reaches the publisher. */
export class EventBus {
  private subscriptions = new Map<string, Subscription[]>();

  constructor(
    private readonly permissions: PermissionService,
    private readonly gate: ActivityGate,
    private readonly breaker: CircuitBreaker,
    private readonly logger: LoggerPort,
  ) {}

  subscribe(pluginId: string, event: string, handler: EventHandler): void {
    this.permissions.assert(pluginId, Permission.subscribe(event));
    const current = this.subscriptions.get(event) ?? [];
    this.subscriptions.set(event, [...current, { pluginId, handler }]);
  }

  unsubscribeAll(pluginId: string): void {
    for (const [event, subs] of this.subscriptions) {
      this.subscriptions.set(
        event,
        subs.filter((s) => s.pluginId !== pluginId),
      );
    }
  }

  async publish(publisherId: string, event: string, payload: unknown): Promise<void> {
    this.permissions.assert(publisherId, Permission.publish(event));
    const schema = eventSchemas[event];
    if (schema) {
      const result = schema.safeParse(payload);
      if (!result.success) {
        throw new PlatformError(ErrorCode.ValidationError, `Invalid payload for event ${event}`, {
          pluginId: publisherId,
        });
      }
    }
    for (const sub of this.subscriptions.get(event) ?? []) {
      await this.deliver(sub, event, payload);
    }
  }

  private async deliver(sub: Subscription, event: string, payload: unknown): Promise<void> {
    if (!this.gate.isActive(sub.pluginId)) return;
    try {
      await sub.handler(payload);
      await this.breaker.recordSuccess(sub.pluginId);
    } catch (error) {
      this.logger.error('event delivery failed', { pluginId: sub.pluginId, event });
      await this.breaker.recordFailure(sub.pluginId, error);
    }
  }
}
