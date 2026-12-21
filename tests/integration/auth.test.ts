import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestAuth, TEST_SETTINGS, TEST_USER } from '../../apps/api/src/auth/testing/fakes.js';
import type { TestAuth } from '../../apps/api/src/auth/testing/fakes.js';
import { createHost } from '../../apps/api/src/core/testing/fakes.js';
import { createApp } from '../../apps/api/src/create-app.js';

let app: INestApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(): Promise<{ http: ReturnType<typeof request>; auth: TestAuth }> {
  const auth = await createTestAuth();
  app = await createApp({ host: createHost(), auth, corsOrigins: ['http://localhost:5173'] });
  return { http: request(app.getHttpServer()), auth };
}

const login = (http: ReturnType<typeof request>): Promise<request.Response> =>
  http.post('/api/auth/login').send(TEST_USER).expect(200);

describe('guard', () => {
  it.each([
    ['no token', undefined],
    ['an empty bearer', 'Bearer '],
    ['a wrong scheme', 'Basic abc'],
    ['garbage', 'Bearer not-a-token'],
  ])('answers 401 with the error shape for %s', async (_name, header) => {
    const { http } = await boot();
    const req = http.get('/api/plugins');
    const res = await (header === undefined ? req : req.set('Authorization', header)).expect(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });

  it('blocks every protected route without a token, including plugin routes', async () => {
    const { http } = await boot();
    for (const path of ['/api/plugins', '/api/plugins/notes', '/api/plugins/notes/notes', '/api/auth/me']) {
      await http.get(path).expect(401);
    }
    await http.post('/api/plugins/notes/disable').expect(401);
    await http.delete('/api/plugins/notes/notes/abc').expect(401);
  });

  it('keeps the health check public', async () => {
    const { http } = await boot();
    await http.get('/api/health').expect(200);
  });

  it('rejects an expired token and a token signed with another secret', async () => {
    const { http } = await boot();
    const jwt = new JwtService();
    const claims = { sub: 'u', username: 'Admin', role: 'admin', typ: 'access' };
    const expired = await jwt.signAsync(
      { ...claims, iat: Math.floor(Date.now() / 1000) - 120, exp: Math.floor(Date.now() / 1000) - 60 },
      { secret: TEST_SETTINGS.accessSecret },
    );
    const forged = await jwt.signAsync(claims, { secret: 'z'.repeat(40), expiresIn: 60 });
    await http.get('/api/plugins').set('Authorization', `Bearer ${expired}`).expect(401);
    await http.get('/api/plugins').set('Authorization', `Bearer ${forged}`).expect(401);
  });

  it('does not accept a refresh token as an access token', async () => {
    const { http } = await boot();
    const { body } = await login(http);
    await http
      .get('/api/plugins')
      .set('Authorization', `Bearer ${body.refreshToken as string}`)
      .expect(401);
  });
});

describe('login', () => {
  it('signs in the demo admin and returns both tokens, valid for 24 hours', async () => {
    const { http } = await boot();
    const res = await login(http);
    expect(res.body).toMatchObject({ expiresIn: 86_400, user: { username: 'Admin', role: 'admin' } });
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');
    expect(res.headers['set-cookie']).toBeUndefined();
    const claims = JSON.parse(
      Buffer.from((res.body.accessToken as string).split('.')[1] ?? '', 'base64url').toString(),
    );
    expect(claims.exp - claims.iat).toBe(86_400);
    const me = await http
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken as string}`)
      .expect(200);
    expect(me.body).toEqual({ user: { id: expect.any(String), username: 'Admin', role: 'admin' } });
  });

  it('returns no password or hash anywhere', async () => {
    const { http } = await boot();
    const res = await login(http);
    expect(JSON.stringify(res.body)).not.toMatch(/passw|scrypt/i);
  });

  it('answers the same 401 for a wrong password and an unknown user', async () => {
    const { http } = await boot();
    const wrong = await http.post('/api/auth/login').send({ username: 'Admin', password: 'wrong-pass' }).expect(401);
    const ghost = await http.post('/api/auth/login').send({ username: 'ghost', password: 'Admin@1234' }).expect(401);
    expect(wrong.body.error.message).toBe(ghost.body.error.message);
  });

  it.each([
    ['empty body', {}],
    ['missing password', { username: 'Admin' }],
    ['empty username', { username: '  ', password: 'x' }],
    ['too long password', { username: 'Admin', password: 'p'.repeat(200) }],
    ['wrong types', { username: 1, password: true }],
    ['unknown field', { ...TEST_USER, role: 'root' }],
  ])('answers 400 for %s', async (_name, body) => {
    const { http } = await boot();
    const res = await http.post('/api/auth/login').send(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('slows down guessing: the 11th try in a minute is 429', async () => {
    const { http } = await boot();
    for (let i = 0; i < 10; i += 1) {
      await http.post('/api/auth/login').send({ username: 'Admin', password: 'wrong-pass' }).expect(401);
    }
    const res = await http.post('/api/auth/login').send(TEST_USER).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('answers the CORS preflight for the web origin with the Authorization header allowed', async () => {
    const { http } = await boot();
    const res = await http
      .options('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-headers']).toMatch(/authorization/i);
  });
});

describe('refresh and logout over HTTP', () => {
  it('refreshes with the refresh token, rotates it, and the old one then fails', async () => {
    const { http } = await boot();
    const first = (await login(http)).body as { refreshToken: string };
    const refreshed = await http.post('/api/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200);
    expect(refreshed.body.refreshToken).not.toBe(first.refreshToken);
    await http
      .get('/api/plugins')
      .set('Authorization', `Bearer ${refreshed.body.accessToken as string}`)
      .expect(200);
    await http.post('/api/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401);
    // reuse of the old token is treated as theft, so the new one is dead too
    await http.post('/api/auth/refresh').send({ refreshToken: refreshed.body.refreshToken }).expect(401);
  });

  it('answers 401 for a missing, garbage, or access token', async () => {
    const { http } = await boot();
    const { body } = await login(http);
    await http.post('/api/auth/refresh').send({}).expect(401);
    await http.post('/api/auth/refresh').expect(401);
    await http.post('/api/auth/refresh').send({ refreshToken: 'garbage' }).expect(401);
    await http.post('/api/auth/refresh').send({ refreshToken: body.accessToken }).expect(401);
    await http.post('/api/auth/refresh').send({ refreshToken: 5 }).expect(401);
  });

  it('logs out: the refresh token stops working', async () => {
    const { http } = await boot();
    const { body } = await login(http);
    await http.post('/api/auth/logout').send({ refreshToken: body.refreshToken }).expect(200, { signedOut: true });
    await http.post('/api/auth/refresh').send({ refreshToken: body.refreshToken }).expect(401);
  });

  it('logout without a token still succeeds', async () => {
    const { http } = await boot();
    await http.post('/api/auth/logout').expect(200);
    await http.post('/api/auth/logout').send({ refreshToken: 'garbage' }).expect(200);
  });
});
