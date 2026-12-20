import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { parse, serialize } from 'hono/utils/cookie';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import * as z from 'zod/mini';
import {
  API_ROUTES,
  USER_HEADER,
  type ActivityResponse,
  type ApiErrorBody,
  type ApiIssue,
  type AuditChainResponse,
  type AuditListResponse,
  type AuditVerifyResponse,
  type CommentListResponse,
  type CommentResponse,
  type UserListResponse,
  type UserResponse,
  type DocumentResponse,
  type HealthResponse,
  type RevisionListResponse,
  type SessionResponse,
} from '../shared/api.ts';
import { describeDenial } from '../shared/domain/policy.ts';
import {
  commentSchema,
  documentContentSchema,
  roleChangeSchema,
  transitionSchema,
  updateDocumentSchema,
  type User,
} from '../shared/documents.ts';
import { parseAuditParams, parseDocumentListParams, toIssues } from '../shared/queries.ts';
import { DEFAULT_USER_ID } from './seed/content.ts';
import type { ServiceError, ServiceResult } from './service.ts';
import { WriteContentionError } from './repository/snapshot.ts';
import { RateLimitedError, type RateLimiter } from './rateLimit.ts';
import {
  WorkspaceRegistry,
  isWorkspaceId,
  type Workspace,
  type WorkspaceStore,
} from './workspaces.ts';

export const WORKSPACE_COOKIE = 'aws_workspace';
/** Request bodies are small JSON documents; anything larger is refused before parsing. */
export const MAX_BODY_BYTES = 64 * 1024;

export interface AppOptions {
  registry?: WorkspaceStore;
  /** Called for unexpected errors; defaults to `console.error`. */
  onUnexpectedError?: (error: unknown) => void;
  /**
   * Limits new workspaces per client. `clientKey` identifies the client (its IP
   * address, from a header only a trusted proxy can set); when it returns null,
   * the request is not limited. Without this option nothing is limited.
   */
  workspaceCreationLimit?: {
    limiter: RateLimiter;
    clientKey: (request: Request) => string | null;
  };
}

type Env = { Variables: { workspace: Workspace } };
type Ctx = Context<Env>;

// The shared schemas use Zod's mini build, which has no messages built in. API
// clients get English validation messages; the browser bundle stays without them.
z.config(z.locales.en());

