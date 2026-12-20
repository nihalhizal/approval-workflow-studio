/**
 * Limits how many new demo workspaces one client can start.
 *
 * Every request without a valid workspace cookie seeds a new workspace, and
 * when deployed each one is stored in Redis for 24 hours. Without a limit, a
 * script sending cookie-less requests could fill the database. Requests that
 * use an existing workspace are never counted.
 *
 * A fixed window per client: simple, and good enough to stop a flood. A burst
 * of up to twice the limit is possible across a window boundary.
 */
import type { ScriptRunner } from './repository/upstash.ts';

/** New workspaces one client may start per window. */
export const WORKSPACE_CREATION_LIMIT = 30;
export const WORKSPACE_CREATION_WINDOW_MS = 10 * 60 * 1000;

export type LimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export interface RateLimiter {
  /** Counts one use by `key` and says whether it is within the limit. */
  take(key: string): Promise<LimitResult>;
}

export class RateLimitedError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      `Too many new demo workspaces were started from your network. ` +
        `Try again in ${formatWait(retryAfterSeconds)}.`,
    );
    this.name = 'RateLimitedError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function formatWait(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? 'a minute' : `${minutes} minutes`;
}

function decide(count: number, limit: number, remainingMs: number): LimitResult {
  return count <= limit
    ? { allowed: true }
    : { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) };
}

/** In one process: the local server and tests. */
export class MemoryRateLimiter implements RateLimiter {
  readonly #windows = new Map<string, { count: number; resetAt: number }>();
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #now: () => number;

  constructor(
    limit = WORKSPACE_CREATION_LIMIT,
    windowMs = WORKSPACE_CREATION_WINDOW_MS,
    now: () => number = Date.now,
  ) {
    this.#limit = limit;
    this.#windowMs = windowMs;
    this.#now = now;
  }

  take(key: string): Promise<LimitResult> {
    const now = this.#now();
    for (const [k, window] of this.#windows) {
      if (window.resetAt <= now) this.#windows.delete(k);
    }
    const window = this.#windows.get(key) ?? { count: 0, resetAt: now + this.#windowMs };
    window.count += 1;
    this.#windows.set(key, window);
    return Promise.resolve(decide(window.count, this.#limit, window.resetAt - now));
  }
}

/** KEYS[1] counter · ARGV[1] window ms → { count, ms until reset }. Atomic in Redis. */
const TAKE = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

const KEY_PREFIX = 'aws:limit:workspace:';

/** Shared by every function instance: Upstash Redis. */
export class UpstashRateLimiter implements RateLimiter {
  readonly #redis: ScriptRunner;
  readonly #limit: number;
  readonly #windowMs: number;

  constructor(
    redis: ScriptRunner,
    limit = WORKSPACE_CREATION_LIMIT,
    windowMs = WORKSPACE_CREATION_WINDOW_MS,
  ) {
    this.#redis = redis;
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  async take(key: string): Promise<LimitResult> {
    const [count, ttl] = await this.#redis.eval<[number, number]>(
      TAKE,
      // Hashed, so the database never holds visitors' IP addresses.
      [KEY_PREFIX + (await sha256Hex(key))],
      [String(this.#windowMs)],
    );
    return decide(count, this.#limit, ttl);
  }
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The client's IP address on Vercel. Vercel sets `x-real-ip` itself and does
 * not pass on a value sent by the client, so it cannot be spoofed there. Never
 * trust this header on a server that is not behind such a proxy.
 */
export function vercelClientIp(request: Request): string | null {
  const ip = request.headers.get('x-real-ip')?.trim();
  return ip ? ip : null;
}
