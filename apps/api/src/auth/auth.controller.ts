import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthRuntime } from './auth.runtime.js';
import { AUTH } from './auth.runtime.js';
import type { PublicUser, Session } from './auth.service.js';
import { clearRefreshCookie, readCookie, REFRESH_COOKIE, setRefreshCookie } from './cookie.js';
import { Public } from './public.decorator.js';

const loginSchema = z.strictObject({
  username: z.string().trim().min(1).max(50),
  password: z.string().min(1).max(128),
  remember: z.boolean().optional(),
});

interface SessionView {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
}

const view = (session: Session): SessionView => ({
  accessToken: session.accessToken,
  expiresIn: session.expiresIn,
  user: session.user,
});

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AUTH) private readonly auth: AuthRuntime) {}

  /** At most 10 tries a minute per client, on top of the global limit. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response): Promise<SessionView> {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) throw new PlatformError(ErrorCode.ValidationError, 'Enter a username and a password');
    const { username, password, remember } = parsed.data;
    const session = await this.auth.service.login(username, password, remember ?? false);
    setRefreshCookie(res, session.refreshToken, session.refreshCookieMaxAge, this.auth.cookie);
    return view(session);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<SessionView> {
    try {
      const session = await this.auth.service.refresh(readCookie(req, REFRESH_COOKIE));
      setRefreshCookie(res, session.refreshToken, session.refreshCookieMaxAge, this.auth.cookie);
      return view(session);
    } catch (error) {
      clearRefreshCookie(res, this.auth.cookie);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<{ signedOut: true }> {
    await this.auth.service.logout(readCookie(req, REFRESH_COOKIE));
    clearRefreshCookie(res, this.auth.cookie);
    return { signedOut: true };
  }

  @ApiBearerAuth()
  @Get('me')
  me(@Req() req: Request): { user: PublicUser } {
    if (!req.user) throw new PlatformError(ErrorCode.Unauthorized, 'Sign in to continue');
    return { user: req.user };
  }
}
