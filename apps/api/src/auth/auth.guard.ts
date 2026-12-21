import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { Request } from 'express';
import type { AuthRuntime } from './auth.runtime.js';
import { AUTH } from './auth.runtime.js';
import type { PublicUser } from './auth.service.js';
import { IS_PUBLIC } from './public.decorator.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: PublicUser;
  }
}

/** Every route needs a valid access token unless it is marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH) private readonly auth: AuthRuntime,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    const [scheme, token] = header ? header.split(' ') : [];
    if (scheme !== 'Bearer' || !token) throw new PlatformError(ErrorCode.Unauthorized, 'Sign in to continue');
    req.user = await this.auth.service.verifyAccess(token);
    return true;
  }
}
