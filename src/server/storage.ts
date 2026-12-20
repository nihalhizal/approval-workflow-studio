/**
 * Chooses where workspaces live, from the environment: Upstash Redis when its
 * connection is configured (the deployed demo), process memory otherwise —
 * and the matching counter for the workspace creation limit.
 */
import { MemoryRateLimiter, UpstashRateLimiter, type RateLimiter } from './rateLimit.ts';
import {
  UpstashSnapshotStore,
  createUpstashClient,
  readUpstashConfig,
} from './repository/upstash.ts';
import {
  DEFAULT_WORKSPACE_TTL_MS,
  SnapshotWorkspaceStore,
  WorkspaceRegistry,
  type WorkspaceStore,
} from './workspaces.ts';

export function createWorkspaceStore(env: Record<string, string | undefined>): {
  store: WorkspaceStore;
  rateLimiter: RateLimiter;
  kind: 'upstash' | 'memory';
} {
  const upstash = readUpstashConfig(env);
  if (upstash) {
    const redis = createUpstashClient(upstash);
    const snapshots = new UpstashSnapshotStore(redis, DEFAULT_WORKSPACE_TTL_MS);
    return {
      store: new SnapshotWorkspaceStore(snapshots),
      // Counted in Redis too: a client's requests may reach any function instance.
      rateLimiter: new UpstashRateLimiter(redis),
      kind: 'upstash',
    };
  }
  return { store: new WorkspaceRegistry(), rateLimiter: new MemoryRateLimiter(), kind: 'memory' };
}
