// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../shared/domain/audit.ts';
import {
  USER_HEADER,
  type ApiErrorBody,
  type AuditChainResponse,
  type DocumentResponse,
} from '../shared/api.ts';
import { WORKSPACE_COOKIE, createApp } from './app.ts';
import { MemorySnapshotStore, type SnapshotStore } from './repository/snapshot.ts';
import { SnapshotWorkspaceStore } from './workspaces.ts';

/**
 * The deployed setup: several function instances (here, separate app objects)
 * share one snapshot store, and a visitor's requests may reach any of them.
 */
function instances(count: number, store: SnapshotStore = new MemorySnapshotStore(60 * 60 * 1000)) {
  return Array.from({ length: count }, () =>
    createApp({ registry: new SnapshotWorkspaceStore(store), onUnexpectedError: () => undefined }),
  );
}

function visitor() {
  let cookie: string | undefined;
  return async (
    app: ReturnType<typeof createApp>,
    path: string,
    { user = 'u-ada', body }: { user?: string; body?: unknown } = {},
  ) => {
    const response = await app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        [USER_HEADER]: user,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: `${WORKSPACE_COOKIE}=${cookie}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const set = /aws_workspace=([^;]+)/.exec(response.headers.get('Set-Cookie') ?? '');
    if (set?.[1]) cookie = set[1];
    return response;
  };
}

describe('workspaces shared by several server instances', () => {
  it('sees a change made through another instance', async () => {
    const [a, b] = instances(2);
    if (!a || !b) throw new Error('no instances');
    const request = visitor();

    const submitted = await request(a, '/api/documents/doc-0013/transitions', {
      body: { action: 'submit', expectedVersion: 1 },
    });
    expect(submitted.status).toBe(200);
    const { document } = (await submitted.json()) as DocumentResponse;

    const seen = await request(b, '/api/documents/doc-0013');
    expect(((await seen.json()) as DocumentResponse).document.status).toBe('in_review');
    expect(document.status).toBe('in_review');
  });

  it('keeps every write and a valid audit chain when instances write at the same time', async () => {
    const [a, b, c] = instances(3);
    if (!a || !b || !c) throw new Error('no instances');
    const request = visitor();
    await request(a, '/api/session'); // creates the workspace and the cookie

    const results = await Promise.all(
      [a, b, c].map((app, index) =>
        request(app, '/api/documents/doc-0002/comments', {
          body: { body: `Comment ${index + 1}` },
        }),
      ),
    );
    expect(results.map((response) => response.status)).toEqual([201, 201, 201]);

    const comments = (await (await request(a, '/api/documents/doc-0002/comments')).json()) as {
      items: { body: string }[];
    };
    for (const text of ['Comment 1', 'Comment 2', 'Comment 3']) {
      expect(comments.items.map((comment) => comment.body)).toContain(text);
    }
    const chain = (await (
      await request(b, '/api/audit/chain', { user: 'u-elif' })
    ).json()) as AuditChainResponse;
    expect(await verifyAuditChain(chain.items)).toMatchObject({ valid: true });
  });

  it('applies the document version check to what is stored, not what was loaded', async () => {
    const [a, b] = instances(2);
    if (!a || !b) throw new Error('no instances');
    const request = visitor();
    await request(a, '/api/session');

    const [first, second] = await Promise.all([
      request(a, '/api/documents/doc-0011/transitions', {
        user: 'u-sofia',
        body: { action: 'approve', expectedVersion: 2 },
      }),
      request(b, '/api/documents/doc-0011/transitions', {
        user: 'u-kenji',
        body: { action: 'request_changes', expectedVersion: 2, comment: 'Not yet.' },
      }),
    ]);
    // Exactly one wins; the other is told the document changed.
    expect([first.status, second.status].sort()).toEqual([200, 409]);
  });

  it('answers 503 BUSY when the store keeps refusing writes', async () => {
    const real = new MemorySnapshotStore(60 * 60 * 1000);
    const refusing: SnapshotStore = {
      load: (id) => real.load(id),
      replace: (id, data, token) => real.replace(id, data, token),
      // Creating the workspace works; every later write loses a race.
      save: (id, data, expected, next) =>
        expected === null ? real.save(id, data, expected, next) : Promise.resolve(false),
    };
    const [app] = instances(1, refusing);
    if (!app) throw new Error('no instance');
    const request = visitor();
    await request(app, '/api/session');

    const response = await request(app, '/api/documents/doc-0002/comments', {
      body: { body: 'Hello' },
    });
    expect(response.status).toBe(503);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe('BUSY');
  });
});
