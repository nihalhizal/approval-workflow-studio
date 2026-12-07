import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type SubmitEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { Link, useBlocker, type BlockerFunction } from 'react-router';
import {
  CATEGORIES,
  LIMITS,
  documentContentSchema,
  type DocumentContentInput,
} from '@shared/documents';
import { Button } from '@client/components/ui/Button';
import { buttonClasses } from '@client/components/ui/buttonClasses';
import { ConfirmDialog } from '@client/components/ui/ConfirmDialog';
import { fieldClasses, labelClasses } from '@client/components/ui/fieldClasses';
import { AlertIcon } from '@client/components/ui/icons';
import { ApiError, errorMessage } from '@client/lib/api';
import { cn } from '@client/lib/cn';
import { CATEGORY_LABELS } from '@client/lib/labels';
import {
  FIELDS,
  fieldErrors,
  sameValues,
  toInput,
  type Field,
  type FieldErrors,
  type FormValues,
} from './formValues';

export interface SaveRequest {
  input: DocumentContentInput;
  /** For edits: the version the change is based on. */
  expectedVersion: number | undefined;
}

export function DocumentForm({
  initial,
  version,
  submitLabel,
  cancelTo,
  onSave,
  onSaved,
  onLoadLatest,
}: {
  initial: FormValues;
  /** The document version being edited; absent when creating. */
  version?: number;
  submitLabel: string;
  cancelTo: string;
  /** Sends the request and resolves with the saved document's id; rejects with an `ApiError`. */
  onSave: (request: SaveRequest) => Promise<string>;
  /** Called after a successful save, once leaving the page is allowed. */
  onSaved: (documentId: string) => void;
  /** Edits only: discard this form and start again from the latest version. */
  onLoadLatest?: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [conflict, setConflict] = useState<{ currentVersion: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const leaving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const dirty = !sameValues(values, initial);
  useUnsavedChangesWarning(dirty);
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
    [dirty],
  );
  const blocker = useBlocker(shouldBlock);

  const set = (field: Field) => (value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    // An error stays until the field changes; then it is checked again on submit.
    if (errors[field]) setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const showErrors = (next: FieldErrors) => {
    flushSync(() => {
      setErrors(next);
    });
    const first = FIELDS.find((field) => next[field]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const save = async (expectedVersion: number | undefined) => {
    setFormError(null);
    setConflict(null);
    const parsed = documentContentSchema.safeParse(toInput(values));
    if (!parsed.success) {
      showErrors(
        fieldErrors(
          parsed.error.issues.map((issue) => ({
            path: issue.path.map(String).join('.'),
            message: issue.message,
          })),
        ),
      );
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      // The raw input goes to the server, which validates and normalizes it again.
      const documentId = await onSave({ input: toInput(values), expectedVersion });
      leaving.current = true;
      onSaved(documentId);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'VALIDATION_FAILED') {
        const next = fieldErrors(error.issues);
        if (Object.keys(next).length > 0) {
          showErrors(next);
          return;
        }
      }
      if (
        error instanceof ApiError &&
        error.code === 'VERSION_CONFLICT' &&
        error.currentVersion !== undefined
      ) {
        setConflict({ currentVersion: error.currentVersion });
        return;
      }
      setFormError(error);
    } finally {
      setSaving(false);
    }
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save(version);
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="max-w-3xl space-y-6">
      {conflict && (
        <ConflictNotice
          currentVersion={conflict.currentVersion}
          saving={saving}
          onOverwrite={() => void save(conflict.currentVersion)}
          onLoadLatest={onLoadLatest}
        />
      )}
      {formError !== null && (
        <div
          role="alert"
          className="border-danger/30 bg-danger-soft flex gap-3 rounded-lg border p-4 text-sm"
        >
          <AlertIcon className="text-danger mt-0.5 shrink-0" />
          <div>
            <p className="text-danger font-semibold">Your changes were not saved</p>
            <p className="mt-1">{errorMessage(formError)}</p>
          </div>
        </div>
      )}

      <TextField
        name="title"
        label="Title"
        value={values.title}
        onChange={set('title')}
        error={errors.title}
        maxLength={LIMITS.titleMax}
        required
      />

      <FieldShell name="category" label="Category" error={errors.category} required>
        {(props) => (
          <select
            {...props}
            value={values.category}
            onChange={(event) => {
              set('category')(event.target.value);
            }}
            className={cn(fieldClasses(Boolean(errors.category)), 'h-10 sm:max-w-xs')}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        )}
      </FieldShell>

      <TextField
        name="summary"
        label="Summary"
        hint="One or two sentences shown in lists. Optional."
        value={values.summary}
        onChange={set('summary')}
        error={errors.summary}
        maxLength={LIMITS.summaryMax}
        multiline
        rows={2}
      />

      <TextField
        name="body"
        label="Text"
        hint="Plain text. Leave an empty line between paragraphs."
        value={values.body}
        onChange={set('body')}
        error={errors.body}
        maxLength={LIMITS.bodyMax}
        multiline
        rows={12}
        required
      />

      <TextField
        name="tags"
        label="Tags"
        hint={`Separate tags with commas, for example: security, onboarding. Up to ${LIMITS.tagsMax}. Optional.`}
        value={values.tags}
        onChange={set('tags')}
        error={errors.tags}
      />

      <div className="border-border flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-end">
        <Link to={cancelTo} className={buttonClasses('secondary')}>
          Cancel
        </Link>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
        title="Leave without saving?"
        description="Your changes to this document have not been saved and will be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => {
          blocker.proceed?.();
        }}
      />
    </form>
  );
}

function ConflictNotice({
  currentVersion,
  saving,
  onOverwrite,
  onLoadLatest,
}: {
  currentVersion: number;
  saving: boolean;
  onOverwrite: () => void;
  onLoadLatest: (() => void) | undefined;
}) {
  return (
    <div role="alert" className="border-warning/40 bg-warning-soft rounded-lg border p-4 text-sm">
      <p className="text-ink font-semibold">Someone else changed this document</p>
      <p className="mt-1">
        It is now at version {currentVersion}, so your changes were not saved. They are still in the
        form below. You can save them over the other changes, or discard them and start from the
        latest version.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="danger" disabled={saving} onClick={onOverwrite}>
          Save mine over theirs
        </Button>
        {onLoadLatest && (
          <Button size="sm" disabled={saving} onClick={onLoadLatest}>
            Discard mine and load the latest
          </Button>
        )}
      </div>
    </div>
  );
}

/** Warns before closing the tab or reloading while there are unsaved changes. */
function useUnsavedChangesWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
}

