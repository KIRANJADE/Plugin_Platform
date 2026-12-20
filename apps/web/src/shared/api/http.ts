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

/** Thin typed wrapper over fetch. Throws ApiError with a readable message; never leaks raw responses. */
export function createHttpClient(baseUrl: string, fetchImpl: typeof fetch = (...args) => fetch(...args)): HttpClient {
  const root = baseUrl.replace(/\/+$/, '');

  async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      const init: RequestInit = { method, signal: AbortSignal.timeout(TIMEOUT_MS) };
      if (body !== undefined) {
        init.headers = { 'Content-Type': 'application/json' };
        init.body = JSON.stringify(body);
      }
      res = await fetchImpl(`${root}${path}`, init);
    } catch {
      throw new ApiError('NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.', 0);
    }
    const data = await readJson(res);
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
