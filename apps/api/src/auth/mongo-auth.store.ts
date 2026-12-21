import type { Collection, Db } from 'mongodb';
import type { AuthStorePort, RefreshRecord, UserRecord } from './ports.js';

type UserDoc = Omit<UserRecord, 'id'> & { _id: string };
type RefreshDoc = Omit<RefreshRecord, 'jti'> & { _id: string };

const toUser = ({ _id, ...rest }: UserDoc): UserRecord => ({ id: _id, ...rest });
const toRefresh = ({ _id, ...rest }: RefreshDoc): RefreshRecord => ({ jti: _id, ...rest });

/** Collections are `auth_users` and `auth_refresh_tokens`. Plugins cannot reach them (their names are namespaced). */
export class MongoAuthStore implements AuthStorePort {
  private readonly users: Collection<UserDoc>;
  private readonly refreshTokens: Collection<RefreshDoc>;

  constructor(db: Db) {
    this.users = db.collection<UserDoc>('auth_users');
    this.refreshTokens = db.collection<RefreshDoc>('auth_refresh_tokens');
  }

  async init(): Promise<void> {
    await this.users.createIndex({ usernameKey: 1 }, { unique: true });
    await this.refreshTokens.createIndex({ userId: 1 });
  }

  async findUserByUsername(username: string): Promise<UserRecord | null> {
    const doc = await this.users.findOne({ usernameKey: username.toLowerCase() });
    return doc ? toUser(doc) : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const doc = await this.users.findOne({ _id: id });
    return doc ? toUser(doc) : null;
  }

  async insertUser(user: UserRecord): Promise<boolean> {
    const { id, ...rest } = user;
    const result = await this.users.updateOne(
      { usernameKey: user.usernameKey },
      { $setOnInsert: { _id: id, ...rest } },
      { upsert: true },
    );
    return result.upsertedCount === 1;
  }

  async saveRefresh(record: RefreshRecord): Promise<void> {
    const { jti, ...rest } = record;
    await this.refreshTokens.replaceOne({ _id: jti }, rest, { upsert: true });
  }

  async findRefresh(jti: string): Promise<RefreshRecord | null> {
    const doc = await this.refreshTokens.findOne({ _id: jti });
    return doc ? toRefresh(doc) : null;
  }

  async revokeRefresh(jti: string): Promise<void> {
    await this.refreshTokens.updateOne({ _id: jti }, { $set: { revoked: true } });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokens.updateMany({ userId }, { $set: { revoked: true } });
  }

  async deleteExpired(nowIso: string): Promise<void> {
    await this.refreshTokens.deleteMany({ expiresAt: { $lt: nowIso } });
  }
}
