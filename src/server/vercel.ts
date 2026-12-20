/**
 * Vercel Function entry: the same Hono API as the Node server, as a Node.js
 * request listener. `npm run build:vercel` bundles this file into
 * `.vercel/output/functions/api.func`.
 *
 * Function instances come and go, and a visitor's requests may reach any of
 * them, so workspaces must live outside the process: in Upstash Redis.
 */
import { getRequestListener } from '@hono/node-server';
import { createApp } from './app.ts';
import { SECURITY_HEADERS } from './securityHeaders.ts';
import { vercelClientIp } from './rateLimit.ts';
import { createWorkspaceStore } from './storage.ts';

const { store, rateLimiter } = createWorkspaceStore(process.env, { requireDurable: true });
const app = createApp({
  registry: store,
  // Behind Vercel the client IP comes from a header the platform sets itself.
  workspaceCreationLimit: { limiter: rateLimiter, clientKey: vercelClientIp },
});

export default getRequestListener(async (request) => {
  const response = await app.fetch(request);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
});
