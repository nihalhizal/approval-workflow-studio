/**
 * Workspaces stored as whole snapshots in a key-value store (Redis in the
 * deployed demo), for hosts where requests may reach different processes.
 *
 * Each request loads its workspace once. A transaction runs on a copy and is
 * written back only if nobody else wrote since the copy was loaded (optimistic
 * concurrency on a version token); otherwise it is retried on the latest data,
 * so a domain check — such as a document's expected version — always runs on
 * what is really stored.
 */
import { DataView, type WorkspaceData } from './data.ts';
import type { WorkspaceReader, WorkspaceRepository, WorkspaceWriter } from './types.ts';

export interface Snapshot {
  /** Changes on every write; a write must name the token it started from. */
  token: string;
  data: WorkspaceData;
}

export interface SnapshotStore {
  /** The stored snapshot, or null when there is none (never created or expired). Extends its lifetime. */
  load(id: string): Promise<Snapshot | null>;
  /**
   * Stores `data` with `nextToken` if the stored token is still `expectedToken`
   * (`null`: only if nothing is stored). Returns whether it was stored.
   */
  save(
    id: string,
    data: WorkspaceData,
    expectedToken: string | null,
    nextToken: string,
  ): Promise<boolean>;
  /** Stores `data` whatever is there now. */
  replace(id: string, data: WorkspaceData, nextToken: string): Promise<void>;
}

/** The workspace disappeared (expired) while a request was using it. */
export class WorkspaceGoneError extends Error {
  constructor() {
    super('The workspace no longer exists.');
    this.name = 'WorkspaceGoneError';
  }
}

/** Other writes kept winning; the caller may try again. */
export class WriteContentionError extends Error {
  constructor() {
    super('The workspace is busy. Try again.');
    this.name = 'WriteContentionError';
  }
}

export const MAX_TRANSACTION_ATTEMPTS = 4;

export class SnapshotWorkspaceRepository implements WorkspaceRepository {
  readonly #store: SnapshotStore;
  readonly #id: string;
  readonly #createToken: () => string;
  #snapshot: Snapshot;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    store: SnapshotStore,
    id: string,
    snapshot: Snapshot,
    createToken: () => string = () => crypto.randomUUID(),
  ) {
    this.#store = store;
    this.#id = id;
    this.#snapshot = snapshot;
    this.#createToken = createToken;
  }

  #reader(): WorkspaceReader {
    return new DataView(this.#snapshot.data);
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
      for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
        const draft = structuredClone(this.#snapshot.data);
        const writes = { count: 0 };
        const result = await work(
          new DataView(draft, () => {
            writes.count += 1;
          }),
        );
        // A use case that ends in a domain error writes nothing: no round trip.
        if (writes.count === 0) return result;

        const nextToken = this.#createToken();
        if (await this.#store.save(this.#id, draft, this.#snapshot.token, nextToken)) {
          this.#snapshot = { token: nextToken, data: draft };
          return result;
        }
        // Someone else wrote first: start again from what they stored.
        const latest = await this.#store.load(this.#id);
        if (!latest) throw new WorkspaceGoneError();
        this.#snapshot = latest;
      }
      throw new WriteContentionError();
    };
    const result = this.#queue.then(run, run);
    this.#queue = result.catch(() => undefined);
    return result;
  }
}

/** A `SnapshotStore` in process memory, with expiry: for tests and local runs. */
export class MemorySnapshotStore implements SnapshotStore {
  readonly #ttlMs: number;
  readonly #now: () => number;
  readonly #entries = new Map<string, { token: string; json: string; expiresAt: number }>();

  constructor(ttlMs: number, now: () => number = Date.now) {
    this.#ttlMs = ttlMs;
    this.#now = now;
  }

  #live(id: string) {
    const entry = this.#entries.get(id);
    if (entry && entry.expiresAt <= this.#now()) {
      this.#entries.delete(id);
      return undefined;
    }
    return entry;
  }

  load(id: string): Promise<Snapshot | null> {
    const entry = this.#live(id);
    if (!entry) return Promise.resolve(null);
    entry.expiresAt = this.#now() + this.#ttlMs;
    // Stored as JSON, like the real store, so nothing is shared by reference.
    return Promise.resolve({ token: entry.token, data: JSON.parse(entry.json) as WorkspaceData });
  }

  save(id: string, data: WorkspaceData, expectedToken: string | null, nextToken: string) {
    if ((this.#live(id)?.token ?? null) !== expectedToken) return Promise.resolve(false);
    this.#write(id, data, nextToken);
    return Promise.resolve(true);
  }

  replace(id: string, data: WorkspaceData, nextToken: string) {
    this.#write(id, data, nextToken);
    return Promise.resolve();
  }

  #write(id: string, data: WorkspaceData, token: string) {
    this.#entries.set(id, {
      token,
      json: JSON.stringify(data),
      expiresAt: this.#now() + this.#ttlMs,
    });
  }
}
