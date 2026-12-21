import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = {
  MONGODB_URI: 'mongodb://example',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
};

describe('ENABLE_SWAGGER', () => {
  it('is unset by default so main.ts can decide from NODE_ENV', () => {
    expect(loadConfig(base).ENABLE_SWAGGER).toBeUndefined();
  });

  it('reads true and false', () => {
    expect(loadConfig({ ...base, ENABLE_SWAGGER: 'true' }).ENABLE_SWAGGER).toBe(true);
    expect(loadConfig({ ...base, ENABLE_SWAGGER: 'false' }).ENABLE_SWAGGER).toBe(false);
  });

  it('rejects other values and names only the key', () => {
    expect(() => loadConfig({ ...base, ENABLE_SWAGGER: 'yes' })).toThrow('ENABLE_SWAGGER');
  });
});

describe('auth settings', () => {
  it('uses safe defaults for lifetimes and the demo admin', () => {
    const config = loadConfig(base);
    expect(config.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(config.JWT_REFRESH_TTL_SECONDS).toBe(604_800);
    expect(config.ADMIN_USERNAME).toBe('Admin');
    expect(config.ADMIN_PASSWORD).toBe('Admin@1234');
  });

  it('requires both secrets and names only the keys, never the values', () => {
    const without = { MONGODB_URI: base.MONGODB_URI };
    expect(() => loadConfig(without)).toThrow('JWT_ACCESS_SECRET, JWT_REFRESH_SECRET');
    const error = (): unknown => loadConfig({ ...base, JWT_ACCESS_SECRET: 'too-short-secret' });
    expect(error).toThrow('JWT_ACCESS_SECRET');
    expect(error).not.toThrow('too-short-secret');
  });

  it('rejects the same secret used twice', () => {
    expect(() => loadConfig({ ...base, JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET })).toThrow('JWT_REFRESH_SECRET');
  });

  it('uses Lax and non-secure cookies in development, None and Secure in production', () => {
    expect(loadConfig(base).cookie).toEqual({ sameSite: 'lax', secure: false });
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).cookie).toEqual({ sameSite: 'none', secure: true });
    expect(loadConfig({ ...base, COOKIE_SAMESITE: 'none' }).cookie).toEqual({ sameSite: 'none', secure: true });
  });

  it('rejects a lifetime that is out of range', () => {
    expect(() => loadConfig({ ...base, JWT_ACCESS_TTL_SECONDS: '5' })).toThrow('JWT_ACCESS_TTL_SECONDS');
  });
});

describe('TRUST_PROXY_HOPS', () => {
  it('defaults to 1 and accepts 0 to 5', () => {
    expect(loadConfig(base).TRUST_PROXY_HOPS).toBe(1);
    expect(loadConfig({ ...base, TRUST_PROXY_HOPS: '2' }).TRUST_PROXY_HOPS).toBe(2);
    expect(() => loadConfig({ ...base, TRUST_PROXY_HOPS: '9' })).toThrow('TRUST_PROXY_HOPS');
  });
});
