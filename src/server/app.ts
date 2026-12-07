import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  API_ROUTES,
  type ApiErrorBody,
  type ApiErrorCode,
  type HealthResponse,
} from '../shared/api.ts';

export interface AppOptions {
  /** Called for unexpected errors; defaults to `console.error`. */
  onUnexpectedError?: (error: unknown) => void;
}

/** HTTP API. Runtime-agnostic: used by the Node server and, later, the serverless entry. */
export function createApp({ onUnexpectedError = console.error }: AppOptions = {}): Hono {
  const app = new Hono();

  app.get(API_ROUTES.health, (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json<HealthResponse>({ status: 'ok' });
  });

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
    onUnexpectedError(error);
    // Never leak internals (stack traces, messages) to clients.
    return errorResponse(500, { code: 'INTERNAL_ERROR', message: 'Something went wrong.' });
  });

  return app;
}

export function errorResponse(
  status: ContentfulStatusCode,
  error: { code: ApiErrorCode; message: string },
): Response {
  const body: ApiErrorBody = { error };
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' },
  });
}
