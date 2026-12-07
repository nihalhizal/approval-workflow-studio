/**
 * A workspace's data as one plain value, and the reader/writer over it that
 * both repositories use: the in-memory one keeps the value in the process,
 * the snapshot one loads and stores it as a whole (see `snapshot.ts`).
 */
import type { AuditEvent } from '../../shared/domain/audit.ts';
import type { Comment, DocumentRecord, Revision, User } from '../../shared/documents.ts';
import type { WorkspaceWriter } from './types.ts';

export interface WorkspaceData {
  users: User[];
  documents: DocumentRecord[];
  revisions: Revision[];
  comments: Comment[];
  audit: AuditEvent[];
  counters: Record<string, number>;
}

export function emptyData(): WorkspaceData {
  return { users: [], documents: [], revisions: [], comments: [], audit: [], counters: {} };
}

/**
 * Reads and writes one `WorkspaceData` value. Stored objects are never
 * changed in place — writes replace them — so handing them out is safe.
 * `onWrite` is called on every write, so callers can tell whether anything changed.
 */
export class DataView implements WorkspaceWriter {
  private readonly data: WorkspaceData;
  private readonly onWrite: () => void;

  constructor(data: WorkspaceData, onWrite: () => void = () => undefined) {
    this.data = data;
    this.onWrite = onWrite;
  }

  listUsers() {
    return Promise.resolve([...this.data.users]);
  }
  getUser(id: string) {
    return Promise.resolve(this.data.users.find((user) => user.id === id));
  }
  listDocuments() {
    return Promise.resolve([...this.data.documents]);
  }
  getDocument(id: string) {
    return Promise.resolve(this.data.documents.find((document) => document.id === id));
  }
  listRevisions(documentId: string) {
    return Promise.resolve(this.data.revisions.filter((r) => r.documentId === documentId));
  }
  listComments(documentId: string) {
    return Promise.resolve(this.data.comments.filter((c) => c.documentId === documentId));
  }
  countComments(documentId: string) {
    return Promise.resolve(this.data.comments.filter((c) => c.documentId === documentId).length);
  }
  listAudit() {
    return Promise.resolve([...this.data.audit]);
  }
  getAuditHead() {
    return Promise.resolve(this.data.audit.at(-1));
  }

  nextId(prefix: 'doc' | 'cmt') {
    this.onWrite();
    const next = (this.data.counters[prefix] ?? 0) + 1;
    this.data.counters[prefix] = next;
    return Promise.resolve(`${prefix}-${String(next).padStart(4, '0')}`);
  }
  saveUser(user: User) {
    this.onWrite();
    this.data.users = upsert(this.data.users, user);
    return Promise.resolve();
  }
  saveDocument(document: DocumentRecord) {
    this.onWrite();
    this.data.documents = upsert(this.data.documents, document);
    return Promise.resolve();
  }
  addRevision(revision: Revision) {
    this.onWrite();
    this.data.revisions.push(revision);
    return Promise.resolve();
  }
  addComment(comment: Comment) {
    this.onWrite();
    this.data.comments.push(comment);
    return Promise.resolve();
  }
  appendAudit(event: AuditEvent) {
    const head = this.data.audit.at(-1);
    // Guards the chain against a caller that built the event from a stale head.
    if (
      event.seq !== (head?.seq ?? 0) + 1 ||
      (head !== undefined && event.prevHash !== head.hash)
    ) {
      return Promise.reject(new Error('Audit event does not follow the chain head'));
    }
    this.onWrite();
    this.data.audit.push(event);
    return Promise.resolve();
  }
}

function upsert<T extends { id: string }>(items: readonly T[], item: T): T[] {
  const index = items.findIndex((existing) => existing.id === item.id);
  return index === -1 ? [...items, item] : items.with(index, item);
}
