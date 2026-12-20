import { eventSchemas, EventName, parsePageQuery, skipOf, toPage } from '@platform/plugin-sdk';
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

const RECORDED = [EventName.NoteCreated, EventName.NoteUpdated, EventName.NoteDeleted] as const;

export function createAuditPlugin(): PluginContract {
  return {
    async onActivate(ctx: PluginContext): Promise<void> {
      // The id starts with the time and a counter, so events recorded in the same millisecond keep their order.
      let sequence = 0;
      for (const name of RECORDED) {
        ctx.events.subscribe(name, async (payload) => {
          const schema = eventSchemas[name];
          const data = schema ? (schema.parse(payload) as Record<string, unknown>) : {};
          const at = new Date().toISOString();
          sequence += 1;
          await ctx.storage.insertOne('events', {
            _id: `${at}_${String(sequence).padStart(6, '0')}_${crypto.randomUUID().slice(0, 8)}`,
            type: name,
            payload: data,
            at,
          });
        });
      }

      ctx.registerRoute({
        method: 'GET',
        path: '/events',
        docs: {
          summary: 'List recorded note events, newest first (paged, searchable)',
          query: ['page', 'pageSize', 'search'],
        },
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
