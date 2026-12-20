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
        docs: { summary: 'List notes, newest first (paged, searchable)', query: ['page', 'pageSize', 'search'] },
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
        docs: { summary: 'Create a note', body: { title: 'Shopping', body: 'Milk and eggs' } },
        handler: async (req): Promise<PluginResponse> => {
          const input = parseNote(req.body);
          const note: NoteView = {
            id: crypto.randomUUID(),
            title: input.title,
            body: input.body,
            createdAt: new Date().toISOString(),
          };
          await ctx.storage.insertOne('items', {
            _id: note.id,
            title: note.title,
            body: note.body,
            createdAt: note.createdAt,
          });
          await publish(ctx, EventName.NoteCreated, note, note.createdAt);
          return { status: 201, body: note };
        },
      });

      ctx.registerRoute({
        method: 'GET',
        path: '/notes/:id',
        docs: { summary: 'Get one note' },
        handler: async (req): Promise<PluginResponse> => {
          const doc = await ctx.storage.findOne('items', req.params['id'] ?? '');
          if (!doc) throw notFound();
          return { body: toView(doc) };
        },
      });

      ctx.registerRoute({
        method: 'PUT',
        path: '/notes/:id',
        docs: { summary: 'Edit a note', body: { title: 'Shopping list', body: 'Milk, eggs and bread' } },
        handler: async (req): Promise<PluginResponse> => {
          const id = req.params['id'] ?? '';
          const input = parseNote(req.body);
          const existing = await ctx.storage.findOne('items', id);
          if (!existing) throw notFound();
          await ctx.storage.updateOne('items', id, { title: input.title, body: input.body });
          const note = { ...toView(existing), title: input.title, body: input.body };
          await publish(ctx, EventName.NoteUpdated, note, new Date().toISOString());
          return { body: note };
        },
      });

      ctx.registerRoute({
        method: 'DELETE',
        path: '/notes/:id',
        docs: { summary: 'Delete a note' },
        handler: async (req): Promise<PluginResponse> => {
          const id = req.params['id'] ?? '';
          const existing = await ctx.storage.findOne('items', id);
          if (!existing) throw notFound();
          await ctx.storage.deleteOne('items', id);
          await publish(ctx, EventName.NoteDeleted, toView(existing), new Date().toISOString());
          return { body: { deleted: true, id } };
        },
      });
    },
    async onDeactivate(): Promise<void> {
      // Routes and subscriptions are removed by the host.
    },
  };
}

function parseNote(body: unknown): { title: string; body: string } {
  const parsed = createNoteSchema.safeParse(body);
  if (!parsed.success) {
    throw new PlatformError(ErrorCode.ValidationError, 'Invalid note', {
      details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    });
  }
  return parsed.data;
}

const notFound = (): PlatformError => new PlatformError(ErrorCode.NotFound, 'Note not found');

/** The change is already saved; an event problem must never fail the request. */
async function publish(ctx: PluginContext, event: string, note: NoteView, at: string): Promise<void> {
  try {
    await ctx.events.publish(event, { noteId: note.id, title: note.title, body: note.body, at });
  } catch {
    ctx.logger.warn(`${event} was not published`, { noteId: note.id });
  }
}

export default createNotesPlugin();
