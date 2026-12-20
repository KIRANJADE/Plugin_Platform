import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { MONGODB_URI: 'mongodb://example' };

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
