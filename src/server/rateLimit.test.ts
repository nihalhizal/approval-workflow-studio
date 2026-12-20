// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { WORKSPACE_COOKIE, createApp } from './app.ts';
import {
  MemoryRateLimiter,
  UpstashRateLimiter,
  vercelClientIp,
  type RateLimiter,
} from './rateLimit.ts';
import { createUpstashClient, readUpstashConfig } from './repository/upstash.ts';
import { MemorySnapshotStore } from './repository/snapshot.ts';
import { SnapshotWorkspaceStore, WorkspaceRegistry, type WorkspaceStore } from './workspaces.ts';

const MINUTE = 60_000;

/** What every limiter must do. The Upstash one runs only with a database configured. */
function contract(
  name: string,
  create: (limit: number, windowMs: number) => RateLimiter,
  skip = false,
) {
  describe.skipIf(skip)(`${name} (RateLimiter contract)`, () => {
    const key = () => `test-${crypto.randomUUID()}`;

    it('allows up to the limit, then refuses with the time until the window ends', async () => {
      const limiter = create(3, 10 * MINUTE);
      const client = key();
      for (let i = 0; i < 3; i += 1) expect(await limiter.take(client)).toEqual({ allowed: true });
      const refused = await limiter.take(client);
      expect(refused.allowed).toBe(false);
      if (!refused.allowed) {
        expect(refused.retryAfterSeconds).toBeGreaterThan(0);
        expect(refused.retryAfterSeconds).toBeLessThanOrEqual(600);
      }
    });

    it('counts each client separately', async () => {
      const limiter = create(1, 10 * MINUTE);
      const [a, b] = [key(), key()];
      expect(await limiter.take(a)).toEqual({ allowed: true });
      expect((await limiter.take(a)).allowed).toBe(false);
      expect(await limiter.take(b)).toEqual({ allowed: true });
    });
  });
}

contract('MemoryRateLimiter', (limit, windowMs) => new MemoryRateLimiter(limit, windowMs));

const upstash = readUpstashConfig(process.env);
contract(
  'UpstashRateLimiter',
  (limit, windowMs) => {
    if (!upstash) throw new Error('Upstash is not configured');
    return new UpstashRateLimiter(createUpstashClient(upstash), limit, windowMs);
  },
  upstash === null,
);

describe('MemoryRateLimiter window', () => {
  it('starts counting again when the window has passed', async () => {
    let now = 0;
    const limiter = new MemoryRateLimiter(1, 10 * MINUTE, () => now);
    expect(await limiter.take('a')).toEqual({ allowed: true });
    now = 4 * MINUTE;
    expect(await limiter.take('a')).toEqual({ allowed: false, retryAfterSeconds: 360 });
    now = 10 * MINUTE;
    expect(await limiter.take('a')).toEqual({ allowed: true });
  });
});

describe('vercelClientIp', () => {
  it('reads the address Vercel sets', () => {
    const request = new Request('https://demo.test/api/session', {
      headers: { 'x-real-ip': ' 203.0.113.7 ' },
    });
    expect(vercelClientIp(request)).toBe('203.0.113.7');
  });

  it('returns null without the header', () => {
    expect(vercelClientIp(new Request('https://demo.test/api/session'))).toBeNull();
  });
});

describe('workspace creation limit in the API', () => {
  const CLIENT_HEADER = 'x-test-client';

  function setup(limit: number, registry: WorkspaceStore = new WorkspaceRegistry()) {
    let now = 0;
    const app = createApp({
      registry,
      onUnexpectedError: () => undefined,
      workspaceCreationLimit: {
        limiter: new MemoryRateLimiter(limit, 10 * MINUTE, () => now),
        clientKey: (request) => request.headers.get(CLIENT_HEADER),
      },
    });
    const get = (client: string | null, cookie?: string) => {
      const headers = new Headers();
      if (client !== null) headers.set(CLIENT_HEADER, client);
      if (cookie !== undefined) headers.set('Cookie', `${WORKSPACE_COOKIE}=${cookie}`);
      return app.request('/api/session', { headers });
    };
    const health = (client: string) =>
      app.request('/api/health', { headers: { [CLIENT_HEADER]: client } });
    return { get, health, advance: (ms: number) => (now += ms) };
  }

  const workspaceId = async (response: Response) =>
    ((await response.json()) as { workspaceId: string }).workspaceId;

  it('refuses a new workspace past the limit with 429 and Retry-After', async () => {
    const { get } = setup(2);
    expect((await get('203.0.113.1')).status).toBe(200);
    expect((await get('203.0.113.1')).status).toBe(200);

    const refused = await get('203.0.113.1');
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('600');
    expect(refused.headers.get('Set-Cookie')).toBeNull();
    const body = (await refused.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('RATE_LIMITED');
    expect(body.error.message).toMatch(/Try again in 10 minutes/);
  });

  it('applies to workspaces kept in a snapshot store (the deployed setup)', async () => {
    const { get } = setup(1, new SnapshotWorkspaceStore(new MemorySnapshotStore(MINUTE * 60)));
    const id = await workspaceId(await get('203.0.113.6'));
    expect((await get('203.0.113.6')).status).toBe(429);
    expect((await get('203.0.113.6', id)).status).toBe(200);
  });

  it('never counts requests that use an existing workspace', async () => {
    const { get } = setup(1);
    const id = await workspaceId(await get('203.0.113.2'));
    for (let i = 0; i < 5; i += 1) {
      const response = await get('203.0.113.2', id);
      expect(response.status).toBe(200);
      expect(await workspaceId(response)).toBe(id);
    }
  });

  it('limits each client on its own, and again allows one after the window', async () => {
    const { get, advance } = setup(1);
    expect((await get('203.0.113.3')).status).toBe(200);
    expect((await get('203.0.113.3')).status).toBe(429);
    expect((await get('203.0.113.4')).status).toBe(200);
    advance(10 * MINUTE);
    expect((await get('203.0.113.3')).status).toBe(200);
  });

  it('does not limit requests without a client key', async () => {
    const { get } = setup(1);
    for (let i = 0; i < 3; i += 1) expect((await get(null)).status).toBe(200);
  });

  it('keeps health checks out of it', async () => {
    const { get, health } = setup(0);
    expect((await get('203.0.113.5')).status).toBe(429);
    expect((await health('203.0.113.5')).status).toBe(200);
  });
});
