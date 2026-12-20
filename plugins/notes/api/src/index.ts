import { z } from 'zod';
import { ErrorCode, EventName, Limits, PlatformError, parsePageQuery, skipOf, toPage } from '@platform/plugin-sdk';
import type { PluginContext, PluginContract, PluginResponse } from '@platform/plugin-sdk';

const createNoteSchema = z.object({
  title: z.string().trim().min(1).max(Limits.noteTitleMax),
  body: z.string().trim().min(1).max(Limits.noteBodyMax),
});

interface NoteView {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

function toView(doc: Record<string, unknown>): NoteView {
  return {
    id: String(doc['_id']),
    title: String(doc['title']),
    body: String(doc['body']),
    createdAt: String(doc['createdAt']),
  };
}

export function createNotesPlugin(): PluginContract {
  return {
    async onActivate(ctx: PluginContext): Promise<void> {
      ctx.registerRoute({
        method: 'GET',
        path: '/notes',
        handler: async (req): Promise<PluginResponse> => {
          const q = parsePageQuery(req.query);
          const search = q.search ? { text: q.search, fields: ['title', 'body'] } : undefined;
          const [docs, total] = await Promise.all([
            ctx.storage.find('items', {
              sort: { createdAt: -1, _id: -1 },
              skip: skipOf(q),
              limit: q.pageSize,
              ...(search ? { search } : {}),
            }),
            ctx.storage.count('items', search ? { search } : {}),
          ]);
          return { body: toPage(docs.map(toView), total, q) };
        },
      });

      ctx.registerRoute({
        method: 'POST',
        path: '/notes',
        handler: async (req): Promise<PluginResponse> => {
          const parsed = createNoteSchema.safeParse(req.body);
          if (!parsed.success) {
            throw new PlatformError(ErrorCode.ValidationError, 'Invalid note', {
              details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
            });
          }
          const note: NoteView = {
            id: crypto.randomUUID(),
            title: parsed.data.title,
            body: parsed.data.body,
            createdAt: new Date().toISOString(),
          };
          await ctx.storage.insertOne('items', {
            _id: note.id,
            title: note.title,
            body: note.body,
            createdAt: note.createdAt,
          });
          await publishCreated(ctx, note);
          return { status: 201, body: note };
        },
      });
    },
    async onDeactivate(): Promise<void> {
      // Routes and subscriptions are removed by the host.
    },
  };
}

/** The note is already saved; an event problem must never fail the request. */
async function publishCreated(ctx: PluginContext, note: NoteView): Promise<void> {
  try {
    await ctx.events.publish(EventName.NoteCreated, {
      noteId: note.id,
      title: note.title,
      body: note.body,
      at: note.createdAt,
    });
  } catch {
    ctx.logger.warn('note.created was not published', { noteId: note.id });
  }
}

export default createNotesPlugin();
