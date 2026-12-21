import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('Admin@1234');
    await expect(verifyPassword('Admin@1234', hash)).resolves.toBe(true);
    await expect(verifyPassword('admin@1234', hash)).resolves.toBe(false);
    await expect(verifyPassword('', hash)).resolves.toBe(false);
  });

  it('never stores the password and uses a new salt each time', async () => {
    const [a, b] = await Promise.all([hashPassword('same-password'), hashPassword('same-password')]);
    expect(a).not.toContain('same-password');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt:')).toBe(true);
  });

  it.each(['', 'plain-text', 'scrypt:only-two', 'bcrypt:abc:def', 'scrypt:AAAA:AAAA'])(
    'does not match, and does not throw, for a malformed stored hash %j',
    async (stored) => {
      await expect(verifyPassword('x', stored)).resolves.toBe(false);
    },
  );
});
