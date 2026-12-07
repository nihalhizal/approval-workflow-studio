/**
 * Chooses where workspaces live, from the environment: Upstash Redis when its
 * connection is configured (the deployed demo), process memory otherwise.
 */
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

export function createWorkspaceStore(
  env: Record<string, string | undefined>,
  { requireDurable = false }: { requireDurable?: boolean } = {},
): { store: WorkspaceStore; kind: 'upstash' | 'memory' } {
  const upstash = readUpstashConfig(env);
  if (upstash) {
    const snapshots = new UpstashSnapshotStore(
      createUpstashClient(upstash),
      DEFAULT_WORKSPACE_TTL_MS,
    );
    return { store: new SnapshotWorkspaceStore(snapshots), kind: 'upstash' };
  }
  if (requireDurable) {
    throw new Error(
      'No workspace storage configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN ' +
        '(or connect Upstash for Redis to the Vercel project, which sets KV_REST_API_URL and KV_REST_API_TOKEN).',
    );
  }
  return { store: new WorkspaceRegistry(), kind: 'memory' };
}
