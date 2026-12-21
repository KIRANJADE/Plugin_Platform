import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthRuntime } from './auth.runtime.js';
import { AUTH } from './auth.runtime.js';
import type { PublicUser, Session } from './auth.service.js';
import { Public } from './public.decorator.js';

const loginSchema = z.strictObject({
  username: z.string().trim().min(1).max(50),
  password: z.string().min(1).max(128),
});

const tokenSchema = z.strictObject({ refreshToken: z.string().min(1).max(4096) });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AUTH) private readonly auth: AuthRuntime) {}

  /** At most 10 tries a minute per client, on top of the global limit. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown): Promise<Session> {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) throw new PlatformError(ErrorCode.ValidationError, 'Enter a username and a password');
    return this.auth.service.login(parsed.data.username, parsed.data.password);
  }

  /** The web app calls this only after a request got a 401. A refresh token works once. */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown): Promise<Session> {
    const parsed = tokenSchema.safeParse(body);
    return this.auth.service.refresh(parsed.success ? parsed.data.refreshToken : undefined);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Body() body: unknown): Promise<{ signedOut: true }> {
    const parsed = tokenSchema.safeParse(body);
    await this.auth.service.logout(parsed.success ? parsed.data.refreshToken : undefined);
    return { signedOut: true };
  }

  @ApiBearerAuth()
  @Get('me')
  me(@Req() req: Request): { user: PublicUser } {
    if (!req.user) throw new PlatformError(ErrorCode.Unauthorized, 'Sign in to continue');
    return { user: req.user };
  }
}
