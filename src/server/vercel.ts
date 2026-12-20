/**
 * Vercel Function entry: the same Hono API as the Node server, as a Node.js
 * request listener. `npm run build:vercel` bundles this file into
 * `.vercel/output/functions/api.func`.
 *
 * Function instances come and go, and a visitor's requests may reach any of
 * them. With Upstash Redis connected, workspaces live there and every instance
 * sees the same data. Without it they live in each instance's memory: the demo
 * works, but a workspace is lost when its instance stops, and instances do not
 * share workspaces (see "Storage" in the README).
 */
import { getRequestListener } from '@hono/node-server';
import { createApp } from './app.ts';
import { SECURITY_HEADERS } from './securityHeaders.ts';
import { vercelClientIp } from './rateLimit.ts';
import { createWorkspaceStore } from './storage.ts';

const { store, rateLimiter, kind } = createWorkspaceStore(process.env);
if (kind === 'memory') {
  console.warn(
    "[api] No Upstash Redis connection: workspaces are kept in this instance's memory only.",
  );
}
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
