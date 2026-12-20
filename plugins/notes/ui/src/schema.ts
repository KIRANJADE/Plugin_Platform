import { z } from 'zod';
import { Limits } from '@platform/plugin-sdk';

export const noteFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(Limits.noteTitleMax, `Max ${Limits.noteTitleMax} characters`),
  body: z.string().trim().min(1, 'Body is required').max(Limits.noteBodyMax, `Max ${Limits.noteBodyMax} characters`),
});

export type NoteFormValues = z.infer<typeof noteFormSchema>;
