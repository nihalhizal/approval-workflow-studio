import { describe, expect, it } from 'vitest';
import { documentContentSchema } from '@shared/documents';
import { EMPTY_VALUES, fieldErrors, sameValues, toInput, valuesFrom } from './formValues';

describe('document form values', () => {
  it('turns comma-separated tags into a list, dropping empty entries', () => {
    const input = toInput({ ...EMPTY_VALUES, tags: ' security, ,Onboarding ,' });
    expect(input.tags).toEqual(['security', 'Onboarding']);
  });

  it('round-trips a document through the form', () => {
    const content = {
      title: 'Remote Work Policy',
      summary: 'Who can work remotely.',
      body: 'Text.',
      category: 'policy' as const,
      tags: ['remote', 'hr'],
    };
    expect(toInput(valuesFrom(content))).toEqual(content);
  });

  it('keeps the first message per field and maps nested paths to their field', () => {
    expect(
      fieldErrors([
        { path: 'title', message: 'Too short' },
        { path: 'title', message: 'Second message' },
        { path: 'tags.2', message: 'Tag too long' },
        { path: 'unknown', message: 'Ignored' },
        { path: '', message: 'Ignored too' },
      ]),
    ).toEqual({ title: 'Too short', tags: 'Tag too long' });
  });

  it('reports every missing required field with a readable message', () => {
    const result = documentContentSchema.safeParse(toInput(EMPTY_VALUES));
    expect(result.success).toBe(false);
    const errors = fieldErrors(
      (result.error?.issues ?? []).map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    );
    expect(errors).toEqual({
      title: 'Enter a title of at least 3 characters.',
      category: 'Choose a category.',
      body: 'Enter the document text.',
    });
  });

  it('compares values field by field', () => {
    expect(sameValues(EMPTY_VALUES, { ...EMPTY_VALUES })).toBe(true);
    expect(sameValues(EMPTY_VALUES, { ...EMPTY_VALUES, body: 'x' })).toBe(false);
  });
});
