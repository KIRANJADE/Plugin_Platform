import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { NextFunction, Request, Response } from 'express';

/** Body-parser errors happen before Nest; map them to the public error shape (400 bad JSON, 413 too large). */
export function bodyErrorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status !== 'number' || status < 400 || status >= 500) {
    next(err);
    return;
  }
  const message = status === 413 ? 'Request body too large' : 'Invalid request body';
  const error = new PlatformError(ErrorCode.ValidationError, message);
  res.status(status === 413 ? 413 : 400).json(error.toBody(req.requestId ?? null));
}
