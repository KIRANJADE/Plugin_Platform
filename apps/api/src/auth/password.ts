import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const PREFIX = 'scrypt';

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Salted scrypt hash (built into Node, no extra package). Format: scrypt:<salt>:<hash>, both base64. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${PREFIX}:${salt.toString('base64')}:${key.toString('base64')}`;
}

/** Constant-time check. A malformed stored hash never matches and never throws. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [prefix, saltText, hashText] = stored.split(':');
  if (prefix !== PREFIX || !saltText || !hashText) return false;
  const expected = Buffer.from(hashText, 'base64');
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await derive(password, Buffer.from(saltText, 'base64'));
  return timingSafeEqual(actual, expected);
}
