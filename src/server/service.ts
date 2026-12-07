/**
 * Use cases of the workflow, on top of a workspace repository.
 *
 * Every method takes the acting user, checks the shared policy, and performs
 * its writes — including the audit event — in one transaction. Methods return
 * typed results; the HTTP layer maps them to status codes.
 *
 * Documents the actor may not see are reported as `not_found`, not
 * `forbidden`, so the API does not reveal that someone else's draft exists.
 */
import type { DocumentListResponse, DocumentSummary } from '../shared/api.ts';
import {
  auditDocumentId,
  createAuditEvent,
  verifyAuditChain,
  type AuditEvent,
  type AuditPayload,
  type ChainVerification,
} from '../shared/domain/audit.ts';
import {
  DOCUMENT_STATUSES,
  isTransitionAction,
  transitionsFrom,
  type DocumentStatus,
  type Role,
} from '../shared/domain/model.ts';
import {
  can,
  decide,
  decideCapability,
  validateRoleChange,
  forbidden,
  type Capability,
  type Forbidden,
} from '../shared/domain/policy.ts';
import { applyTransition, type Result } from '../shared/domain/workflow.ts';
import type {
  Comment,
  DocumentContent,
  DocumentRecord,
  Revision,
  User,
} from '../shared/documents.ts';
import type { AuditQuery, DocumentListQuery } from '../shared/queries.ts';
import type { WorkspaceRepository, WorkspaceWriter } from './repository/types.ts';

/** Per-workspace limits, so a public demo cannot grow without bound. */
export const WORKSPACE_LIMITS = {
  documents: 200,
  commentsPerDocument: 100,
} as const;

export type ServiceError =
  | { readonly code: 'not_found' }
  | Forbidden
  | { readonly code: 'version_conflict'; readonly currentVersion: number }
  | { readonly code: 'comment_required' }
  | { readonly code: 'invalid_action' }
  | { readonly code: 'last_admin' }
  | { readonly code: 'limit_reached'; readonly message: string };

export type ServiceResult<T> = Result<T, ServiceError>;

export interface AuditPage {
  items: AuditEvent[];
  total: number;
  page: number;
  pageSize: number;
}

const ok = <T>(value: T): ServiceResult<T> => ({ ok: true, value });
const fail = (error: ServiceError): { ok: false; error: ServiceError } => ({ ok: false, error });
const NOT_FOUND = fail({ code: 'not_found' });

export interface ServiceOptions {
  /** The current time as an ISO-8601 string; injectable for tests and seeding. */
  clock?: () => string;
}

export class WorkflowService {
  readonly #repo: WorkspaceRepository;
  readonly #clock: () => string;

  constructor(repository: WorkspaceRepository, { clock }: ServiceOptions = {}) {
    this.#repo = repository;
    this.#clock = clock ?? (() => new Date().toISOString());
  }

  // ── Users ──────────────────────────────────────────────────────────────

  listUsers(): Promise<User[]> {
    return this.#repo.listUsers();
  }

  getUser(id: string): Promise<User | undefined> {
    return this.#repo.getUser(id);
  }