/** HTTP API. Runtime-agnostic: used by the Node server and the serverless entry. */
export function createApp({
  registry = new WorkspaceRegistry(),
  onUnexpectedError = console.error,
  workspaceCreationLimit,
}: AppOptions = {}): Hono<Env> {
  const app = new Hono<Env>();

  app.get(API_ROUTES.health, (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json<HealthResponse>({ status: 'ok' });
  });

  // Every other API response is specific to one workspace and user.
  app.use('/api/*', async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });

  const checkCreationLimit = async (request: Request): Promise<void> => {
    if (!workspaceCreationLimit) return;
    const key = workspaceCreationLimit.clientKey(request);
    if (key === null) return;
    const result = await workspaceCreationLimit.limiter.take(key);
    if (!result.allowed) throw new RateLimitedError(result.retryAfterSeconds);
  };

  app.use('/api/*', async (c, next) => {
    if (c.req.path === API_ROUTES.health) return next();
    const cookie = parse(c.req.header('Cookie') ?? '', WORKSPACE_COOKIE)[WORKSPACE_COOKIE];
    const { workspace, created } = await registry.resolve(
      cookie !== undefined && isWorkspaceId(cookie) ? cookie : undefined,
      { beforeCreate: () => checkCreationLimit(c.req.raw) },
    );
    c.set('workspace', workspace);
    await next();
    // Appended to whatever response the route produced — error responses included — and
    // re-issued every time, so an active visitor's cookie lives as long as the workspace.
    c.res.headers.append(
      'Set-Cookie',
      serialize(WORKSPACE_COOKIE, workspace.id, {
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
        secure: new URL(c.req.url).protocol === 'https:',
        maxAge: Math.floor(registry.ttlMs / 1000),
      }),
    );
    if (created) c.res.headers.set('X-Workspace-Created', 'true');
  });

  app.use(
    '/api/*',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () =>
        errorResponse(413, {
          code: 'PAYLOAD_TOO_LARGE',
          message: `Request bodies are limited to ${MAX_BODY_BYTES / 1024} KB.`,
        }),
    }),
  );

  // ── Session ────────────────────────────────────────────────────────────

  const session = async (c: Ctx, workspace: Workspace) =>
    c.json<SessionResponse>({
      workspaceId: workspace.id,
      expiresAt: new Date(workspace.expiresAt).toISOString(),
      users: await workspace.service.listUsers(),
      defaultUserId: DEFAULT_USER_ID,
    });

  app.get(API_ROUTES.session, (c) => session(c, c.var.workspace));

  app.post(API_ROUTES.workspaceReset, async (c) =>
    session(c, await registry.reset(c.var.workspace.id)),
  );

  // ── Users ──────────────────────────────────────────────────────────────

  app.get(API_ROUTES.users, async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    return c.json<UserListResponse>({ items: await c.var.workspace.service.listUsers() });
  });

  app.patch('/api/users/:id/roles', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const body = await readBody(c, roleChangeSchema);
    if (body instanceof Response) return body;
    const result = await c.var.workspace.service.changeRoles(actor, c.req.param('id'), body.roles);
    return respond(c, result, (user): UserResponse => ({ user }), 'User');
  });

  // ── Documents ──────────────────────────────────────────────────────────

  app.get(API_ROUTES.documents, async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const parsed = parseDocumentListParams(new URL(c.req.url).searchParams);
    if (!parsed.success) return validationError(parsed.issues);
    return c.json(await c.var.workspace.service.listDocuments(actor, parsed.query));
  });

  app.post(API_ROUTES.documents, async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const body = await readBody(c, documentContentSchema);
    if (body instanceof Response) return body;
    const result = await c.var.workspace.service.createDocument(actor, body);
    return respond(c, result, (document): DocumentResponse => ({ document }), 'Document', 201);
  });

  app.get('/api/documents/:id', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const result = await c.var.workspace.service.getDocument(actor, c.req.param('id'));
    return respond(c, result, (document): DocumentResponse => ({ document }), 'Document');
  });

  app.put('/api/documents/:id', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const body = await readBody(c, updateDocumentSchema);
    if (body instanceof Response) return body;
    const { expectedVersion, ...content } = body;
    const result = await c.var.workspace.service.updateDocument(
      actor,
      c.req.param('id'),
      expectedVersion,
      content,
    );
    return respond(c, result, (document): DocumentResponse => ({ document }), 'Document');
  });

  app.post('/api/documents/:id/transitions', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const body = await readBody(c, transitionSchema);
    if (body instanceof Response) return body;
    const result = await c.var.workspace.service.transition(actor, c.req.param('id'), body);
    return respond(c, result, (document): DocumentResponse => ({ document }), 'Document');
  });

  app.get('/api/documents/:id/revisions', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const result = await c.var.workspace.service.listRevisions(actor, c.req.param('id'));
    return respond(c, result, (items): RevisionListResponse => ({ items }), 'Document');
  });

  app.get('/api/documents/:id/comments', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const result = await c.var.workspace.service.listComments(actor, c.req.param('id'));
    return respond(c, result, (items): CommentListResponse => ({ items }), 'Document');
  });

  app.post('/api/documents/:id/comments', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const body = await readBody(c, commentSchema);
    if (body instanceof Response) return body;
    const result = await c.var.workspace.service.addComment(actor, c.req.param('id'), body.body);
    return respond(c, result, (comment): CommentResponse => ({ comment }), 'Document', 201);
  });

  app.get('/api/documents/:id/activity', async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const result = await c.var.workspace.service.listActivity(actor, c.req.param('id'));
    return respond(c, result, (items): ActivityResponse => ({ items }), 'Document');
  });

  // ── Audit ──────────────────────────────────────────────────────────────

  app.get(API_ROUTES.audit, async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const parsed = parseAuditParams(new URL(c.req.url).searchParams);
    if (!parsed.success) return validationError(parsed.issues);
    const result = await c.var.workspace.service.listAudit(actor, parsed.query);
    return respond(c, result, (page): AuditListResponse => page, 'Audit log');
  });

  app.get(API_ROUTES.auditChain, async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const result = await c.var.workspace.service.auditChain(actor);
    return respond(c, result, (items): AuditChainResponse => ({ items }), 'Audit log');
  });

  app.get(API_ROUTES.auditVerify, async (c) => {
    const actor = await currentUser(c);
    if (actor instanceof Response) return actor;
    const result = await c.var.workspace.service.verifyAudit(actor);
    return respond(c, result, (verification): AuditVerifyResponse => verification, 'Audit log');
  });

  // ── Fallbacks ──────────────────────────────────────────────────────────

  app.all('/api/*', (c) => {
    const path = new URL(c.req.url).pathname;
    return c.req.method === 'GET' || c.req.method === 'HEAD'
      ? errorResponse(404, { code: 'NOT_FOUND', message: `No API route for GET ${path}` })
      : errorResponse(405, {
          code: 'METHOD_NOT_ALLOWED',
          message: `No API route for ${c.req.method} ${path}`,
        });
  });

  app.onError((error) => {
    if (error instanceof WriteContentionError) {
      return errorResponse(503, { code: 'BUSY', message: error.message });
    }
    if (error instanceof RateLimitedError) {
      const response = errorResponse(429, { code: 'RATE_LIMITED', message: error.message });
      response.headers.set('Retry-After', String(error.retryAfterSeconds));
      return response;
    }
    onUnexpectedError(error);
    // Never leak internals (stack traces, messages) to clients.
    return errorResponse(500, { code: 'INTERNAL_ERROR', message: 'Something went wrong.' });
  });

  return app;
}

