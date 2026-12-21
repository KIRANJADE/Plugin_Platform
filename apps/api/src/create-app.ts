import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express from 'express';
import helmet from 'helmet';
import type { AuthRuntime } from './auth/auth.runtime.js';
import type { HostServices } from './core/compose.js';
import { bodyErrorHandler } from './http/body-error.middleware.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { addPluginPaths } from './http/plugin-docs.js';
import { PlatformModule } from './http/platform.module.js';
import { requestId } from './http/request-id.middleware.js';

export interface AppOptions {
  host: HostServices;
  auth: AuthRuntime;
  corsOrigins: string[];
  bodyLimit?: string;
  rateLimit?: { ttlMs: number; limit: number };
  swagger?: boolean;
  /** Number of proxies in front of the API (0 or undefined: none), so the real client IP is used for rate limits. */
  trustProxy?: number;
}

/** Builds the HTTP app. Shared by main.ts and the HTTP tests. */
export async function createApp(options: AppOptions): Promise<INestApplication> {
  const app = await NestFactory.create(
    PlatformModule.register({
      host: options.host,
      auth: options.auth,
      rateLimit: options.rateLimit ?? { ttlMs: 60_000, limit: 120 },
    }),
    { logger: false, bodyParser: false },
  );
  if (options.trustProxy)
    (app.getHttpAdapter().getInstance() as express.Express).set('trust proxy', options.trustProxy);
  app.use(requestId);
  app.use(helmet());
  app.use(express.json({ limit: options.bodyLimit ?? '16kb' }));
  app.use(bodyErrorHandler);
  app.enableCors({ origin: options.corsOrigins, methods: ['GET', 'POST', 'PUT', 'DELETE'], credentials: true });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AllExceptionsFilter(options.host.logger));
  if (options.swagger) {
    const config = new DocumentBuilder().setTitle('Plugin Platform API').setVersion('1').addBearerAuth().build();
    const document = addPluginPaths(SwaggerModule.createDocument(app, config), options.host);
    SwaggerModule.setup('api/docs', app, document);
  }
  await app.init();
  return app;
}