  async changeRoles(actor: User, userId: string, roles: Role[]): Promise<ServiceResult<User>> {
    const denied = this.#checkCapability(actor, 'manage_roles');
    if (denied) return denied;

    return this.#repo.transaction(async (tx) => {
      const target = await tx.getUser(userId);
      if (!target) return NOT_FOUND;
      if (sameItems(target.roles, roles)) return ok(target);
      if (validateRoleChange(await tx.listUsers(), userId, roles) === 'last_admin') {
        return fail({ code: 'last_admin' });
      }

      const updated: User = { ...target, roles };
      await tx.saveUser(updated);
      await this.#audit(tx, actor, {
        type: 'user.roles_changed',
        userId,
        from: target.roles,
        to: roles,
      });
      return ok(updated);
    });
  }

  // ── Documents ──────────────────────────────────────────────────────────

  async listDocuments(actor: User, query: DocumentListQuery): Promise<DocumentListResponse> {
    const visible = (await this.#repo.listDocuments()).filter((doc) => can(actor, 'view', doc));
    const search = query.search.toLocaleLowerCase('en');

    const matchesAllButStatus = visible.filter(
      (doc) =>
        (query.category === null || doc.category === query.category) &&
        (!query.mine || doc.authorId === actor.id) &&
        (!query.actionable || transitionsFrom(doc.status).some((a) => can(actor, a, doc))) &&
        (search === '' || matchesSearch(doc, search)),
    );

    const statusCounts = Object.fromEntries(DOCUMENT_STATUSES.map((s) => [s, 0])) as Record<
      DocumentStatus,
      number
    >;
    for (const doc of matchesAllButStatus) statusCounts[doc.status] += 1;

    const filtered =
      query.statuses.length === 0
        ? matchesAllButStatus
        : matchesAllButStatus.filter((doc) => query.statuses.includes(doc.status));
    const sorted = filtered.toSorted(DOCUMENT_COMPARATORS[query.sort]);
    const start = (query.page - 1) * query.pageSize;

    return {
      items: sorted.slice(start, start + query.pageSize).map(toSummary),
      total: sorted.length,
      page: query.page,
      pageSize: query.pageSize,
      statusCounts,
    };
  }

  async getDocument(actor: User, id: string): Promise<ServiceResult<DocumentRecord>> {
    const doc = await this.#repo.getDocument(id);
    return doc && can(actor, 'view', doc) ? ok(doc) : NOT_FOUND;
  }

  async createDocument(
    actor: User,
    content: DocumentContent,
  ): Promise<ServiceResult<DocumentRecord>> {
    const denied = this.#checkCapability(actor, 'create_document');
    if (denied) return denied;

    return this.#repo.transaction(async (tx) => {
      if ((await tx.listDocuments()).length >= WORKSPACE_LIMITS.documents) {
        return fail({
          code: 'limit_reached',
          message: `A workspace holds at most ${WORKSPACE_LIMITS.documents} documents. Reset the demo to start over.`,
        });
      }
      const now = this.#clock();
      const doc: DocumentRecord = {
        ...content,
        id: await tx.nextId('doc'),
        authorId: actor.id,
        status: 'draft',
        version: 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };
      await tx.saveDocument(doc);
      await tx.addRevision(toRevision(doc, actor.id, now));
      await this.#audit(tx, actor, {
        type: 'document.created',
        documentId: doc.id,
        title: doc.title,
      });
      return ok(doc);
    });
  }

  updateDocument(
    actor: User,
    id: string,
    expectedVersion: number,
    content: DocumentContent,
  ): Promise<ServiceResult<DocumentRecord>> {
    return this.#repo.transaction(async (tx) => {
      const doc = await tx.getDocument(id);
      if (!doc || !can(actor, 'view', doc)) return NOT_FOUND;
      if (doc.version !== expectedVersion) {
        return fail({ code: 'version_conflict', currentVersion: doc.version });
      }
      const decision = decide(actor, 'edit', doc);
      if (!decision.allowed) return fail(forbidden(decision));
      // Saving unchanged content is not a change: no new revision, version or audit event.
      if (sameContent(doc, content)) return ok(doc);

      const now = this.#clock();
      const updated: DocumentRecord = {
        ...doc,
        ...content,
        version: doc.version + 1,
        revision: doc.revision + 1,
        updatedAt: now,
      };
      await tx.saveDocument(updated);
      await tx.addRevision(toRevision(updated, actor.id, now));
      await this.#audit(tx, actor, {
        type: 'document.updated',
        documentId: id,
        revision: updated.revision,
      });
      return ok(updated);
    });
  }

  transition(
    actor: User,
    id: string,
    request: { action: string; expectedVersion: number; comment?: string | undefined },
  ): Promise<ServiceResult<DocumentRecord>> {
    const { action } = request;
    if (!isTransitionAction(action)) return Promise.resolve(fail({ code: 'invalid_action' }));

    return this.#repo.transaction(async (tx) => {
      const doc = await tx.getDocument(id);
      if (!doc || !can(actor, 'view', doc)) return NOT_FOUND;

      const result = applyTransition(doc, actor, { ...request, action }, this.#clock());
      if (!result.ok) return fail(result.error);

      await tx.saveDocument(result.value.document);
      await this.#audit(tx, actor, result.value.audit);
      return ok(result.value.document);
    });
  }

  async listRevisions(actor: User, id: string): Promise<ServiceResult<Revision[]>> {
    const doc = await this.getDocument(actor, id);
    return doc.ok ? ok(await this.#repo.listRevisions(id)) : doc;
  }

  async listComments(actor: User, id: string): Promise<ServiceResult<Comment[]>> {
    const doc = await this.getDocument(actor, id);
    return doc.ok ? ok(await this.#repo.listComments(id)) : doc;
  }

  /** The audit events of one document: its timeline. */
  async listActivity(actor: User, id: string): Promise<ServiceResult<AuditEvent[]>> {
    const doc = await this.getDocument(actor, id);
    if (!doc.ok) return doc;
    const events = await this.#repo.listAudit();
    return ok(events.filter((event) => auditDocumentId(event.payload) === id));
  }

  addComment(actor: User, id: string, body: string): Promise<ServiceResult<Comment>> {
    return this.#repo.transaction(async (tx) => {
      const doc = await tx.getDocument(id);
      if (!doc || !can(actor, 'view', doc)) return NOT_FOUND;
      const decision = decide(actor, 'comment', doc);
      if (!decision.allowed) return fail(forbidden(decision));
      if ((await tx.countComments(id)) >= WORKSPACE_LIMITS.commentsPerDocument) {
        return fail({
          code: 'limit_reached',
          message: `A document holds at most ${WORKSPACE_LIMITS.commentsPerDocument} comments.`,
        });
      }

      const comment: Comment = {
        id: await tx.nextId('cmt'),
        documentId: id,
        authorId: actor.id,
        body,
        createdAt: this.#clock(),
      };
      await tx.addComment(comment);
      await this.#audit(tx, actor, {
        type: 'comment.added',
        documentId: id,
        commentId: comment.id,
      });
      return ok(comment);
    });
  }

  // ── Audit ──────────────────────────────────────────────────────────────

  async listAudit(actor: User, query: AuditQuery): Promise<ServiceResult<AuditPage>> {
    const denied = this.#checkCapability(actor, 'view_audit_log');
    if (denied) return denied;

    const events = (await this.#repo.listAudit()).filter(
      (event) =>
        (query.type === null || event.payload.type === query.type) &&
        (query.actorId === null || event.actorId === query.actorId) &&
        (query.documentId === null || auditDocumentId(event.payload) === query.documentId),
    );
    const newestFirst = events.toReversed();
    const start = (query.page - 1) * query.pageSize;
    return ok({
      items: newestFirst.slice(start, start + query.pageSize),
      total: newestFirst.length,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  /** The complete chain, oldest first, for verification by the client. */
  async auditChain(actor: User): Promise<ServiceResult<AuditEvent[]>> {
    const denied = this.#checkCapability(actor, 'view_audit_log');
    return denied ?? ok(await this.#repo.listAudit());
  }

  async verifyAudit(actor: User): Promise<ServiceResult<ChainVerification>> {
    const denied = this.#checkCapability(actor, 'view_audit_log');
    return denied ?? ok(await verifyAuditChain(await this.#repo.listAudit()));
  }

  // ── Internals ──────────────────────────────────────────────────────────

  #checkCapability(actor: User, capability: Capability) {
    const decision = decideCapability(actor, capability);
    return decision.allowed ? null : fail(forbidden(decision));
  }

  async #audit(tx: WorkspaceWriter, actor: User, payload: AuditPayload): Promise<void> {
    const event = await createAuditEvent(await tx.getAuditHead(), {
      at: this.#clock(),
      actorId: actor.id,
      payload,
    });
    await tx.appendAudit(event);
  }
}

function matchesSearch(doc: DocumentRecord, search: string): boolean {
  return [doc.title, doc.summary, ...doc.tags].some((text) =>
    text.toLocaleLowerCase('en').includes(search),
  );
}

const byTitle = (a: DocumentRecord, b: DocumentRecord) =>
  a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);
const byUpdated = (a: DocumentRecord, b: DocumentRecord) =>
  a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id);

const DOCUMENT_COMPARATORS: Record<
  DocumentListQuery['sort'],
  (a: DocumentRecord, b: DocumentRecord) => number
> = {
  updated_desc: (a, b) => byUpdated(b, a),
  updated_asc: byUpdated,
  title_asc: byTitle,
  title_desc: (a, b) => byTitle(b, a),
};

function toSummary(doc: DocumentRecord): DocumentSummary {
  return {
    id: doc.id,
    title: doc.title,
    summary: doc.summary,
    category: doc.category,
    tags: doc.tags,
    status: doc.status,
    authorId: doc.authorId,
    version: doc.version,
    revision: doc.revision,
    updatedAt: doc.updatedAt,
    publishedAt: doc.publishedAt,
  };
}

function toRevision(doc: DocumentRecord, authorId: string, createdAt: string): Revision {
  return {
    documentId: doc.id,
    revision: doc.revision,
    authorId,
    createdAt,
    title: doc.title,
    summary: doc.summary,
    body: doc.body,
    category: doc.category,
    tags: doc.tags,
  };
}

function sameContent(doc: DocumentContent, content: DocumentContent): boolean {
  return (
    doc.title === content.title &&
    doc.summary === content.summary &&
    doc.body === content.body &&
    doc.category === content.category &&
    doc.tags.length === content.tags.length &&
    doc.tags.every((tag, i) => tag === content.tags[i])
  );
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}
