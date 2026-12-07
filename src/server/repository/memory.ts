import { DataView, emptyData, type WorkspaceData } from './data.ts';
import type { WorkspaceReader, WorkspaceRepository, WorkspaceWriter } from './types.ts';

/**
 * In-memory workspace storage, used in development, tests and the local server.
 *
 * A transaction works on a copy of the data and swaps it in only when the
 * work succeeds, so a failure halfway leaves nothing behind. Transactions run
 * one after another; reads outside a transaction see the last committed state.
 */
export class MemoryWorkspaceRepository implements WorkspaceRepository {
  #data: WorkspaceData = emptyData();
  #queue: Promise<unknown> = Promise.resolve();

  /** A copy of everything stored, e.g. to persist a freshly seeded workspace. */
  snapshot(): WorkspaceData {
    return structuredClone(this.#data);
  }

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
