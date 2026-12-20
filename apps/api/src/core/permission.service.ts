import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { LoggerPort } from './ports.js';

export interface PermissionSource {
  permissionsOf(pluginId: string): readonly string[] | null;
}

/** Default deny: a permission must be listed in the validated manifest. */
export class PermissionService {
  constructor(
    private readonly source: PermissionSource,
    private readonly logger: LoggerPort,
  ) {}

  has(pluginId: string, permission: string): boolean {
    return this.source.permissionsOf(pluginId)?.includes(permission) ?? false;
  }

  assert(pluginId: string, permission: string): void {
    if (this.has(pluginId, permission)) return;
    this.logger.warn('permission denied', { pluginId, permission });
    throw new PlatformError(ErrorCode.PermissionDenied, `Missing permission: ${permission}`, { pluginId });
  }
}
