import type { ErrorBody } from '@platform/plugin-sdk';

const TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Lets the client sign requests and recover once from an expired access token. */
export interface AuthHooks {
  getToken: () => string | null;
  /** Gets a new access token (using the refresh cookie). Returns null when the user is signed out. */
  refresh: () => Promise<string | null>;
}

export interface HttpClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}

function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const error = (value as { error?: unknown }).error;
  return typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string';
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Thin typed wrapper over fetch. Throws ApiError with a readable message; never leaks raw responses.
 * With `auth` hooks it sends the access token and, on a 401, refreshes it once and repeats the call.
 * Calls to /auth/* are never repeated, so a wrong password is just a wrong password.
 */
export function createHttpClient(
  baseUrl: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  auth?: AuthHooks,
): HttpClient {
  const root = baseUrl.replace(/\/+$/, '');

  async function send(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body: unknown,
    token: string | null,
  ): Promise<{ res: Response; data: unknown }> {
    let res: Response;
    try {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const init: RequestInit = {
        method,
        headers,
        // Needed so the browser sends and stores the refresh cookie.
        credentials: 'include',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      };
      if (body !== undefined) init.body = JSON.stringify(body);
      res = await fetchImpl(`${root}${path}`, init);
    } catch {
      throw new ApiError('NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.', 0);
    }
    return { res, data: await readJson(res) };
  }

  async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    let { res, data } = await send(method, path, body, auth?.getToken() ?? null);
    if (res.status === 401 && auth && !path.startsWith('/auth/')) {
      const fresh = await auth.refresh();
      if (fresh) ({ res, data } = await send(method, path, body, fresh));
    }
    if (!res.ok) {
      if (isErrorBody(data)) {
        throw new ApiError(data.error.code, data.error.message, res.status, data.error.requestId);
      }
      throw new ApiError('INTERNAL_ERROR', 'The server returned an unexpected response.', res.status);
    }
    if (data === null) throw new ApiError('INTERNAL_ERROR', 'The server returned an unexpected response.', res.status);
    return data as T;
  }

  return {
    get: <T>(path: string) => request<T>('GET', path),
    post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
    put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
    delete: <T>(path: string) => request<T>('DELETE', path),
  };
}
