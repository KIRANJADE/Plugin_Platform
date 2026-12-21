import { Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { HostServices } from '../core/compose.js';
import { HOST } from './tokens.js';
import { toPluginView } from './views.js';
import type { PluginView } from '@platform/plugin-sdk';

@ApiBearerAuth()
@ApiTags('plugins')
@Controller('plugins')
export class PluginsController {
  constructor(@Inject(HOST) private readonly host: HostServices) {}

  @Get()
  list(): PluginView[] {
    return this.host.registry.list().map(toPluginView);
  }

  @Get(':id')
  detail(@Param('id') id: string): PluginView {
    return toPluginView(this.host.registry.require(id));
  }

  @Post(':id/enable')
  @HttpCode(200)
  async enable(@Param('id') id: string): Promise<PluginView> {
    return toPluginView(await this.host.lifecycle.enable(id));
  }

  @Post(':id/disable')
  @HttpCode(200)
  async disable(@Param('id') id: string): Promise<PluginView> {
    return toPluginView(await this.host.lifecycle.disable(id));
  }
}
