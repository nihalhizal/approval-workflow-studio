/**
 * Isolated demo workspaces.
 *
 * Each visitor gets a workspace of their own — a seeded copy of the demo
 * data — identified by a random id in a cookie. Visitors can change anything
 * without affecting each other. Unused workspaces expire, and the number kept
 * in memory is capped (least recently used are dropped first).
 *
 * Workspaces live in the memory of one server process. On a serverless
 * platform, requests may reach different instances; storage that outlives a
 * process is a deployment concern handled by the repository implementation.
 */
import { MemoryWorkspaceRepository } from './repository/memory.ts';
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

export class WorkspaceRegistry {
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
  async resolve(id: string | undefined): Promise<{ workspace: Workspace; created: boolean }> {
    this.#evictExpired();
    const existing = id !== undefined ? this.#workspaces.get(id) : undefined;
    if (existing) {
      this.#touch(existing);
      return { workspace: existing, created: false };
    }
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
