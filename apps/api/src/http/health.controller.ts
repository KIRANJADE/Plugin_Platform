import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { HealthReport } from '@platform/plugin-sdk';
import type { HostServices } from '../core/compose.js';
import { HOST } from './tokens.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@Inject(HOST) private readonly host: HostServices) {}

  @Get()
  report(): HealthReport {
    return this.host.health.report();
  }
}
