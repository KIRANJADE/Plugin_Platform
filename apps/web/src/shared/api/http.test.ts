import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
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
