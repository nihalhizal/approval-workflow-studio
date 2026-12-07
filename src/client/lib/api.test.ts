import { describe, expect, it, vi } from 'vitest';
import { ApiError, fetchJson } from './api';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchJson', () => {
  it('returns the parsed body on success', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ status: 'ok' }));

    await expect(fetchJson('/api/health')).resolves.toEqual({ status: 'ok' });
  });

  it('turns an API error body into an ApiError with its code', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ error: { code: 'NOT_FOUND', message: 'No such document' } }, 404),
    );

    const error = await fetchJson('/api/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'No such document' });
  });

  it('reports non-JSON responses as unexpected', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>', { status: 502 }));

    await expect(fetchJson('/api/x')).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('reports network failures', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(fetchJson('/api/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('lets aborts through untouched', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(abort);

    await expect(fetchJson('/api/x')).rejects.toBe(abort);
  });
});
