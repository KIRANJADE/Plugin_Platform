import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from '../auth/auth.controller.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { AUTH } from '../auth/auth.runtime.js';
import type { AuthRuntime } from '../auth/auth.runtime.js';
import type { HostServices } from '../core/compose.js';
import { HealthController } from './health.controller.js';
import { PluginRouterController } from './plugin-router.controller.js';
import { PluginsController } from './plugins.controller.js';
import { HOST } from './tokens.js';

export interface PlatformModuleOptions {
  host: HostServices;
  auth: AuthRuntime;
  rateLimit: { ttlMs: number; limit: number };
}

@Module({})
export class PlatformModule {
  static register(options: PlatformModuleOptions): DynamicModule {
    return {
      module: PlatformModule,
      imports: [ThrottlerModule.forRoot([{ ttl: options.rateLimit.ttlMs, limit: options.rateLimit.limit }])],
      controllers: [AuthController, PluginsController, PluginRouterController, HealthController],
      providers: [
        { provide: HOST, useValue: options.host },
        { provide: AUTH, useValue: options.auth },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    };
  }
}
