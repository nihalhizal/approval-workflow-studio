/**
 * `SnapshotStore` on Upstash Redis, over its HTTP API (no connection to keep
 * open, which suits serverless functions).
 *
 * A workspace is one hash, `aws:workspace:<id>`, with the fields `token` and
 * `data` (JSON). Each operation is a single Lua script, so Redis runs it
 * atomically: the conditional write compares the token and writes in one step,
 * and every load also extends the workspace's lifetime.
 */
import { Redis } from '@upstash/redis';
import type { WorkspaceData } from './data.ts';
import type { Snapshot, SnapshotStore } from './snapshot.ts';

const KEY_PREFIX = 'aws:workspace:';

/** KEYS[1] workspace · ARGV[1] ttl seconds → { token, data } or nil. */
const LOAD = `
local found = redis.call('HMGET', KEYS[1], 'token', 'data')
if not found[1] then return nil end
redis.call('EXPIRE', KEYS[1], ARGV[1])
return found
`;

/**
 * KEYS[1] workspace · ARGV[1] expected token ('' = must not exist),
 * ARGV[2] next token, ARGV[3] data, ARGV[4] ttl seconds → 1 stored, 0 not.
 */
const SAVE = `
local current = redis.call('HGET', KEYS[1], 'token') or ''
if current ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'token', ARGV[2], 'data', ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[4])
return 1
`;

/** KEYS[1] workspace · ARGV[1] next token, ARGV[2] data, ARGV[3] ttl seconds. */
const REPLACE = `
redis.call('HSET', KEYS[1], 'token', ARGV[1], 'data', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1
`;

/** The subset of the Upstash client this store uses; tests can pass a stand-in. */
export interface ScriptRunner {
  eval: <TData>(script: string, keys: string[], args: string[]) => Promise<TData>;
}

export interface UpstashConfig {
  url: string;
  token: string;
}

/**
 * Reads the connection from the environment: `UPSTASH_REDIS_REST_*`, or the
 * `KV_REST_API_*` names that Vercel's Upstash integration sets. Null if absent.
 */
export function readUpstashConfig(env: Record<string, string | undefined>): UpstashConfig | null {
  const url = env['UPSTASH_REDIS_REST_URL'] ?? env['KV_REST_API_URL'];
  const token = env['UPSTASH_REDIS_REST_TOKEN'] ?? env['KV_REST_API_TOKEN'];
  return url && token ? { url, token } : null;
}

export function createUpstashClient({ url, token }: UpstashConfig): ScriptRunner {
  // Values are JSON we parse ourselves; telemetry would send runtime details to Upstash.
  return new Redis({ url, token, automaticDeserialization: false, enableTelemetry: false });
}

export class UpstashSnapshotStore implements SnapshotStore {
  readonly #redis: ScriptRunner;
  readonly #ttlSeconds: string;

  constructor(redis: ScriptRunner, ttlMs: number) {
    this.#redis = redis;
    this.#ttlSeconds = String(Math.ceil(ttlMs / 1000));
  }

  async load(id: string): Promise<Snapshot | null> {
    const found = await this.#redis.eval<[string, string] | null>(
      LOAD,
      [KEY_PREFIX + id],
      [this.#ttlSeconds],
    );
    if (!found) return null;
    const [token, data] = found;
    return { token, data: JSON.parse(data) as WorkspaceData };
  }

  async save(
    id: string,
    data: WorkspaceData,
    expectedToken: string | null,
    nextToken: string,
  ): Promise<boolean> {
    const stored = await this.#redis.eval<number>(
      SAVE,
      [KEY_PREFIX + id],
      [expectedToken ?? '', nextToken, JSON.stringify(data), this.#ttlSeconds],
    );
    return stored === 1;
  }

  async replace(id: string, data: WorkspaceData, nextToken: string): Promise<void> {
    await this.#redis.eval<number>(
      REPLACE,
      [KEY_PREFIX + id],
      [nextToken, JSON.stringify(data), this.#ttlSeconds],
    );
  }
}
