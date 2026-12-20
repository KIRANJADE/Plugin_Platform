import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createAuditPlugin } from '../../plugins/audit/api/src/index.js';
import { createNotesPlugin } from '../../plugins/notes/api/src/index.js';
import { createApp } from '../../apps/api/src/create-app.js';
import { createHost } from '../../apps/api/src/core/testing/fakes.js';
import type { Host } from '../../apps/api/src/core/testing/fakes.js';

const manifest = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../plugins/${name}/manifest.json`, import.meta.url), 'utf8'));

let app: INestApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(rateLimit?: {
  ttlMs: number;
  limit: number;
}): Promise<{ http: ReturnType<typeof request>; host: Host }> {
  const host = createHost();
  host.loader.plugins.set('plugins/notes/api', createNotesPlugin());
  host.loader.plugins.set('plugins/audit/api', createAuditPlugin());
  await host.registry.register(manifest('notes'));
  await host.registry.register(manifest('audit'));
  await host.lifecycle.enable('notes');
  await host.lifecycle.enable('audit');
  app = await createApp({
    host,
    corsOrigins: ['http://localhost:5173'],
    ...(rateLimit ? { rateLimit } : {}),
  });
  return { http: request(app.getHttpServer()), host };
}

describe('plugin admin API', () => {
  it('lists plugins with state and ui entry, and exposes no internals', async () => {
    const { http } = await boot();
    const res = await http.get('/api/plugins').expect(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({ id: 'notes', state: 'active', uiEntry: '/plugins/notes/index.js' });
    expect(Object.keys(res.body[0]).sort()).toEqual(
      ['description', 'enabled', 'health', 'id', 'name', 'state', 'uiEntry', 'version'].sort(),
    );
  });

  it('returns 404 with the error shape for an unknown plugin', async () => {
    const { http } = await boot();
    const res = await http.get('/api/plugins/ghost').expect(404);
    expect(res.body.error).toMatchObject({ code: 'PLUGIN_NOT_FOUND', pluginId: 'ghost' });
    expect(res.body.error.requestId).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/stack|node_modules|\.ts:/);
    await http.post('/api/plugins/ghost/enable').expect(404);
    await http.post('/api/plugins/ghost/disable').expect(404);
  });

  it('disable and enable change state, and repeating them is safe', async () => {
    const { http } = await boot();
    await http.post('/api/plugins/audit/disable').expect(200);
    const again = await http.post('/api/plugins/audit/disable').expect(200);
    expect(again.body.state).toBe('disabled');
    const on = await http.post('/api/plugins/audit/enable').expect(200);
    expect(on.body.state).toBe('active');
  });

  it('echoes a valid request id and replaces an unsafe one', async () => {
    const { http } = await boot();
    const ok = await http.get('/api/health').set('X-Request-Id', 'abc-12345678');
    expect(ok.headers['x-request-id']).toBe('abc-12345678');
    const bad = await http.get('/api/health').set('X-Request-Id', 'x y\\z');
    expect(bad.headers['x-request-id']).not.toBe('x y\\z');
  });

  it('returns the error shape for unknown routes', async () => {
    const { http } = await boot();
    const res = await http.get('/api/nothing-here').expect(404);
    expect(res.body.error.code).toBe('PLUGIN_NOT_FOUND');
  });
});

describe('notes and audit over HTTP', () => {
  it('creates a note and shows the audit event', async () => {
    const { http } = await boot();
    await http.post('/api/plugins/notes/notes').send({ title: 'Hello', body: 'World' }).expect(201);
    const notes = await http.get('/api/plugins/notes/notes').expect(200);
    expect(notes.body).toMatchObject({ total: 1, items: [{ title: 'Hello', body: 'World' }] });
    const events = await http.get('/api/plugins/audit/events?page=1&pageSize=5&search=hel').expect(200);
    expect(events.body).toMatchObject({ total: 1, pageSize: 5, items: [{ type: 'note.created', title: 'Hello' }] });
  });

  it('rejects invalid, malformed and oversized bodies with the error shape', async () => {
    const { http } = await boot();
    const invalid = await http.post('/api/plugins/notes/notes').send({ title: '', body: 'x' }).expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    const malformed = await http
      .post('/api/plugins/notes/notes')
      .set('Content-Type', 'application/json')
      .send('{not json')
      .expect(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
    const huge = await http
      .post('/api/plugins/notes/notes')
      .send({ title: 't', body: 'b'.repeat(20_000) })
      .expect(413);
    expect(huge.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('disabled audit: its route returns 409 but notes still work', async () => {
    const { http } = await boot();
    await http.post('/api/plugins/audit/disable').expect(200);
    const gone = await http.get('/api/plugins/audit/events').expect(409);
    expect(gone.body.error.code).toBe('PLUGIN_DISABLED');
    await http.post('/api/plugins/notes/notes').send({ title: 'a', body: 'b' }).expect(201);
  });

  it('rejects unsupported methods and unknown plugin routes', async () => {
    const { http } = await boot();
    await http.put('/api/plugins/notes/notes').send({}).expect(404);
    await http.get('/api/plugins/notes/missing').expect(404);
    await http.get('/api/plugins/ghost/anything').expect(404);
  });
});

describe('health', () => {
  it('reports ok, then degraded when a plugin has failed', async () => {
    const { http, host } = await boot();
    const ok = await http.get('/api/health').expect(200);
    expect(ok.body.status).toBe('ok');
    await host.registry.update('audit', { state: 'failed', reason: 'circuit open' });
    const bad = await http.get('/api/health').expect(200);
    expect(bad.body.status).toBe('degraded');
    expect(bad.body.plugins.find((p: { id: string }) => p.id === 'audit').state).toBe('failed');
  });
});

describe('rate limit and security headers', () => {
  it('returns 429 with the error shape past the limit', async () => {
    const { http } = await boot({ ttlMs: 60_000, limit: 3 });
    for (let i = 0; i < 3; i += 1) await http.get('/api/health').expect(200);
    const res = await http.get('/api/health').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('sets helmet headers and only allows configured CORS origins', async () => {
    const { http } = await boot();
    const ok = await http.get('/api/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const other = await http.get('/api/health').set('Origin', 'http://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
