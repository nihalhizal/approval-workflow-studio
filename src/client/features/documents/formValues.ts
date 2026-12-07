import type { Category, DocumentContent, DocumentContentInput } from '@shared/documents';

/** What the inputs hold. Tags are typed as one comma-separated text. */
export interface FormValues {
  title: string;
  summary: string;
  body: string;
  category: Category | '';
  tags: string;
}

export type Field = keyof FormValues;
export type FieldErrors = Partial<Record<Field, string>>;

/** Fields in page order: the first invalid one gets focus. */
export const FIELDS: readonly Field[] = ['title', 'category', 'summary', 'body', 'tags'];

export const EMPTY_VALUES: FormValues = {
  title: '',
  summary: '',
  body: '',
  category: '',
  tags: '',
};

export function valuesFrom(content: DocumentContent): FormValues {
  return {
    title: content.title,
    summary: content.summary,
    body: content.body,
    category: content.category,
    tags: content.tags.join(', '),
  };
}

export function toInput(values: FormValues): DocumentContentInput {
  return {
    title: values.title,
    summary: values.summary,
    body: values.body,
    // An unchosen category fails validation with its own message.
    category: values.category as Category,
    tags: values.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
  };
}

function isField(name: string): name is Field {
  return (FIELDS as readonly string[]).includes(name);
}

/** The first message per field, from the shared schema's or the API's issues. */
export function fieldErrors(issues: readonly { path: string; message: string }[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const field = issue.path.split('.')[0] ?? '';
    if (isField(field)) errors[field] ??= issue.message;
  }
  return errors;
}

export function sameValues(a: FormValues, b: FormValues): boolean {
  return FIELDS.every((field) => a[field] === b[field]);
}
