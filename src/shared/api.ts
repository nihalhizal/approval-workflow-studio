/**
 * HTTP contract shared by the API server and the browser client.
 * Both sides import these types, so a change here is a compile error on both.
 */
import type { AuditEvent, AuditEventType, ChainVerification } from './domain/audit.ts';
import type { DocumentStatus, Role } from './domain/model.ts';
import type { DenialReason } from './domain/policy.ts';
import type { Category, Comment, DocumentRecord, Revision, User } from './documents.ts';

export const API_ROUTES = {
  health: '/api/health',
  session: '/api/session',
  users: '/api/users',
  userRoles: (id: string) => `/api/users/${encodeURIComponent(id)}/roles`,
  documents: '/api/documents',
  document: (id: string) => `/api/documents/${encodeURIComponent(id)}`,
  transitions: (id: string) => `/api/documents/${encodeURIComponent(id)}/transitions`,
  revisions: (id: string) => `/api/documents/${encodeURIComponent(id)}/revisions`,
  comments: (id: string) => `/api/documents/${encodeURIComponent(id)}/comments`,
  activity: (id: string) => `/api/documents/${encodeURIComponent(id)}/activity`,
  audit: '/api/audit',
  auditChain: '/api/audit/chain',
  auditVerify: '/api/audit/verify',
  workspaceReset: '/api/workspace/reset',
} as const;

/**
 * The demo identifies the acting user by this header. The server reads the
 * user's roles from its own store, never from the request. This is a demo
 * persona switch, not authentication.
 */
export const USER_HEADER = 'X-Demo-User';

export interface HealthResponse {
  status: 'ok';
}

export interface SessionResponse {
  workspaceId: string;
  /** When the workspace and its data will be discarded if left unused. */
  expiresAt: string;
  users: User[];
  defaultUserId: string;
}

export interface UserListResponse {
  items: User[];
}

export interface UserResponse {
  user: User;
}

export interface DocumentSummary {
  id: string;
  title: string;
  summary: string;
  category: Category;
  tags: readonly string[];
  status: DocumentStatus;
  authorId: string;
  version: number;
  revision: number;
  updatedAt: string;
  publishedAt: string | null;
}

export const DOCUMENT_SORTS = ['updated_desc', 'updated_asc', 'title_asc', 'title_desc'] as const;
export type DocumentSort = (typeof DOCUMENT_SORTS)[number];

export interface DocumentListResponse {
  items: DocumentSummary[];
  total: number;
  page: number;
  pageSize: number;
  /** Visible documents per status, ignoring the status filter: for tabs and counters. */
  statusCounts: Record<DocumentStatus, number>;
}

export interface DocumentResponse {
  document: DocumentRecord;
}

export interface RevisionListResponse {
  items: Revision[];
}

export interface CommentListResponse {
  items: Comment[];
}

export interface CommentResponse {
  comment: Comment;
}

export interface ActivityResponse {
  items: AuditEvent[];
}

export interface AuditListResponse {
  items: AuditEvent[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditChainResponse {
  items: AuditEvent[];
}

export type AuditVerifyResponse = ChainVerification;

export type AuditTypeFilter = AuditEventType;

export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'VERSION_CONFLICT'
  | 'COMMENT_REQUIRED'
  | 'LAST_ADMIN'
  | 'LIMIT_REACHED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'BUSY'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface ApiIssue {
  /** Dotted path of the invalid field, e.g. `tags.2`; empty for the whole body. */
  path: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    issues?: ApiIssue[];
    /** For `FORBIDDEN`: why the policy refused. */
    reason?: DenialReason;
    /** For `FORBIDDEN` with reason `missing_role`: the role that would allow it. */
    requiredRole?: Role;
    /** For `VERSION_CONFLICT`: the version the server has now. */
    currentVersion?: number;
  };
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const { error } = value;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}
