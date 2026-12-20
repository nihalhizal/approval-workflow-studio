import { vi } from 'vitest';
import { createApp, type AppOptions } from '../server/app.ts';
import { WorkspaceRegistry } from '../server/workspaces.ts';

export interface TestApi {
  /** Every request as `METHOD /path?query`. */
  requests: string[];
  /** Makes the next requests fail with this status (or a network error for 0) until cleared. */
  failWith: (status: number | null) => void;
}

/**
 * Replaces `fetch` with the real Hono API running in-process, so component
 * tests exercise the actual client/server contract — permissions, seed data,
 * errors — without a network. Keeps the workspace cookie like a browser would.
 */
export function installTestApi(options: Pick<AppOptions, 'workspaceCreationLimit'> = {}): TestApi {
  const app = createApp({
    registry: new WorkspaceRegistry(),
    onUnexpectedError: () => undefined,
    ...options,
  });
  const requests: string[] = [];
  let cookie: string | null = null;
  let failure: number | null = null;

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init.method ?? 'GET';
    requests.push(`${method} ${url}`);
    init.signal?.throwIfAborted();

    if (failure === 0) throw new TypeError('Failed to fetch');
    if (failure !== null) {
      return new Response(
        JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } }),
        { status: failure, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const headers = new Headers(init.headers);
    if (cookie) headers.set('Cookie', cookie);
    const res = await app.request(url, { ...init, headers });
    const setCookie = res.headers.get('Set-Cookie');
    if (setCookie) cookie = setCookie.split(';')[0] ?? null;
    return res;
  });

  return {
    requests,
    failWith: (status) => {
      failure = status;
    },
  };
}
