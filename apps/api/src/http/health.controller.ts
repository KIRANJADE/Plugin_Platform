import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import type { HealthReport } from '@platform/plugin-sdk';
import type { HostServices } from '../core/compose.js';
import { HOST } from './tokens.js';

/** Public on purpose: the host platform polls it without a token. It lists plugin names and states only. */
@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@Inject(HOST) private readonly host: HostServices) {}

  @Get()
  report(): HealthReport {
    return this.host.health.report();
  }
}
