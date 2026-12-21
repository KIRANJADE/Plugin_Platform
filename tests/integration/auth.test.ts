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

async function boot(auth?: TestAuth): Promise<{ http: ReturnType<typeof request>; auth: TestAuth }> {
  const ready = auth ?? (await createTestAuth());
  app = await createApp({ host: createHost(), auth: ready, corsOrigins: ['http://localhost:5173'] });
  return { http: request(app.getHttpServer()), auth: ready };
}

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const found = raw?.find((c) => c.startsWith('refresh_token='));
  if (!found) throw new Error('no refresh cookie');
  return found;
};
const pair = (setCookie: string): string => setCookie.split(';')[0] ?? '';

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
    const login = await http.post('/api/auth/login').send(TEST_USER).expect(200);
    const refreshToken = decodeURIComponent(pair(cookieOf(login)).split('=')[1] ?? '');
    await http.get('/api/plugins').set('Authorization', `Bearer ${refreshToken}`).expect(401);
  });
});

describe('login', () => {
  it('signs in the demo admin and returns the token in the body, the refresh token in an httpOnly cookie', async () => {
    const { http } = await boot();
    const res = await http.post('/api/auth/login').send(TEST_USER).expect(200);
    expect(res.body).toMatchObject({ expiresIn: 900, user: { username: 'Admin', role: 'admin' } });
    expect(typeof res.body.accessToken).toBe('string');
    expect(JSON.stringify(res.body)).not.toContain('refresh');
    const cookie = cookieOf(res);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toMatch(/Max-Age|Expires/i);
    const me = await http
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken as string}`)
      .expect(200);
    expect(me.body).toEqual({ user: { id: expect.any(String), username: 'Admin', role: 'admin' } });
  });

  it('makes the cookie last when remember me is set', async () => {
    const { http } = await boot();
    const res = await http
      .post('/api/auth/login')
      .send({ ...TEST_USER, remember: true })
      .expect(200);
    expect(cookieOf(res)).toContain('Max-Age=604800');
  });

  it('answers the same 401 for a wrong password and an unknown user, and sets no cookie', async () => {
    const { http } = await boot();
    const wrong = await http.post('/api/auth/login').send({ username: 'Admin', password: 'wrong-pass' }).expect(401);
    const ghost = await http.post('/api/auth/login').send({ username: 'ghost', password: 'Admin@1234' }).expect(401);
    expect(wrong.body.error.message).toBe(ghost.body.error.message);
    expect(wrong.headers['set-cookie']).toBeUndefined();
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

  it('allows the web origin to send cookies (CORS credentials) and no other origin', async () => {
    const { http } = await boot();
    const ok = await http.post('/api/auth/login').set('Origin', 'http://localhost:5173').send(TEST_USER).expect(200);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const other = await http.post('/api/auth/login').set('Origin', 'http://evil.test').send(TEST_USER).expect(200);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('refresh and logout over HTTP', () => {
  it('refreshes with the cookie, rotates it, and the old cookie then fails', async () => {
    const { http } = await boot();
    const login = await http.post('/api/auth/login').send(TEST_USER).expect(200);
    const oldCookie = pair(cookieOf(login));
    const refreshed = await http.post('/api/auth/refresh').set('Cookie', oldCookie).expect(200);
    const newCookie = pair(cookieOf(refreshed));
    expect(newCookie).not.toBe(oldCookie);
    await http
      .get('/api/plugins')
      .set('Authorization', `Bearer ${refreshed.body.accessToken as string}`)
      .expect(200);
    const reuse = await http.post('/api/auth/refresh').set('Cookie', oldCookie).expect(401);
    expect(reuse.headers['set-cookie']?.[0]).toContain('refresh_token=;');
    await http.post('/api/auth/refresh').set('Cookie', newCookie).expect(401);
  });

  it('answers 401 without a cookie or with a garbage cookie', async () => {
    const { http } = await boot();
    await http.post('/api/auth/refresh').expect(401);
    await http.post('/api/auth/refresh').set('Cookie', 'refresh_token=garbage').expect(401);
    await http.post('/api/auth/refresh').set('Cookie', 'refresh_token=%E0%A4%A').expect(401);
  });

  it('logs out: the cookie is cleared and the refresh token stops working', async () => {
    const { http } = await boot();
    const login = await http.post('/api/auth/login').send(TEST_USER).expect(200);
    const cookie = pair(cookieOf(login));
    const out = await http.post('/api/auth/logout').set('Cookie', cookie).expect(200, { signedOut: true });
    expect(out.headers['set-cookie']?.[0]).toContain('refresh_token=;');
    await http.post('/api/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('logout without a cookie still succeeds', async () => {
    const { http } = await boot();
    await http.post('/api/auth/logout').expect(200);
  });

  it('marks the cookie Secure and SameSite=None when configured for cross-site use', async () => {
    const auth = await createTestAuth();
    const { http } = await boot({ ...auth, cookie: { secure: true, sameSite: 'none' } });
    const res = await http.post('/api/auth/login').send(TEST_USER).expect(200);
    expect(cookieOf(res)).toMatch(/Secure/);
    expect(cookieOf(res)).toContain('SameSite=None');
  });
});
