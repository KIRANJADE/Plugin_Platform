import { EventName, noteCreatedPayloadSchema, parsePageQuery, skipOf, toPage } from '@platform/plugin-sdk';
import type { PluginContext, PluginContract, PluginResponse } from '@platform/plugin-sdk';

interface EventView {
  id: string;
  type: string;
  title: string;
  body: string;
  at: string;
}

function toView(doc: Record<string, unknown>): EventView {
  const payload = (doc['payload'] ?? {}) as Record<string, unknown>;
  return {
    id: String(doc['_id']),
    type: String(doc['type']),
    title: String(payload['title'] ?? ''),
    body: String(payload['body'] ?? ''),
    at: String(doc['at']),
  };
}

export function createAuditPlugin(): PluginContract {
  return {
    async onActivate(ctx: PluginContext): Promise<void> {
      ctx.events.subscribe(EventName.NoteCreated, async (payload) => {
        const data = noteCreatedPayloadSchema.parse(payload);
        await ctx.storage.insertOne('events', {
          _id: crypto.randomUUID(),
          type: EventName.NoteCreated,
          payload: data,
          at: new Date().toISOString(),
        });
      });

      ctx.registerRoute({
        method: 'GET',
        path: '/events',
        handler: async (req): Promise<PluginResponse> => {
          const q = parsePageQuery(req.query);
          const search = q.search ? { text: q.search, fields: ['payload.title', 'payload.body'] } : undefined;
          const [docs, total] = await Promise.all([
            ctx.storage.find('events', {
              sort: { at: -1, _id: -1 },
              skip: skipOf(q),
              limit: q.pageSize,
              ...(search ? { search } : {}),
            }),
            ctx.storage.count('events', search ? { search } : {}),
          ]);
          return { body: toPage(docs.map(toView), total, q) };
        },
      });
    },
    async onDeactivate(): Promise<void> {
      // Subscriptions and routes are removed by the host.
    },
  };
}

export default createAuditPlugin();
