import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import type { ExceptionFilter } from '@nestjs/common';
import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { Response, Request } from 'express';
import type { LoggerPort } from '../core/ports.js';

function fromHttpException(error: HttpException): PlatformError {
  const status = error.getStatus();
  if (status === 404) return new PlatformError(ErrorCode.PluginNotFound, 'Not found');
  if (status === 429) return new PlatformError(ErrorCode.RateLimited, 'Too many requests');
  if (status === 400 || status === 413) return new PlatformError(ErrorCode.ValidationError, 'Invalid request');
  return new PlatformError(ErrorCode.InternalError, 'Internal error');
}

/** Maps every error to the one public error shape. Never returns stack traces or internal messages. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: LoggerPort) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? null;

    let error: PlatformError;
    if (exception instanceof PlatformError) {
      error = exception;
    } else if (exception instanceof HttpException) {
      error = fromHttpException(exception);
    } else {
      error = new PlatformError(ErrorCode.InternalError, 'Internal error');
      this.logger.error('unhandled error', {
        requestId,
        errorName: exception instanceof Error ? exception.name : 'unknown',
      });
    }
    if (error.httpStatus >= 500 && exception instanceof PlatformError) {
      this.logger.warn('request failed', { requestId, pluginId: error.pluginId, code: error.code });
    }
    res.status(error.httpStatus).json(error.toBody(requestId));
  }
}
