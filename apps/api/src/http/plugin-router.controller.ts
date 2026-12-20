import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { PluginRequest } from '@platform/plugin-sdk';
import type { Request, Response } from 'express';
import type { HostServices } from '../core/compose.js';
import { HOST } from './tokens.js';

const METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE']);

function onlyStrings(input: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof input !== 'object' || input === null) return out;
  for (const [key, value] of Object.entries(input)) if (typeof value === 'string') out[key] = value;
  return out;
}

function toPath(raw: unknown): string {
  const parts = Array.isArray(raw) ? raw : [raw];
  return `/${parts.filter((p): p is string => typeof p === 'string').join('/')}`;
}

/** The single dispatcher for /api/plugins/:id/*. All checks live in PluginDispatcher. */
@ApiExcludeController()
@Controller('plugins')
export class PluginRouterController {
  constructor(@Inject(HOST) private readonly host: HostServices) {}

  @All(':id/*path')
  async forward(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!METHODS.has(req.method)) {
      throw new PlatformError(ErrorCode.PluginNotFound, 'Route not found');
    }
    const params = req.params as Record<string, unknown>;
    const pluginId = String(params['id'] ?? '');
    const pluginReq: PluginRequest = {
      params: {},
      query: onlyStrings(req.query),
      body: req.body as unknown,
      requestId: req.requestId ?? '',
    };
    const result = await this.host.dispatcher.dispatch(pluginId, req.method, toPath(params['path']), pluginReq);
    res.status(result.status ?? 200).json(result.body);
  }
}
