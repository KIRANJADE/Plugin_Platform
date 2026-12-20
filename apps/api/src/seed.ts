import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import { parseManifest } from '@platform/plugin-sdk';
import { readManifests } from './adapters/manifest-loader.js';
import { loadConfig } from './config.js';
import { loadEnvFile } from './env.js';

const NOTES = [
  { _id: 'seed-note-1', title: 'Welcome', body: 'This note was created by the seed script.', minutesAgo: 30 },
  {
    _id: 'seed-note-2',
    title: 'Try disabling Audit',
    body: 'Open the Plugins page and switch Audit off.',
    minutesAgo: 20,
  },
  { _id: 'seed-note-3', title: 'Isolation', body: 'A failing plugin does not stop the shell.', minutesAgo: 10 },
];

const iso = (minutesAgo: number): string => new Date(Date.now() - minutesAgo * 60_000).toISOString();

/** Idempotent: fixed ids and upserts, so running it twice changes nothing. */
async function seed(): Promise<void> {
  loadEnvFile();
  const config = loadConfig(process.env);
  const pluginsDir = config.PLUGINS_DIR ?? fileURLToPath(new URL('../../../plugins/', import.meta.url));
  const client = new MongoClient(config.MONGODB_URI);
  await client.connect();
  try {
    const db = client.db(config.MONGODB_DB);
    const { manifests } = await readManifests(pluginsDir);
    for (const { data } of manifests) {
      const parsed = parseManifest(data);
      if (!parsed.ok) continue;
      const m = parsed.manifest;
      await db.collection('plugins').replaceOne(
        { _id: m.id as never },
        {
          version: m.version,
          apiVersion: m.apiVersion,
          state: 'active',
          enabled: true,
          failureCount: 0,
          lastError: null,
          updatedAt: new Date().toISOString(),
        },
        { upsert: true },
      );
    }
    for (const n of NOTES) {
      const createdAt = iso(n.minutesAgo);
      await db
        .collection('notes_items')
        .replaceOne({ _id: n._id as never }, { title: n.title, body: n.body, createdAt }, { upsert: true });
      await db.collection('audit_events').replaceOne(
        { _id: `seed-event-${n._id}` as never },
        {
          type: 'note.created',
          payload: { noteId: n._id, title: n.title, body: n.body, at: createdAt },
          at: createdAt,
        },
        { upsert: true },
      );
    }
    await db.collection('audit_events').createIndex({ at: -1 });
    process.stdout.write('Seed complete\n');
  } finally {
    await client.close();
  }
}

seed().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exit(1);
});
