// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MemoryRateLimiter, UpstashRateLimiter } from './rateLimit.ts';
import { createWorkspaceStore } from './storage.ts';
import { SnapshotWorkspaceStore, WorkspaceRegistry } from './workspaces.ts';

describe('createWorkspaceStore', () => {
  it('keeps workspaces in memory when no database is configured', () => {
    const { store, rateLimiter, kind } = createWorkspaceStore({});
    expect(kind).toBe('memory');
    expect(store).toBeInstanceOf(WorkspaceRegistry);
    expect(rateLimiter).toBeInstanceOf(MemoryRateLimiter);
  });

  it.each([
    ['Upstash', { UPSTASH_REDIS_REST_URL: 'https://db.test', UPSTASH_REDIS_REST_TOKEN: 'x' }],
    ['the Vercel integration', { KV_REST_API_URL: 'https://db.test', KV_REST_API_TOKEN: 'x' }],
  ])('uses Redis when %s variables are set', (_, env) => {
    // Creating the client opens no connection, so no database is needed here.
    const { store, rateLimiter, kind } = createWorkspaceStore(env);
    expect(kind).toBe('upstash');
    expect(store).toBeInstanceOf(SnapshotWorkspaceStore);
    expect(rateLimiter).toBeInstanceOf(UpstashRateLimiter);
  });

  it('needs both the URL and the token', () => {
    expect(createWorkspaceStore({ KV_REST_API_URL: 'https://db.test' }).kind).toBe('memory');
  });
});
