import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { ErrorCode, PlatformError } from '@platform/plugin-sdk';
import type { Clock, LoggerPort } from '../core/ports.js';
import { hashPassword, verifyPassword } from './password.js';
import type { AuthStorePort, UserRecord } from './ports.js';

export interface AuthSettings {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

export interface PublicUser {
  id: string;
  username: string;
  role: 'admin';
}

export interface Session {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: PublicUser;
  refreshToken: string;
  /** Cookie lifetime in seconds, or null for a session cookie (no "remember me"). */
  refreshCookieMaxAge: number | null;
}

interface AccessClaims {
  sub: string;
  username: string;
  role: 'admin';
  typ: 'access';
}

interface RefreshClaims {
  sub: string;
  jti: string;
  typ: 'refresh';
}

const ALGORITHM = 'HS256';
const unauthorized = (message: string): PlatformError => new PlatformError(ErrorCode.Unauthorized, message);

/** A real hash of a random value, checked when the user does not exist so both paths take about the same time. */
let dummyHash: Promise<string> | undefined;
const getDummyHash = (): Promise<string> => (dummyHash ??= hashPassword(randomUUID()));

const toPublic = (user: UserRecord): PublicUser => ({ id: user.id, username: user.username, role: user.role });

export class AuthService {
  constructor(
    private readonly store: AuthStorePort,
    private readonly settings: AuthSettings,
    private readonly logger: LoggerPort,
    private readonly clock: Clock = () => new Date(),
    private readonly jwt: JwtService = new JwtService(),
  ) {}

  /** Creates the first admin user. An existing user is never changed, so a changed password is kept. */
  async ensureAdmin(username: string, password: string): Promise<boolean> {
    const created = await this.store.insertUser({
      id: randomUUID(),
      username,
      usernameKey: username.toLowerCase(),
      passwordHash: await hashPassword(password),
      role: 'admin',
      createdAt: this.clock().toISOString(),
    });
    if (created) this.logger.info('admin user created', { username });
    return created;
  }

  async login(username: string, password: string, remember: boolean): Promise<Session> {
    const user = await this.store.findUserByUsername(username);
    const ok = await verifyPassword(password, user ? user.passwordHash : await getDummyHash());
    if (!user || !ok) {
      this.logger.warn('login failed');
      throw unauthorized('Invalid username or password');
    }
    await this.store.deleteExpired(this.clock().toISOString());
    return this.issue(user, remember);
  }

  /** Rotation: each refresh token works once. Presenting a used one revokes every session of that user. */
  async refresh(token: string | undefined): Promise<Session> {
    if (!token) throw unauthorized('Not signed in');
    const claims = await this.verifyRefreshToken(token);
    const record = await this.store.findRefresh(claims.jti);
    if (!record || record.userId !== claims.sub) throw unauthorized('Session expired');
    if (record.revoked) {
      await this.store.revokeAllForUser(record.userId);
      this.logger.warn('refresh token reuse detected', { userId: record.userId });
      throw unauthorized('Session expired');
    }
    if (new Date(record.expiresAt) <= this.clock()) throw unauthorized('Session expired');
    const user = await this.store.findUserById(record.userId);
    if (!user) throw unauthorized('Session expired');
    await this.store.revokeRefresh(record.jti);
    return this.issue(user, record.remember);
  }

  /** Always succeeds from the caller's point of view; a bad or missing token is simply ignored. */
  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    try {
      const claims = await this.verifyRefreshToken(token);
      await this.store.revokeRefresh(claims.jti);
    } catch {
      // nothing to revoke
    }
  }

  async verifyAccess(token: string): Promise<PublicUser> {
    try {
      const claims = await this.jwt.verifyAsync<AccessClaims>(token, {
        secret: this.settings.accessSecret,
        algorithms: [ALGORITHM],
      });
      if (claims.typ !== 'access') throw new Error('wrong token type');
      return { id: claims.sub, username: claims.username, role: claims.role };
    } catch {
      throw unauthorized('Invalid or expired token');
    }
  }

  private async verifyRefreshToken(token: string): Promise<RefreshClaims> {
    try {
      const claims = await this.jwt.verifyAsync<RefreshClaims>(token, {
        secret: this.settings.refreshSecret,
        algorithms: [ALGORITHM],
      });
      if (claims.typ !== 'refresh' || !claims.jti) throw new Error('wrong token type');
      return claims;
    } catch {
      throw unauthorized('Session expired');
    }
  }

  private async issue(user: UserRecord, remember: boolean): Promise<Session> {
    const { accessSecret, refreshSecret, accessTtlSeconds, refreshTtlSeconds } = this.settings;
    const jti = randomUUID();
    const accessClaims: AccessClaims = { sub: user.id, username: user.username, role: user.role, typ: 'access' };
    const refreshClaims: RefreshClaims = { sub: user.id, jti, typ: 'refresh' };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(accessClaims, { secret: accessSecret, expiresIn: accessTtlSeconds, algorithm: ALGORITHM }),
      this.jwt.signAsync(refreshClaims, { secret: refreshSecret, expiresIn: refreshTtlSeconds, algorithm: ALGORITHM }),
    ]);
    await this.store.saveRefresh({
      jti,
      userId: user.id,
      expiresAt: new Date(this.clock().getTime() + refreshTtlSeconds * 1000).toISOString(),
      revoked: false,
      remember,
    });
    return {
      accessToken,
      expiresIn: accessTtlSeconds,
      user: toPublic(user),
      refreshToken,
      refreshCookieMaxAge: remember ? refreshTtlSeconds : null,
    };
  }
}
