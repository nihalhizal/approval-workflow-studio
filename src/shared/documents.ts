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

const tagSchema = z
  .string()
  .check(z.trim(), z.toLowerCase(), z.minLength(1), z.maxLength(LIMITS.tagMax));

export const documentContentSchema = z.object({
  title: z.string().check(z.trim(), z.minLength(LIMITS.titleMin), z.maxLength(LIMITS.titleMax)),
  summary: z.string().check(z.trim(), z.maxLength(LIMITS.summaryMax)),
  body: z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.bodyMax)),
  category: z.enum(CATEGORIES),
  tags: z.pipe(
    z.array(tagSchema).check(z.maxLength(LIMITS.tagsMax)),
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
