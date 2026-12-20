import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Limits } from '@platform/plugin-sdk';
import { noteFormSchema } from './schema';
import type { NoteFormValues } from './schema';
import { messageOf } from './useNotes';

interface Props {
  /** Saves the note: creates a new one, or updates the one being edited. */
  onSave: (values: NoteFormValues) => Promise<void>;
  onCancel: () => void;
  initial?: NoteFormValues;
}

export function NoteForm({ onSave, onCancel, initial }: Props): React.JSX.Element {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NoteFormValues>({
    resolver: zodResolver(noteFormSchema),
    defaultValues: initial ?? { title: '', body: '' },
  });

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await onSave(values);
      reset();
    } catch (error) {
      setServerError(messageOf(error));
    }
  });

  return (
    <form className="note-form" onSubmit={submit} noValidate aria-label={initial ? 'Edit note' : 'Create note'}>
      <label htmlFor="note-title">Title</label>
      <input id="note-title" maxLength={Limits.noteTitleMax} aria-invalid={!!errors.title} {...register('title')} />
      {errors.title && (
        <p role="alert" className="field-error">
          {errors.title.message}
        </p>
      )}

      <label htmlFor="note-body">Body</label>
      <textarea
        id="note-body"
        rows={3}
        maxLength={Limits.noteBodyMax}
        aria-invalid={!!errors.body}
        {...register('body')}
      />
      {errors.body && (
        <p role="alert" className="field-error">
          {errors.body.message}
        </p>
      )}

      {serverError && (
        <p role="alert" className="field-error">
          {serverError}
        </p>
      )}
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </form>
  );
}
