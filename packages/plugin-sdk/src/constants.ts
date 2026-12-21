/** Host contract major version. Plugins declare the major they were built for. */
export const PLATFORM_API_VERSION = 1;

/** Inclusive range of plugin apiVersion majors this host supports. */
export const SUPPORTED_API_MAJORS = { min: 1, max: 1 } as const;

export const PluginState = {
  Installed: 'installed',
  Active: 'active',
  Disabled: 'disabled',
  Failed: 'failed',
  Incompatible: 'incompatible',
} as const;
export type PluginState = (typeof PluginState)[keyof typeof PluginState];

export const ErrorCode = {
  ValidationError: 'VALIDATION_ERROR',
  NotFound: 'NOT_FOUND',
  PluginNotFound: 'PLUGIN_NOT_FOUND',
  PluginDisabled: 'PLUGIN_DISABLED',
  PluginIncompatible: 'PLUGIN_INCOMPATIBLE',
  PluginFailed: 'PLUGIN_FAILED',
  Unauthorized: 'UNAUTHORIZED',
  PermissionDenied: 'PERMISSION_DENIED',
  RateLimited: 'RATE_LIMITED',
  InternalError: 'INTERNAL_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const ERROR_HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
  [ErrorCode.ValidationError]: 400,
  [ErrorCode.Unauthorized]: 401,
  [ErrorCode.PermissionDenied]: 403,
  [ErrorCode.NotFound]: 404,
  [ErrorCode.PluginNotFound]: 404,
  [ErrorCode.PluginDisabled]: 409,
  [ErrorCode.PluginIncompatible]: 409,
  [ErrorCode.RateLimited]: 429,
  [ErrorCode.PluginFailed]: 503,
  [ErrorCode.InternalError]: 500,
};

/** Consecutive failures before a plugin moves to `failed`. */
export const CIRCUIT_BREAKER_THRESHOLD = 3;

export const Permission = {
  StorageOwn: 'storage:own',
  HttpRoutes: 'http:routes',
  publish: (event: string): string => `events:publish:${event}`,
  subscribe: (event: string): string => `events:subscribe:${event}`,
} as const;

export const Limits = {
  noteTitleMax: 100,
  noteBodyMax: 2000,
  pageSizeDefault: 10,
  pageSizeMax: 50,
  pageMax: 100_000,
  searchMax: 100,
} as const;

export const EventName = {
  NoteCreated: 'note.created',
  NoteUpdated: 'note.updated',
  NoteDeleted: 'note.deleted',
} as const;
