import type { AuditEvent } from '../../shared/domain/audit.ts';
import type { Comment, DocumentRecord, Revision, User } from '../../shared/documents.ts';
import type { WorkspaceReader, WorkspaceRepository, WorkspaceWriter } from './types.ts';

interface WorkspaceData {
  users: User[];
  documents: DocumentRecord[];
  revisions: Revision[];
  comments: Comment[];
  audit: AuditEvent[];
  counters: Record<string, number>;
}

function emptyData(): WorkspaceData {
  return { users: [], documents: [], revisions: [], comments: [], audit: [], counters: {} };
}

/**
 * Reads and writes one `WorkspaceData` value. Stored objects are never
 * changed in place — writes replace them — so handing them out is safe.
 */
class DataView implements WorkspaceWriter {
  private readonly data: WorkspaceData;

  constructor(data: WorkspaceData) {
    this.data = data;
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
    const next = (this.data.counters[prefix] ?? 0) + 1;
    this.data.counters[prefix] = next;
    return Promise.resolve(`${prefix}-${String(next).padStart(4, '0')}`);
  }
  saveUser(user: User) {
    this.data.users = upsert(this.data.users, user);
    return Promise.resolve();
  }
  saveDocument(document: DocumentRecord) {
    this.data.documents = upsert(this.data.documents, document);
    return Promise.resolve();
  }
  addRevision(revision: Revision) {
    this.data.revisions.push(revision);
    return Promise.resolve();
  }
  addComment(comment: Comment) {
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
    this.data.audit.push(event);
    return Promise.resolve();
  }
}

function upsert<T extends { id: string }>(items: readonly T[], item: T): T[] {
  const index = items.findIndex((existing) => existing.id === item.id);
  return index === -1 ? [...items, item] : items.with(index, item);
}

/**
 * In-memory workspace storage, used in development, tests and for the demo.
 *
 * A transaction works on a copy of the data and swaps it in only when the
 * work succeeds, so a failure halfway leaves nothing behind. Transactions run
 * one after another; reads outside a transaction see the last committed state.
 */
export class MemoryWorkspaceRepository implements WorkspaceRepository {
  #data: WorkspaceData = emptyData();
  #queue: Promise<unknown> = Promise.resolve();

  #reader(): WorkspaceReader {
    return new DataView(this.#data);
  }

  listUsers() {
    return this.#reader().listUsers();
  }
  getUser(id: string) {
    return this.#reader().getUser(id);
  }
  listDocuments() {
    return this.#reader().listDocuments();
  }
  getDocument(id: string) {
    return this.#reader().getDocument(id);
  }
  listRevisions(documentId: string) {
    return this.#reader().listRevisions(documentId);
  }
  listComments(documentId: string) {
    return this.#reader().listComments(documentId);
  }
  countComments(documentId: string) {
    return this.#reader().countComments(documentId);
  }
  listAudit() {
    return this.#reader().listAudit();
  }
  getAuditHead() {
    return this.#reader().getAuditHead();
  }

  transaction<T>(work: (tx: WorkspaceWriter) => Promise<T>): Promise<T> {
    const run = async () => {
      const draft = structuredClone(this.#data);
      const result = await work(new DataView(draft));
      this.#data = draft;
      return result;
    };
    const result = this.#queue.then(run, run);
    // The queue only orders work; a failed transaction must not block the next one.
    this.#queue = result.catch(() => undefined);
    return result;
  }
}
