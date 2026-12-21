import type { Clock, LoggerPort } from '../../core/ports.js';
import { AuthService } from '../auth.service.js';
import type { AuthSettings } from '../auth.service.js';
import type { AuthRuntime } from '../auth.runtime.js';
import type { AuthStorePort, RefreshRecord, UserRecord } from '../ports.js';

export class InMemoryAuthStore implements AuthStorePort {
  readonly users = new Map<string, UserRecord>();
  readonly refresh = new Map<string, RefreshRecord>();

  async findUserByUsername(username: string): Promise<UserRecord | null> {
    return [...this.users.values()].find((u) => u.usernameKey === username.toLowerCase()) ?? null;
  }
  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }
  async insertUser(user: UserRecord): Promise<boolean> {
    if (await this.findUserByUsername(user.username)) return false;
    this.users.set(user.id, user);
    return true;
  }
  async saveRefresh(record: RefreshRecord): Promise<void> {
    this.refresh.set(record.jti, record);
  }
  async findRefresh(jti: string): Promise<RefreshRecord | null> {
    return this.refresh.get(jti) ?? null;
  }
  async revokeRefresh(jti: string): Promise<void> {
    const found = this.refresh.get(jti);
    if (found) this.refresh.set(jti, { ...found, revoked: true });
  }
  async revokeAllForUser(userId: string): Promise<void> {
    for (const [jti, record] of this.refresh) {
      if (record.userId === userId) this.refresh.set(jti, { ...record, revoked: true });
    }
  }
  async deleteExpired(nowIso: string): Promise<void> {
    for (const [jti, record] of this.refresh) if (record.expiresAt < nowIso) this.refresh.delete(jti);
  }
}

export const TEST_SETTINGS: AuthSettings = {
  accessSecret: 'test-access-secret-0123456789abcdef0123',
  refreshSecret: 'test-refresh-secret-0123456789abcdef012',
  accessTtlSeconds: 900,
  refreshTtlSeconds: 604_800,
};

export const TEST_USER = { username: 'Admin', password: 'Admin@1234' } as const;

const quietLogger: LoggerPort = { info: () => undefined, warn: () => undefined, error: () => undefined };

export interface TestAuth extends AuthRuntime {
  store: InMemoryAuthStore;
}

/** A ready auth setup with the Admin user created. */
export async function createTestAuth(
  options: { clock?: Clock; settings?: Partial<AuthSettings> } = {},
): Promise<TestAuth> {
  const store = new InMemoryAuthStore();
  const service = new AuthService(store, { ...TEST_SETTINGS, ...options.settings }, quietLogger, options.clock);
  await service.ensureAdmin(TEST_USER.username, TEST_USER.password);
  return { service, store, cookie: { secure: false, sameSite: 'lax' } };
}
