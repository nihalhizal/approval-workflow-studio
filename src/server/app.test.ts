// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  USER_HEADER,
  type ApiErrorBody,
  type AuditListResponse,
  type DocumentListResponse,
  type DocumentResponse,
  type HealthResponse,
  type SessionResponse,
} from '../shared/api.ts';
import { MAX_BODY_BYTES, WORKSPACE_COOKIE, createApp } from './app.ts';
import { WorkspaceRegistry } from './workspaces.ts';

const NEW_DOC = {
  title: 'Desk Sharing Guideline',
  summary: 'How shared desks work.',
  body: 'Clear the desk at the end of the day.',
  category: 'guideline',
  tags: ['Office', 'office', ' desks '],
};

/** A client that keeps its workspace cookie between requests, like a browser. */
function client(app = createApp({ registry: new WorkspaceRegistry() })) {
  let cookie: string | undefined;
  const request = async (
    path: string,
    {
      user,
      body,
      method,
      headers = {},
    }: { user?: string; body?: unknown; method?: string; headers?: Record<string, string> } = {},
  ) => {
    const init: RequestInit = {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(user ? { [USER_HEADER]: user } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: `${WORKSPACE_COOKIE}=${cookie}` } : {}),
        ...headers,
      },
      ...(body === undefined
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    };
    const res = await app.request(path, init);
    const set = res.headers.get('Set-Cookie');
    const match = set?.match(new RegExp(`${WORKSPACE_COOKIE}=([^;]+)`));
    if (match?.[1]) cookie = match[1];
    return res;
  };
  return { app, request, cookie: () => cookie };
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('health and fallbacks', () => {
  it('reports health without creating a workspace', async () => {
    const res = await createApp().request('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(await json<HealthResponse>(res)).toEqual({ status: 'ok' });
  });

  it('answers unknown routes with JSON 404 and 405', async () => {
    const { request } = client();
    const get = await request('/api/nope');
    const post = await request('/api/health', { body: {} });
    expect(get.status).toBe(404);
    expect((await json<ApiErrorBody>(get)).error.code).toBe('NOT_FOUND');
    expect(post.status).toBe(405);
  });

  it('hides internal errors from clients', async () => {
    const onUnexpectedError = vi.fn();
    const registry = new WorkspaceRegistry();
    vi.spyOn(registry, 'resolve').mockRejectedValue(new Error('secret detail'));
    const res = await createApp({ registry, onUnexpectedError }).request('/api/session');

    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('secret detail');
    expect(onUnexpectedError).toHaveBeenCalledOnce();
  });
});

describe('workspace session', () => {
  it('issues an HttpOnly workspace cookie and keeps using it', async () => {
    const { request, cookie } = client();
    const first = await request('/api/session');
    const setCookie = first.headers.get('Set-Cookie') ?? '';

    expect(first.status).toBe(200);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(first.headers.get('Cache-Control')).toBe('no-store');
    const session = await json<SessionResponse>(first);
    expect(session.workspaceId).toBe(cookie());
    expect(session.users.map((u) => u.id)).toContain(session.defaultUserId);

    const second = await json<SessionResponse>(await request('/api/session'));
    expect(second.workspaceId).toBe(session.workspaceId);
  });

  it('keeps two visitors apart', async () => {
    const app = createApp({ registry: new WorkspaceRegistry() });
    const a = client(app);
    const b = client(app);
    await a.request('/api/documents', { user: 'u-ada', body: NEW_DOC });

    const listA = await json<DocumentListResponse>(
      await a.request('/api/documents', { user: 'u-ada' }),
    );
    const listB = await json<DocumentListResponse>(
      await b.request('/api/documents', { user: 'u-ada' }),
    );
    expect(listA.total).toBe(listB.total + 1);
  });

  it('resets the workspace to the seed data', async () => {
    const { request } = client();
    const before = await json<DocumentListResponse>(
      await request('/api/documents', { user: 'u-ada' }),
    );
    await request('/api/documents', { user: 'u-ada', body: NEW_DOC });

    const reset = await request('/api/workspace/reset', { method: 'POST' });
    expect(reset.status).toBe(200);
    const after = await json<DocumentListResponse>(
      await request('/api/documents', { user: 'u-ada' }),
    );
    expect(after.total).toBe(before.total);
  });

  it('requires a known demo user for data routes, and still sets the cookie', async () => {
    const { request } = client();
    const missing = await request('/api/documents');
    const unknown = await request('/api/documents', { user: 'u-ghost' });

    expect(missing.status).toBe(401);
    expect(missing.headers.get('Set-Cookie')).toContain(WORKSPACE_COOKIE);
    expect(unknown.status).toBe(401);
    expect((await json<ApiErrorBody>(unknown)).error.code).toBe('UNAUTHENTICATED');
  });
});

describe('documents API', () => {
  it('creates a document from normalized input', async () => {
    const { request } = client();
    const res = await request('/api/documents', { user: 'u-ada', body: NEW_DOC });

    expect(res.status).toBe(201);
    const { document } = await json<DocumentResponse>(res);
    expect(document).toMatchObject({
      title: NEW_DOC.title,
      tags: ['office', 'desks'],
      status: 'draft',
      version: 1,
    });
    const fetched = await request(`/api/documents/${document.id}`, { user: 'u-ada' });
    expect((await json<DocumentResponse>(fetched)).document).toEqual(document);
  });

  it('explains validation failures per field', async () => {
    const { request } = client();
    const res = await request('/api/documents', {
      user: 'u-ada',
      body: { ...NEW_DOC, title: 'x', category: 'memo' },
    });

    expect(res.status).toBe(400);
    const { error } = await json<ApiErrorBody>(res);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.issues?.map((issue) => issue.path).sort()).toEqual(['category', 'title']);
    expect(error.issues?.every((issue) => issue.message.length > 0)).toBe(true);
  });

  it('rejects bodies that are not JSON, malformed or too large', async () => {
    const { request } = client();
    const form = await request('/api/documents', {
      user: 'u-ada',
      body: 'title=x',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const broken = await request('/api/documents', { user: 'u-ada', body: '{"title":' });
    const huge = await request('/api/documents', {
      user: 'u-ada',
      body: { ...NEW_DOC, body: 'x'.repeat(MAX_BODY_BYTES + 1) },
    });

    expect(form.status).toBe(415);
    expect(broken.status).toBe(400);
    expect(huge.status).toBe(413);
  });

  it('walks the workflow over HTTP, with conflicts and permissions', async () => {
    const { request } = client();
    const { document } = await json<DocumentResponse>(
      await request('/api/documents', { user: 'u-ada', body: NEW_DOC }),
    );
    const transitions = `/api/documents/${document.id}/transitions`;

    // Another user cannot see the draft at all.
    expect((await request(`/api/documents/${document.id}`, { user: 'u-sofia' })).status).toBe(404);

    const submitted = await request(transitions, {
      user: 'u-ada',
      body: { action: 'submit', expectedVersion: 1 },
    });
    expect(submitted.status).toBe(200);

    const selfApproval = await request(transitions, {
      user: 'u-ada',
      body: { action: 'approve', expectedVersion: 2 },
    });
    expect(selfApproval.status).toBe(403);
    expect((await json<ApiErrorBody>(selfApproval)).error).toMatchObject({
      code: 'FORBIDDEN',
      reason: 'missing_role',
      requiredRole: 'reviewer',
      message: 'You need the Reviewer role to do this.',
    });

    const noComment = await request(transitions, {
      user: 'u-sofia',
      body: { action: 'request_changes', expectedVersion: 2 },
    });
    expect(noComment.status).toBe(422);
    expect((await json<ApiErrorBody>(noComment)).error.code).toBe('COMMENT_REQUIRED');

    const approved = await request(transitions, {
      user: 'u-sofia',
      body: { action: 'approve', expectedVersion: 2, comment: 'Fine.' },
    });
    expect((await json<DocumentResponse>(approved)).document.status).toBe('approved');

    // A second reviewer acting on what they saw before the approval.
    const stale = await request(transitions, {
      user: 'u-kenji',
      body: { action: 'request_changes', expectedVersion: 2, comment: 'Wait' },
    });
    expect(stale.status).toBe(409);
    expect((await json<ApiErrorBody>(stale)).error).toMatchObject({
      code: 'VERSION_CONFLICT',
      currentVersion: 3,
    });

    const unknown = await request(transitions, {
      user: 'u-priya',
      body: { action: 'teleport', expectedVersion: 3 },
    });
    expect(unknown.status).toBe(400);

    const activity = await json<{ items: unknown[] }>(
      await request(`/api/documents/${document.id}/activity`, { user: 'u-priya' }),
    );
    expect(activity.items).toHaveLength(3);
  });

  it('updates content with optimistic concurrency', async () => {
    const { request } = client();
    const { document } = await json<DocumentResponse>(
      await request('/api/documents', { user: 'u-ada', body: NEW_DOC }),
    );
    const path = `/api/documents/${document.id}`;
    const edit = { ...NEW_DOC, body: 'Updated.', expectedVersion: 1 };

    const ok = await request(path, { user: 'u-ada', method: 'PUT', body: edit });
    expect((await json<DocumentResponse>(ok)).document).toMatchObject({ version: 2, revision: 2 });
    const conflict = await request(path, { user: 'u-ada', method: 'PUT', body: edit });
    expect(conflict.status).toBe(409);

    const revisions = await json<{ items: unknown[] }>(
      await request(`${path}/revisions`, { user: 'u-ada' }),
    );
    expect(revisions.items).toHaveLength(2);
  });

  it('filters, sorts and paginates the list from query parameters', async () => {
    const { request } = client();
    const res = await request('/api/documents?status=published&sort=title_asc&pageSize=2&page=1', {
      user: 'u-elif',
    });
    const list = await json<DocumentListResponse>(res);

    expect(list.items).toHaveLength(2);
    expect(list.items.every((d) => d.status === 'published')).toBe(true);
    expect(list.total).toBe(list.statusCounts.published);

    const invalid = await request('/api/documents?status=lost&page=0', { user: 'u-elif' });
    expect(invalid.status).toBe(400);
    expect((await json<ApiErrorBody>(invalid)).error.issues?.map((i) => i.path)).toEqual([
      'status.0',
      'page',
    ]);
  });

  it('adds and lists comments', async () => {
    const { request } = client();
    const list = await json<DocumentListResponse>(
      await request('/api/documents?status=in_review', { user: 'u-sofia' }),
    );
    const id = list.items[0]?.id ?? '';

    const added = await request(`/api/documents/${id}/comments`, {
      user: 'u-sofia',
      body: { body: '  Reviewing today.  ' },
    });
    expect(added.status).toBe(201);
    const comments = await json<{ items: { body: string }[] }>(
      await request(`/api/documents/${id}/comments`, { user: 'u-sofia' }),
    );
    expect(comments.items.at(-1)?.body).toBe('Reviewing today.');
  });
});

describe('users and audit API', () => {
  it('lets admins change roles, but not remove the last admin', async () => {
    const { request } = client();
    const changed = await request('/api/users/u-nora/roles', {
      user: 'u-elif',
      method: 'PATCH',
      body: { roles: ['author'] },
    });
    expect(changed.status).toBe(200);

    const lastAdmin = await request('/api/users/u-elif/roles', {
      user: 'u-elif',
      method: 'PATCH',
      body: { roles: [] },
    });
    expect(lastAdmin.status).toBe(422);

    const notAdmin = await request('/api/users/u-nora/roles', {
      user: 'u-ada',
      method: 'PATCH',
      body: { roles: ['admin'] },
    });
    expect(notAdmin.status).toBe(403);
  });

  it('serves the audit log, chain and verification to admins only', async () => {
    const { request } = client();
    expect((await request('/api/audit', { user: 'u-sofia' })).status).toBe(403);

    const page = await json<AuditListResponse>(
      await request('/api/audit?type=document.transitioned&pageSize=5', { user: 'u-elif' }),
    );
    expect(page.items).toHaveLength(5);
    expect(page.items.every((e) => e.payload.type === 'document.transitioned')).toBe(true);

    const chain = await json<{ items: unknown[] }>(
      await request('/api/audit/chain', { user: 'u-elif' }),
    );
    const verify = await json<{ valid: boolean; count: number }>(
      await request('/api/audit/verify', { user: 'u-elif' }),
    );
    expect(verify).toMatchObject({ valid: true, count: chain.items.length });

    expect((await request('/api/audit?type=bogus', { user: 'u-elif' })).status).toBe(400);
  });
});
