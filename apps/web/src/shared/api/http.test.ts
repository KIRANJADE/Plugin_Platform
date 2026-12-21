import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API, server } from '../../test/server';
import { errorBody } from '../../test/fixtures';
import { ApiError, createHttpClient } from './http';

const client = createHttpClient(API);

describe('http client', () => {
  it('returns parsed JSON on success and sends JSON bodies', async () => {
    server.use(
      http.post(`${API}/echo`, async ({ request }) => HttpResponse.json(await request.json(), { status: 201 })),
    );
    await expect(client.post('/echo', { a: 1 })).resolves.toEqual({ a: 1 });
  });

  it('maps the API error shape to ApiError', async () => {
    server.use(
      http.get(`${API}/x`, () =>
        HttpResponse.json(errorBody('PLUGIN_DISABLED', 'Plugin is disabled'), { status: 409 }),
      ),
    );
    await expect(client.get('/x')).rejects.toMatchObject({
      code: 'PLUGIN_DISABLED',
      status: 409,
      requestId: 'req-1',
      message: 'Plugin is disabled',
    });
  });

  it('turns an unexpected non-JSON error response into a generic message', async () => {
    server.use(http.get(`${API}/x`, () => new HttpResponse('<html>stack trace</html>', { status: 500 })));
    const error = await client.get('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).not.toContain('stack trace');
  });

  it('reports a network failure clearly', async () => {
    server.use(http.get(`${API}/x`, () => HttpResponse.error()));
    await expect(client.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('rejects a success response with an empty body', async () => {
    server.use(http.get(`${API}/x`, () => new HttpResponse(null, { status: 200 })));
    await expect(client.get('/x')).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });
});

describe('http client with auth', () => {
  const unauthorized = (): Response =>
    HttpResponse.json(errorBody('UNAUTHORIZED', 'Invalid or expired token'), { status: 401 });

  it('sends the access token and no cookies', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const authed = createHttpClient(API, fetchSpy as unknown as typeof fetch, {
      getToken: () => 'tok-1',
      refresh: async () => null,
    });
    await authed.get('/x');
    const init = (fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.credentials).toBeUndefined();
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok-1' });
  });

  it('sends no Authorization header when signed out', async () => {
    let header: string | null = 'unset';
    server.use(
      http.get(`${API}/x`, ({ request }) => {
        header = request.headers.get('authorization');
        return HttpResponse.json({ ok: true });
      }),
    );
    await createHttpClient(API, undefined, { getToken: () => null, refresh: async () => null }).get('/x');
    expect(header).toBeNull();
  });

  it('on 401 refreshes once and repeats the call with the new token', async () => {
    const calls: Array<string | null> = [];
    server.use(
      http.post(`${API}/x`, async ({ request }) => {
        calls.push(request.headers.get('authorization'));
        if (request.headers.get('authorization') === 'Bearer new') return HttpResponse.json({ done: true });
        return unauthorized();
      }),
    );
    const refresh = vi.fn(async () => 'new');
    const authed = createHttpClient(API, undefined, { getToken: () => 'old', refresh });
    await expect(authed.post('/x', { a: 1 })).resolves.toEqual({ done: true });
    expect(calls).toEqual(['Bearer old', 'Bearer new']);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith('old');
  });

  it('gives up with the 401 error when the refresh fails', async () => {
    server.use(http.get(`${API}/x`, () => unauthorized()));
    const refresh = vi.fn(async () => null);
    const authed = createHttpClient(API, undefined, { getToken: () => 'old', refresh });
    await expect(authed.get('/x')).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('repeats only once: a second 401 is returned, not looped', async () => {
    let count = 0;
    server.use(
      http.get(`${API}/x`, () => {
        count += 1;
        return unauthorized();
      }),
    );
    const authed = createHttpClient(API, undefined, { getToken: () => 'old', refresh: async () => 'new' });
    await expect(authed.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(count).toBe(2);
  });

  it('never refreshes for /auth/ calls, so a wrong password is just an error', async () => {
    server.use(http.post(`${API}/auth/login`, () => unauthorized()));
    const refresh = vi.fn(async () => 'new');
    const authed = createHttpClient(API, undefined, { getToken: () => null, refresh });
    await expect(authed.post('/auth/login', { username: 'a', password: 'b' })).rejects.toMatchObject({ status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not refresh for other errors such as 403 or 500', async () => {
    server.use(http.get(`${API}/x`, () => HttpResponse.json(errorBody('PERMISSION_DENIED', 'no'), { status: 403 })));
    const refresh = vi.fn(async () => 'new');
    const authed = createHttpClient(API, undefined, { getToken: () => 'old', refresh });
    await expect(authed.get('/x')).rejects.toMatchObject({ status: 403 });
    expect(refresh).not.toHaveBeenCalled();
  });
});