/**
 * The acting user, from the demo header. Roles always come from the
 * workspace's own user store. A custom header also means a cross-site form or
 * link cannot make these requests: browsers send custom headers cross-origin
 * only after a CORS preflight, which this API does not allow.
 */
async function currentUser(c: Ctx): Promise<User | Response> {
  const id = c.req.header(USER_HEADER);
  const user = id === undefined ? undefined : await c.var.workspace.service.getUser(id);
  return (
    user ??
    errorResponse(401, {
      code: 'UNAUTHENTICATED',
      message: `Choose a demo user: send a known user id in the ${USER_HEADER} header.`,
    })
  );
}

async function readBody<S extends z.ZodMiniType>(
  c: Ctx,
  schema: S,
): Promise<z.output<S> | Response> {
  const contentType = c.req.header('Content-Type') ?? '';
  if (!/^application\/json\b/i.test(contentType)) {
    return errorResponse(415, {
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Send the request body as application/json.',
    });
  }
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    return validationError([{ path: '', message: 'The body is not valid JSON.' }]);
  }
  const result = schema.safeParse(json);
  return result.success ? result.data : validationError(toIssues(result.error.issues));
}

function respond<T>(
  c: Ctx,
  result: ServiceResult<T>,
  toBody: (value: T) => object,
  subject: string,
  status: 200 | 201 = 200,
): Response {
  if (result.ok) return c.json(toBody(result.value), status);
  return serviceErrorResponse(result.error, subject);
}

function serviceErrorResponse(error: ServiceError, subject: string): Response {
  switch (error.code) {
    case 'not_found':
      return errorResponse(404, { code: 'NOT_FOUND', message: `${subject} not found.` });
    case 'forbidden':
      return errorResponse(403, {
        code: 'FORBIDDEN',
        message: describeDenial({ ...error, allowed: false }) ?? 'Not allowed.',
        reason: error.reason,
        ...(error.requiredRole === undefined ? {} : { requiredRole: error.requiredRole }),
      });
    case 'version_conflict':
      return errorResponse(409, {
        code: 'VERSION_CONFLICT',
        message: 'Someone else changed this document. Reload it to see the latest version.',
        currentVersion: error.currentVersion,
      });
    case 'comment_required':
      return errorResponse(422, {
        code: 'COMMENT_REQUIRED',
        message: 'Add a comment that explains what needs to change.',
      });
    case 'invalid_action':
      return validationError([{ path: 'action', message: 'Unknown workflow action.' }]);
    case 'last_admin':
      return errorResponse(422, {
        code: 'LAST_ADMIN',
        message: 'The workspace needs at least one admin.',
      });
    case 'limit_reached':
      return errorResponse(422, { code: 'LIMIT_REACHED', message: error.message });
  }
}

function validationError(issues: ApiIssue[]): Response {
  return errorResponse(400, {
    code: 'VALIDATION_FAILED',
    message: 'The request is invalid.',
    issues,
  });
}

export function errorResponse(
  status: ContentfulStatusCode,
  error: ApiErrorBody['error'],
): Response {
  const body: ApiErrorBody = { error };
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' },
  });
}
