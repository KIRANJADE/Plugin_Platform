import { z } from 'zod';
import { Limits } from './constants.js';

export const noteCreatedPayloadSchema = z
  .object({
    noteId: z.string().min(1).max(64),
    title: z.string().min(1).max(Limits.noteTitleMax),
    /** Optional so events stored before the body was added still validate. */
    body: z.string().max(Limits.noteBodyMax).optional(),
    at: z.string().datetime(),
  })
  .strict();

export type NoteCreatedPayload = z.infer<typeof noteCreatedPayloadSchema>;

/** Same shape as note.created: the note as it is after the change (or as it was, for a delete). */
export const noteUpdatedPayloadSchema = noteCreatedPayloadSchema;
export const noteDeletedPayloadSchema = noteCreatedPayloadSchema;

import { EventName } from './constants.js';

/** Known event payload schemas. The bus validates payloads for these names. */
export const eventSchemas: Readonly<Record<string, z.ZodType>> = {
  [EventName.NoteCreated]: noteCreatedPayloadSchema,
  [EventName.NoteUpdated]: noteUpdatedPayloadSchema,
  [EventName.NoteDeleted]: noteDeletedPayloadSchema,
};
