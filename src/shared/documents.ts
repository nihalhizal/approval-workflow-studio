/**
 * Document, revision, comment and user shapes, and the request schemas that
 * validate them. Shared by the API (which enforces them) and the client
 * (which validates forms with the same rules before sending).
 */
import * as z from 'zod/mini';
import { ROLES, type Role, type WorkflowDocument } from './domain/model.ts';

export const CATEGORIES = ['policy', 'procedure', 'guideline', 'announcement'] as const;
export type Category = (typeof CATEGORIES)[number];

export const LIMITS = {
  titleMin: 3,
  titleMax: 120,
  summaryMax: 280,
  bodyMax: 20_000,
  tagsMax: 5,
  tagMax: 24,
  commentMax: 2_000,
} as const;

export interface User {
  readonly id: string;
  readonly name: string;
  /** Job title, for display only. */
  readonly title: string;
  readonly roles: readonly Role[];
}

export interface DocumentContent {
  readonly title: string;
  readonly summary: string;
  readonly body: string;
  readonly category: Category;
  readonly tags: readonly string[];
}

export interface DocumentRecord extends WorkflowDocument, DocumentContent {
  /** Content revision number, starting at 1; status changes do not create revisions. */
  readonly revision: number;
  readonly createdAt: string;
}

export interface Revision extends DocumentContent {
  readonly documentId: string;
  readonly revision: number;
  readonly authorId: string;
  readonly createdAt: string;
}

export interface Comment {
  readonly id: string;
  readonly documentId: string;
  readonly authorId: string;
  readonly body: string;
  readonly createdAt: string;
}

// Messages are written for people: the form shows them next to the field and
// the API returns them in `issues`, so both say the same thing.
const tagSchema = z
  .string()
  .check(
    z.trim(),
    z.toLowerCase(),
    z.minLength(1, 'Tags cannot be empty.'),
    z.maxLength(LIMITS.tagMax, `Each tag can be at most ${LIMITS.tagMax} characters.`),
  );

export const documentContentSchema = z.object({
  title: z
    .string('Enter a title.')
    .check(
      z.trim(),
      z.minLength(LIMITS.titleMin, `Enter a title of at least ${LIMITS.titleMin} characters.`),
      z.maxLength(LIMITS.titleMax, `Keep the title to ${LIMITS.titleMax} characters or fewer.`),
    ),
  summary: z
    .string('Enter a summary.')
    .check(
      z.trim(),
      z.maxLength(
        LIMITS.summaryMax,
        `Keep the summary to ${LIMITS.summaryMax} characters or fewer.`,
      ),
    ),
  body: z
    .string('Enter the document text.')
    .check(
      z.trim(),
      z.minLength(1, 'Enter the document text.'),
      z.maxLength(
        LIMITS.bodyMax,
        `Keep the text to ${LIMITS.bodyMax.toLocaleString('en')} characters or fewer.`,
      ),
    ),
  category: z.enum(CATEGORIES, 'Choose a category.'),
  tags: z.pipe(
    z
      .array(tagSchema, 'Tags must be a list.')
      .check(z.maxLength(LIMITS.tagsMax, `Use at most ${LIMITS.tagsMax} tags.`)),
    // Duplicates after normalization collapse to one tag.
    z.transform((tags: string[]) => [...new Set(tags)]),
  ),
});
export type DocumentContentInput = z.input<typeof documentContentSchema>;

export const updateDocumentSchema = z.extend(documentContentSchema, {
  expectedVersion: z.int().check(z.minimum(1)),
});
export type UpdateDocumentInput = z.input<typeof updateDocumentSchema>;

export const commentSchema = z.object({
  body: z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.commentMax)),
});

export const transitionSchema = z.object({
  action: z.string(),
  expectedVersion: z.int().check(z.minimum(1)),
  comment: z.optional(z.string().check(z.maxLength(LIMITS.commentMax))),
});

export const roleChangeSchema = z.object({
  roles: z.pipe(
    z.array(z.enum(ROLES)).check(z.maxLength(ROLES.length)),
    z.transform((roles: Role[]) => ROLES.filter((role) => roles.includes(role))),
  ),
});
