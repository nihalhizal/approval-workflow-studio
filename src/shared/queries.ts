/**
 * Query-string formats of the list endpoints, shared so the client builds
 * exactly what the server parses.
 *
 *   /api/documents?status=draft,in_review&q=leave&category=policy&mine=true
 *                 &actionable=true&sort=title_asc&page=2&pageSize=20
 *   /api/audit?type=document.transitioned&actorId=u-ada&documentId=doc-0003&page=1
 */
import * as z from 'zod/mini';
import { DOCUMENT_SORTS, type ApiIssue } from './api.ts';
import { AUDIT_EVENT_TYPES } from './domain/audit.ts';
import { DOCUMENT_STATUSES } from './domain/model.ts';
import { CATEGORIES } from './documents.ts';

const flag = z.optional(z.enum(['true', 'false']));
const page = z._default(z.coerce.number().check(z.int(), z.minimum(1)), 1);
const statusList = z.pipe(
  z.transform((value: string) =>
    value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean),
  ),
  z.array(z.enum(DOCUMENT_STATUSES)),
);

export const DEFAULT_DOCUMENT_PAGE_SIZE = 20;
export const MAX_DOCUMENT_PAGE_SIZE = 100;

const documentListParamsSchema = z.object({
  status: z.optional(statusList),
  q: z.optional(z.string().check(z.trim(), z.maxLength(100))),
  category: z.optional(z.enum(CATEGORIES)),
  mine: flag,
  actionable: flag,
  sort: z._default(z.enum(DOCUMENT_SORTS), 'updated_desc'),
  page,
  pageSize: z._default(
    z.coerce.number().check(z.int(), z.minimum(1), z.maximum(MAX_DOCUMENT_PAGE_SIZE)),
    DEFAULT_DOCUMENT_PAGE_SIZE,
  ),
});

export interface DocumentListQuery {
  statuses: (typeof DOCUMENT_STATUSES)[number][];
  search: string;
  category: (typeof CATEGORIES)[number] | null;
  /** Only documents the actor wrote. */
  mine: boolean;
  /** Only documents on which the actor can perform a workflow action now. */
  actionable: boolean;
  sort: (typeof DOCUMENT_SORTS)[number];
  page: number;
  pageSize: number;
}

export const DEFAULT_AUDIT_PAGE_SIZE = 50;
export const MAX_AUDIT_PAGE_SIZE = 200;

const auditParamsSchema = z.object({
  type: z.optional(z.enum(AUDIT_EVENT_TYPES)),
  actorId: z.optional(z.string().check(z.maxLength(64))),
  documentId: z.optional(z.string().check(z.maxLength(64))),
  page,
  pageSize: z._default(
    z.coerce.number().check(z.int(), z.minimum(1), z.maximum(MAX_AUDIT_PAGE_SIZE)),
    DEFAULT_AUDIT_PAGE_SIZE,
  ),
});

export interface AuditQuery {
  type: (typeof AUDIT_EVENT_TYPES)[number] | null;
  actorId: string | null;
  documentId: string | null;
  page: number;
  pageSize: number;
}

export type ParseResult<T> = { success: true; query: T } | { success: false; issues: ApiIssue[] };

export function parseDocumentListParams(params: URLSearchParams): ParseResult<DocumentListQuery> {
  const result = documentListParamsSchema.safeParse(nonEmpty(params));
  if (!result.success) return { success: false, issues: toIssues(result.error.issues) };
  const { status, q, category, mine, actionable, sort, page, pageSize } = result.data;
  return {
    success: true,
    query: {
      statuses: status ?? [],
      search: q ?? '',
      category: category ?? null,
      mine: mine === 'true',
      actionable: actionable === 'true',
      sort,
      page,
      pageSize,
    },
  };
}

export function parseAuditParams(params: URLSearchParams): ParseResult<AuditQuery> {
  const result = auditParamsSchema.safeParse(nonEmpty(params));
  if (!result.success) return { success: false, issues: toIssues(result.error.issues) };
  const { type, actorId, documentId, page, pageSize } = result.data;
  return {
    success: true,
    query: {
      type: type ?? null,
      actorId: actorId ?? null,
      documentId: documentId ?? null,
      page,
      pageSize,
    },
  };
}

export function documentListSearchParams(query: Partial<DocumentListQuery>): URLSearchParams {
  const params = new URLSearchParams();
  if (query.statuses?.length) params.set('status', query.statuses.join(','));
  if (query.search) params.set('q', query.search);
  if (query.category) params.set('category', query.category);
  if (query.mine) params.set('mine', 'true');
  if (query.actionable) params.set('actionable', 'true');
  if (query.sort && query.sort !== 'updated_desc') params.set('sort', query.sort);
  if (query.page !== undefined && query.page !== 1) params.set('page', String(query.page));
  if (query.pageSize !== undefined && query.pageSize !== DEFAULT_DOCUMENT_PAGE_SIZE) {
    params.set('pageSize', String(query.pageSize));
  }
  return params;
}

export function auditSearchParams(query: Partial<AuditQuery>): URLSearchParams {
  const params = new URLSearchParams();
  if (query.type) params.set('type', query.type);
  if (query.actorId) params.set('actorId', query.actorId);
  if (query.documentId) params.set('documentId', query.documentId);
  if (query.page !== undefined && query.page !== 1) params.set('page', String(query.page));
  if (query.pageSize !== undefined && query.pageSize !== DEFAULT_AUDIT_PAGE_SIZE) {
    params.set('pageSize', String(query.pageSize));
  }
  return params;
}

/** Empty values mean "not set": `?q=` is the same as no `q`. Later duplicates win. */
function nonEmpty(params: URLSearchParams): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, value] of params) if (value.trim() !== '') record[key] = value;
  return record;
}

export function toIssues(issues: readonly { path: PropertyKey[]; message: string }[]): ApiIssue[] {
  return issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}
