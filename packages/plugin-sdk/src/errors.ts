import { ErrorCode, ERROR_HTTP_STATUS } from './constants.js';

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    pluginId: string | null;
    details: unknown;
    requestId: string | null;
  };
}

/** Error with a stable code. Safe to show to clients: never put internals in the message. */
export class PlatformError extends Error {
  readonly code: ErrorCode;
  readonly pluginId: string | null;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, options: { pluginId?: string; details?: unknown } = {}) {
    super(message);
    this.name = 'PlatformError';
    this.code = code;
    this.pluginId = options.pluginId ?? null;
    this.details = options.details ?? null;
  }

  get httpStatus(): number {
    return ERROR_HTTP_STATUS[this.code];
  }

  toBody(requestId: string | null): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        pluginId: this.pluginId,
        details: this.details,
        requestId,
      },
    };
  }
}