interface ControlProps {
  id: string;
  name: string;
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
  'aria-required': boolean | undefined;
}

/** Label, hint, error and counter around one control, with the ARIA wiring between them. */
function FieldShell({
  name,
  label,
  hint,
  error,
  required = false,
  counter,
  children,
}: {
  name: Field;
  label: string;
  hint?: string;
  error: string | undefined;
  required?: boolean;
  counter?: ReactNode;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className={labelClasses}>
          {label}
          {required && (
            <span className="text-ink-muted font-normal">
              {' '}
              <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </span>
          )}
        </label>
        {counter}
      </div>
      {hint && (
        <p id={hintId} className="text-ink-muted mt-0.5 text-sm">
          {hint}
        </p>
      )}
      <div className="mt-1.5">
        {children({
          id,
          name,
          'aria-invalid': Boolean(error),
          'aria-describedby': describedBy || undefined,
          'aria-required': required || undefined,
        })}
      </div>
      {error && (
        <p id={errorId} className="text-danger mt-1.5 flex items-center gap-1.5 text-sm">
          <AlertIcon className="shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

function TextField({
  name,
  label,
  hint,
  value,
  onChange,
  error,
  maxLength,
  required,
  multiline = false,
  rows,
}: {
  name: Field;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
  maxLength?: number;
  required?: boolean;
  multiline?: boolean;
  rows?: number;
}) {
  const counter =
    maxLength === undefined ? undefined : (
      // Not a live region: announcing every keystroke would be noise.
      <span className="text-ink-muted text-xs tabular-nums">
        {value.length.toLocaleString('en')} / {maxLength.toLocaleString('en')}
      </span>
    );
  return (
    <FieldShell
      name={name}
      label={label}
      error={error}
      counter={counter}
      {...(hint === undefined ? {} : { hint })}
      {...(required === undefined ? {} : { required })}
    >
      {(props) =>
        multiline ? (
          <textarea
            {...props}
            value={value}
            rows={rows}
            maxLength={maxLength}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            className={cn(fieldClasses(Boolean(error)), 'resize-y py-2 leading-relaxed')}
          />
        ) : (
          <input
            {...props}
            type="text"
            value={value}
            maxLength={maxLength}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            className={cn(fieldClasses(Boolean(error)), 'h-10')}
          />
        )
      }
    </FieldShell>
  );
}
