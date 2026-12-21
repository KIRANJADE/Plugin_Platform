import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';
import { codeOf } from '../core/testing/fakes.js';
import { createTestAuth, TEST_SETTINGS, TEST_USER } from './testing/fakes.js';

const jwt = new JwtService();
const nowSeconds = (): number => Math.floor(Date.now() / 1000);

describe('login', () => {
  it('returns an access token, a refresh token and the public user only', async () => {
    const { service } = await createTestAuth();
    const session = await service.login(TEST_USER.username, TEST_USER.password, false);
    expect(session.user).toMatchObject({ username: 'Admin', role: 'admin' });
    expect(Object.keys(session.user).sort()).toEqual(['id', 'role', 'username']);
    expect(session.expiresIn).toBe(900);
    await expect(service.verifyAccess(session.accessToken)).resolves.toMatchObject({ username: 'Admin' });
  });

  it('ignores the case of the username', async () => {
    const { service } = await createTestAuth();
    await expect(service.login('aDMIN', TEST_USER.password, false)).resolves.toBeTruthy();
  });

  it('gives the same error for a wrong password and an unknown user', async () => {
    const { service } = await createTestAuth();
    const wrong = await service.login('Admin', 'nope-nope', false).catch((e: unknown) => e);
    const unknown = await service.login('ghost', 'Admin@1234', false).catch((e: unknown) => e);
    expect(await codeOf(service.login('Admin', 'nope-nope', false))).toBe('UNAUTHORIZED');
    expect((wrong as Error).message).toBe((unknown as Error).message);
    expect((wrong as Error).message).toBe('Invalid username or password');
  });

  it('uses a session cookie unless remember me is set', async () => {
    const { service } = await createTestAuth();
    expect((await service.login('Admin', TEST_USER.password, false)).refreshCookieMaxAge).toBeNull();
    expect((await service.login('Admin', TEST_USER.password, true)).refreshCookieMaxAge).toBe(604_800);
  });

  it('stores only the id of the refresh token, never the token', async () => {
    const { service, store } = await createTestAuth();
    const session = await service.login('Admin', TEST_USER.password, false);
    expect(JSON.stringify([...store.refresh.values()])).not.toContain(session.refreshToken);
    expect(store.refresh.size).toBe(1);
  });
});

describe('ensureAdmin', () => {
  it('creates the user once and never overwrites a changed password', async () => {
    const { service, store } = await createTestAuth();
    const before = [...store.users.values()][0]?.passwordHash;
    await expect(service.ensureAdmin('Admin', 'Different@999')).resolves.toBe(false);
    expect([...store.users.values()][0]?.passwordHash).toBe(before);
    expect(store.users.size).toBe(1);
  });
});

describe('access tokens', () => {
  it('rejects garbage, an expired token, a wrong secret and a refresh token', async () => {
    const { service } = await createTestAuth();
    const claims = { sub: 'u1', username: 'Admin', role: 'admin', typ: 'access' };
    const expired = await jwt.signAsync(
      { ...claims, iat: nowSeconds() - 120, exp: nowSeconds() - 60 },
      { secret: TEST_SETTINGS.accessSecret },
    );
    const forged = await jwt.signAsync(claims, { secret: 'x'.repeat(40) });
    const session = await service.login('Admin', TEST_USER.password, false);
    for (const token of ['not-a-token', expired, forged, session.refreshToken, '']) {
      expect(await codeOf(service.verifyAccess(token))).toBe('UNAUTHORIZED');
    }
  });

  it('rejects a token that claims no algorithm (alg none)', async () => {
    const { service } = await createTestAuth();
    const b64 = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'u1', username: 'Admin', role: 'admin', typ: 'access' })}.`;
    expect(await codeOf(service.verifyAccess(none))).toBe('UNAUTHORIZED');
  });

  it('rejects an access token signed with the refresh secret', async () => {
    const { service } = await createTestAuth();
    const token = await jwt.signAsync(
      { sub: 'u1', username: 'Admin', role: 'admin', typ: 'access' },
      { secret: TEST_SETTINGS.refreshSecret, expiresIn: 60 },
    );
    expect(await codeOf(service.verifyAccess(token))).toBe('UNAUTHORIZED');
  });
});

describe('refresh rotation', () => {
  it('gives a new pair and the old refresh token stops working', async () => {
    const { service } = await createTestAuth();
    const first = await service.login('Admin', TEST_USER.password, true);
    const second = await service.refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.refreshCookieMaxAge).toBe(604_800);
    await expect(service.verifyAccess(second.accessToken)).resolves.toMatchObject({ username: 'Admin' });
    expect(await codeOf(service.refresh(first.refreshToken))).toBe('UNAUTHORIZED');
  });

  it('keeps a session cookie as a session cookie when refreshing', async () => {
    const { service } = await createTestAuth();
    const first = await service.login('Admin', TEST_USER.password, false);
    expect((await service.refresh(first.refreshToken)).refreshCookieMaxAge).toBeNull();
  });

  it('treats reuse of an old refresh token as theft and ends every session', async () => {
    const { service } = await createTestAuth();
    const first = await service.login('Admin', TEST_USER.password, false);
    const second = await service.refresh(first.refreshToken);
    expect(await codeOf(service.refresh(first.refreshToken))).toBe('UNAUTHORIZED');
    expect(await codeOf(service.refresh(second.refreshToken))).toBe('UNAUTHORIZED');
  });

  it('rejects a missing token, garbage, an access token and an expired record', async () => {
    let now = new Date('2026-01-01T00:00:00Z');
    const { service } = await createTestAuth({ clock: () => now });
    const session = await service.login('Admin', TEST_USER.password, false);
    expect(await codeOf(service.refresh(undefined))).toBe('UNAUTHORIZED');
    expect(await codeOf(service.refresh('garbage'))).toBe('UNAUTHORIZED');
    expect(await codeOf(service.refresh(session.accessToken))).toBe('UNAUTHORIZED');
    now = new Date('2026-02-01T00:00:00Z');
    expect(await codeOf(service.refresh(session.refreshToken))).toBe('UNAUTHORIZED');
  });

  it('rejects a refresh token whose user was removed', async () => {
    const { service, store } = await createTestAuth();
    const session = await service.login('Admin', TEST_USER.password, false);
    store.users.clear();
    expect(await codeOf(service.refresh(session.refreshToken))).toBe('UNAUTHORIZED');
  });
});

describe('logout', () => {
  it('revokes the refresh token so it cannot be used again', async () => {
    const { service } = await createTestAuth();
    const session = await service.login('Admin', TEST_USER.password, false);
    await service.logout(session.refreshToken);
    expect(await codeOf(service.refresh(session.refreshToken))).toBe('UNAUTHORIZED');
  });

  it('does not fail for a missing or bad token', async () => {
    const { service } = await createTestAuth();
    await expect(service.logout(undefined)).resolves.toBeUndefined();
    await expect(service.logout('garbage')).resolves.toBeUndefined();
  });
});
