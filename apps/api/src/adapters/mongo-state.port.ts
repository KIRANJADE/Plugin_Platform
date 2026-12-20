import type { Collection, Db } from 'mongodb';
import type { PluginStatePort, StoredPluginState } from '../core/ports.js';

type StateDoc = Omit<StoredPluginState, 'id'> & { _id: string };

export class MongoStatePort implements PluginStatePort {
  private readonly plugins: Collection<StateDoc>;

  constructor(db: Db) {
    this.plugins = db.collection<StateDoc>('plugins');
  }

  async find(id: string): Promise<StoredPluginState | null> {
    const doc = await this.plugins.findOne({ _id: id });
    if (!doc) return null;
    const { _id, ...rest } = doc;
    return { id: _id, ...rest };
  }

  async save(state: StoredPluginState): Promise<void> {
    const { id, ...rest } = state;
    await this.plugins.replaceOne({ _id: id }, rest, { upsert: true });
  }

  async remove(id: string): Promise<void> {
    await this.plugins.deleteOne({ _id: id });
  }
}
