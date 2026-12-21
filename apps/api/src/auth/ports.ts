export interface UserRecord {
  id: string;
  username: string;
  /** Lower-case username, used for lookups so "Admin" and "admin" are the same user. */
  usernameKey: string;
  passwordHash: string;
  role: 'admin';
  createdAt: string;
}

export interface RefreshRecord {
  /** The token id (jti). The token itself is never stored. */
  jti: string;
  userId: string;
  expiresAt: string;
  revoked: boolean;
  /** "Remember me": the cookie outlives the browser session. */
  remember: boolean;
}

export interface AuthStorePort {
  findUserByUsername(username: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  /** Returns false when a user with that username already exists. */
  insertUser(user: UserRecord): Promise<boolean>;
  saveRefresh(record: RefreshRecord): Promise<void>;
  findRefresh(jti: string): Promise<RefreshRecord | null>;
  revokeRefresh(jti: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
  deleteExpired(nowIso: string): Promise<void>;
}
