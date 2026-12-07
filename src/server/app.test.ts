// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ApiErrorBody, HealthResponse } from '../shared/api.ts';
import { createApp } from './app.ts';

describe('API app', () => {
  it('reports health without caching', async () => {
    const res = await createApp().request('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual<HealthResponse>({ status: 'ok' });
  });

  it('answers unknown GET routes with a JSON 404', async () => {
    const res = await createApp().request('/api/nope');

    expect(res.status).toBe(404);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('answers unknown write routes with a JSON 405', async () => {
    const res = await createApp().request('/api/health', { method: 'POST' });

    expect(res.status).toBe(405);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.code).toBe('METHOD_NOT_ALLOWED');
  });
});
