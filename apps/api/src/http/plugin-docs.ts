import type { OpenAPIObject } from '@nestjs/swagger';
import type { HostServices } from '../core/compose.js';

type PathItem = NonNullable<OpenAPIObject['paths']>[string];

const toOpenApiPath = (pluginId: string, path: string): string =>
  `/api/plugins/${pluginId}${path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')}`;

/**
 * Plugin routes are registered at runtime, so Nest cannot see them. This adds the routes of the
 * plugins that are active now. Routes added or removed later show up after the next API restart.
 */
export function addPluginPaths(document: OpenAPIObject, host: HostServices): OpenAPIObject {
  const paths: OpenAPIObject['paths'] = { ...document.paths };
  for (const { pluginId, route } of host.runtime.listRoutes()) {
    const key = toOpenApiPath(pluginId, route.path);
    const pathParams = [...route.path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1] ?? '');
    const operation = {
      tags: [host.registry.require(pluginId).manifest.name],
      security: [{ bearer: [] }],
      summary: route.docs?.summary ?? `${route.method} ${route.path}`,
      parameters: [
        ...pathParams.map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
        ...(route.docs?.query ?? []).map((name) => ({
          name,
          in: 'query',
          required: false,
          schema: { type: 'string' },
        })),
      ],
      ...(route.docs?.body
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: { type: 'object' }, example: route.docs.body } },
            },
          }
        : {}),
      responses: {
        '200': { description: 'OK' },
        '201': { description: 'Created' },
        '400': { description: 'VALIDATION_ERROR' },
        '401': { description: 'UNAUTHORIZED' },
        '404': { description: 'NOT_FOUND or PLUGIN_NOT_FOUND' },
        '409': { description: 'PLUGIN_DISABLED' },
      },
    };
    paths[key] = { ...paths[key], [route.method.toLowerCase()]: operation } as PathItem;
  }
  return { ...document, paths };
}
