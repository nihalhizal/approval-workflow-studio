/**
 * Isolated demo workspaces.
 *
 * Each visitor gets a workspace of their own — a seeded copy of the demo
 * data — identified by a random id in a cookie. Visitors can change anything
 * without affecting each other. Unused workspaces expire, and the number kept
 * in memory is capped (least recently used are dropped first).
 *
 * Two stores share the `WorkspaceStore` interface:
 * - `WorkspaceRegistry` keeps workspaces in the memory of one process (local
 *   server, tests). Its number is capped; least recently used go first.
 * - `SnapshotWorkspaceStore` keeps them in a key-value store with expiry
 *   (Redis in the deployed demo), where requests may reach any process.
 */
import type { WorkspaceData } from './repository/data.ts';
import { MemoryWorkspaceRepository } from './repository/memory.ts';
import {
  SnapshotWorkspaceRepository,
  type Snapshot,
  type SnapshotStore,
} from './repository/snapshot.ts';
import type { WorkspaceRepository } from './repository/types.ts';
import { seedWorkspace } from './seed/seed.ts';
import { WorkflowService } from './service.ts';

export interface Workspace {
  readonly id: string;
  readonly service: WorkflowService;
  expiresAt: number;
}

export interface WorkspaceRegistryOptions {
  ttlMs?: number;
  maxWorkspaces?: number;
  now?: () => number;
  createId?: () => string;
  createRepository?: () => WorkspaceRepository;
}

export const DEFAULT_WORKSPACE_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_WORKSPACES = 500;

const WORKSPACE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isWorkspaceId(value: string): boolean {
  return WORKSPACE_ID_PATTERN.test(value);
}

export interface ResolveOptions {
  /** Runs before a new workspace is created; throw to refuse it (rate limiting). */
  beforeCreate?: () => Promise<void>;
}

export interface WorkspaceStore {
  /** How long an unused workspace is kept. */
  readonly ttlMs: number;
  /**
   * Returns the workspace for `id`, or a newly seeded one when the id is
   * missing, unknown or expired. `created` tells the caller to (re)issue the cookie.
   */
  resolve(
    id: string | undefined,
    options?: ResolveOptions,
  ): Promise<{ workspace: Workspace; created: boolean }>;
  /** Replaces a workspace's data with a fresh seed, keeping its id. */
  reset(id: string): Promise<Workspace>;
}

/** The demo data, created by running the real workflow on an empty workspace. */
async function seededData(now: Date): Promise<WorkspaceData> {
  const repository = new MemoryWorkspaceRepository();
  await seedWorkspace(repository, now);
  return repository.snapshot();
}

export class WorkspaceRegistry implements WorkspaceStore {
  readonly ttlMs: number;
  readonly #maxWorkspaces: number;
  readonly #now: () => number;
  readonly #createId: () => string;
  readonly #createRepository: () => WorkspaceRepository;
  /** Insertion order is recency order: touching a workspace moves it to the end. */
  readonly #workspaces = new Map<string, Workspace>();

  constructor(options: WorkspaceRegistryOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_WORKSPACE_TTL_MS;
    this.#maxWorkspaces = options.maxWorkspaces ?? DEFAULT_MAX_WORKSPACES;
    this.#now = options.now ?? Date.now;
    this.#createId = options.createId ?? (() => crypto.randomUUID());
    this.#createRepository = options.createRepository ?? (() => new MemoryWorkspaceRepository());
  }

  get size(): number {
    return this.#workspaces.size;
  }

  /**
   * Returns the workspace for `id`, or a newly seeded one when the id is
   * missing, malformed, unknown or expired. `created` tells the caller to
   * (re)issue the cookie.
   */
  async resolve(
    id: string | undefined,
    options: ResolveOptions = {},
  ): Promise<{ workspace: Workspace; created: boolean }> {
    this.#evictExpired();
    const existing = id !== undefined ? this.#workspaces.get(id) : undefined;
    if (existing) {
      this.#touch(existing);
      return { workspace: existing, created: false };
    }
    await options.beforeCreate?.();
    return { workspace: await this.#create(this.#createId()), created: true };
  }

  /** Replaces a workspace's data with a fresh seed, keeping its id. */
  async reset(id: string): Promise<Workspace> {
    this.#workspaces.delete(id);
    return this.#create(id);
  }

  async #create(id: string): Promise<Workspace> {
    const repository = this.#createRepository();
    await seedWorkspace(repository, new Date(this.#now()));
    const workspace: Workspace = {
      id,
      service: new WorkflowService(repository),
      expiresAt: this.#now() + this.ttlMs,
    };
    this.#workspaces.set(id, workspace);
    while (this.#workspaces.size > this.#maxWorkspaces) {
      const oldest = this.#workspaces.keys().next().value;
      if (oldest === undefined) break;
      this.#workspaces.delete(oldest);
    }
    return workspace;
  }

  #touch(workspace: Workspace): void {
    workspace.expiresAt = this.#now() + this.ttlMs;
    this.#workspaces.delete(workspace.id);
    this.#workspaces.set(workspace.id, workspace);
  }

  #evictExpired(): void {
    const now = this.#now();
    // Least recently used first, so the first unexpired entry ends the sweep.
    for (const [id, workspace] of this.#workspaces) {
      if (workspace.expiresAt > now) break;
      this.#workspaces.delete(id);
    }
  }
}

export interface SnapshotWorkspaceStoreOptions {
  ttlMs?: number;
  now?: () => number;
  createId?: () => string;
  createToken?: () => string;
}

/** Workspaces in a `SnapshotStore`, which also expires unused ones. */
export class SnapshotWorkspaceStore implements WorkspaceStore {
  readonly ttlMs: number;
  readonly #store: SnapshotStore;
  readonly #now: () => number;
  readonly #createId: () => string;
  readonly #createToken: () => string;

  constructor(store: SnapshotStore, options: SnapshotWorkspaceStoreOptions = {}) {
    this.#store = store;
    this.ttlMs = options.ttlMs ?? DEFAULT_WORKSPACE_TTL_MS;
    this.#now = options.now ?? Date.now;
    this.#createId = options.createId ?? (() => crypto.randomUUID());
    this.#createToken = options.createToken ?? (() => crypto.randomUUID());
  }

  async resolve(
    id: string | undefined,
    options: ResolveOptions = {},
  ): Promise<{ workspace: Workspace; created: boolean }> {
    if (id !== undefined && isWorkspaceId(id)) {
      const snapshot = await this.#store.load(id);
      if (snapshot) return { workspace: this.#workspace(id, snapshot), created: false };
    }
    await options.beforeCreate?.();
    const newId = this.#createId();
    const snapshot = { token: this.#createToken(), data: await seededData(new Date(this.#now())) };
    if (!(await this.#store.save(newId, snapshot.data, null, snapshot.token))) {
      throw new Error('A new workspace id was already taken.');
    }
    return { workspace: this.#workspace(newId, snapshot), created: true };
  }

  async reset(id: string): Promise<Workspace> {
    const snapshot = { token: this.#createToken(), data: await seededData(new Date(this.#now())) };
    await this.#store.replace(id, snapshot.data, snapshot.token);
    return this.#workspace(id, snapshot);
  }

  #workspace(id: string, snapshot: Snapshot): Workspace {
    const repository = new SnapshotWorkspaceRepository(
      this.#store,
      id,
      snapshot,
      this.#createToken,
    );
    return { id, service: new WorkflowService(repository), expiresAt: this.#now() + this.ttlMs };
  }
}
