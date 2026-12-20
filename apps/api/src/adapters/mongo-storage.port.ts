import type { Db, Document, Filter } from 'mongodb';
import type { FindOptions, SearchOptions } from '@platform/plugin-sdk';
import type { StoragePort } from '../core/ports.js';

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds a case-insensitive "contains" filter. The text is escaped, so it can never act as a regex or an operator. */
export function searchFilter(search: SearchOptions | undefined): Filter<Document> {
  if (!search || search.text === '' || search.fields.length === 0) return {};
  const pattern = escapeRegex(search.text);
  return { $or: search.fields.map((field) => ({ [field]: { $regex: pattern, $options: 'i' } })) };
}

/** Collections are named `<pluginId>_<name>`. The host builds the name; plugins never see the driver. */
export class MongoStoragePort implements StoragePort {
  constructor(private readonly db: Db) {}

  async insertOne(namespace: string, collection: string, doc: Record<string, unknown>): Promise<void> {
    await this.db.collection(`${namespace}_${collection}`).insertOne(doc as Document);
  }

  async find(namespace: string, collection: string, options: FindOptions = {}): Promise<Record<string, unknown>[]> {
    let cursor = this.db.collection(`${namespace}_${collection}`).find(searchFilter(options.search));
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.skip) cursor = cursor.skip(options.skip);
    if (options.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }

  async count(namespace: string, collection: string, options: { search?: SearchOptions } = {}): Promise<number> {
    return this.db.collection(`${namespace}_${collection}`).countDocuments(searchFilter(options.search));
  }

  async findOne(namespace: string, collection: string, id: string): Promise<Record<string, unknown> | null> {
    return this.db.collection(`${namespace}_${collection}`).findOne({ _id: id as never });
  }

  async updateOne(namespace: string, collection: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
    const result = await this.db
      .collection(`${namespace}_${collection}`)
      .updateOne({ _id: id as never }, { $set: patch });
    return result.matchedCount > 0;
  }

  async deleteOne(namespace: string, collection: string, id: string): Promise<boolean> {
    const result = await this.db.collection(`${namespace}_${collection}`).deleteOne({ _id: id as never });
    return result.deletedCount > 0;
  }

  async dropNamespace(namespace: string): Promise<void> {
    const collections = await this.db.listCollections({ name: { $regex: `^${namespace}_` } }).toArray();
    for (const c of collections) await this.db.collection(c.name).drop();
  }
}
