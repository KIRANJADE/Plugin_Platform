import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Limits } from '@platform/plugin-sdk';
import { noteFormSchema } from './schema';
import type { NoteFormValues } from './schema';
import { messageOf } from './useNotes';

interface Props {
  onCreate: (values: NoteFormValues) => Promise<void>;
  onCancel: () => void;
}

export function NoteForm({ onCreate, onCancel }: Props): React.JSX.Element {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NoteFormValues>({ resolver: zodResolver(noteFormSchema), defaultValues: { title: '', body: '' } });

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await onCreate(values);
      reset();
    } catch (error) {
      setServerError(messageOf(error));
    }
  });

  return (
    <form className="note-form" onSubmit={submit} noValidate aria-label="Create note">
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
