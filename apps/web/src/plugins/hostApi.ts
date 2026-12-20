import type { HostApi, ScopedHttp } from '@platform/plugin-sdk';
import type { HttpClient } from '../shared/api/http';

const SAFE_PATH = /^\/[A-Za-z0-9/_\-.?=&%]*$/;

/** A plugin may only reach /plugins/<its own id>/...  Anything else is rejected before a request is made. */
export function createScopedHttp(client: HttpClient, pluginId: string): ScopedHttp {
  const scope = (path: string): string => {
    if (!SAFE_PATH.test(path) || path.includes('..') || path.includes('//')) {
      throw new Error('Plugin request path is not allowed');
    }
    return `/plugins/${pluginId}${path}`;
  };
  return {
    get: (path) => client.get(scope(path)),
    post: (path, body) => client.post(scope(path), body),
    put: (path, body) => client.put(scope(path), body),
    delete: (path) => client.delete(scope(path)),
  };
}

export interface HostApiDeps {
  pluginId: string;
  client: HttpClient;
  notify: (message: string, level: 'info' | 'error') => void;
  reportError: (error: unknown) => void;
  openPlugin: () => void;
}

export function createHostApi({ pluginId, client, notify, reportError, openPlugin }: HostApiDeps): HostApi {
  return { pluginId, http: createScopedHttp(client, pluginId), notify, reportError, openPlugin };
}
