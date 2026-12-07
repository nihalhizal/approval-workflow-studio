/**
 * Storage interface for one workspace. Asynchronous throughout so that a
 * database implementation fits the same shape as the in-memory one.
 *
 * All writes happen inside `transaction`: either every change of a use case
 * (document, revision and audit event) is stored, or none is. Transactions
 * are serialized, so the audit chain head cannot change between reading it
 * and appending to it.
 */
import type { AuditEvent } from '../../shared/domain/audit.ts';
import type { Comment, DocumentRecord, Revision, User } from '../../shared/documents.ts';

export interface WorkspaceReader {
  listUsers(): Promise<User[]>;
  getUser(id: string): Promise<User | undefined>;
  listDocuments(): Promise<DocumentRecord[]>;
  getDocument(id: string): Promise<DocumentRecord | undefined>;
  /** Oldest first. */
  listRevisions(documentId: string): Promise<Revision[]>;
  /** Oldest first. */
  listComments(documentId: string): Promise<Comment[]>;
  countComments(documentId: string): Promise<number>;
  /** Ordered by `seq`. */
  listAudit(): Promise<AuditEvent[]>;
  getAuditHead(): Promise<AuditEvent | undefined>;
}

export interface WorkspaceWriter extends WorkspaceReader {
  /** A new identifier like `doc-0007`; deterministic within a workspace. */
  nextId(prefix: 'doc' | 'cmt'): Promise<string>;
  saveUser(user: User): Promise<void>;
  /** Inserts or replaces by id. */
  saveDocument(document: DocumentRecord): Promise<void>;
  addRevision(revision: Revision): Promise<void>;
  addComment(comment: Comment): Promise<void>;
  /** The event must follow the current head; see `createAuditEvent`. */
  appendAudit(event: AuditEvent): Promise<void>;
}

export interface WorkspaceRepository extends WorkspaceReader {
  transaction<T>(work: (tx: WorkspaceWriter) => Promise<T>): Promise<T>;
}
