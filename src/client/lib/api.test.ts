import { describe, expect, it, vi } from 'vitest';
import { USER_HEADER } from '@shared/api';
import { ApiError, apiRequest } from './api';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('apiRequest', () => {
  it('sends the persona header and a JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/x', { method: 'PUT', body: { a: 1 }, userId: 'u-ada' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(url).toBe('/api/x');
    expect(init.method).toBe('PUT');
    expect(init.body).toBe('{"a":1}');
    expect(headers.get(USER_HEADER)).toBe('u-ada');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('defaults to GET without a body and POST with one', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json({})));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/a');
    await apiRequest('/api/b', { body: {} });
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBe('GET');
    expect((fetchMock.mock.calls[1] as [string, RequestInit])[1].method).toBe('POST');
  });

  it('carries the server error details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(
          {
            error: {
              code: 'FORBIDDEN',
              message: 'You need the Reviewer role to do this.',
              reason: 'missing_role',
              requiredRole: 'reviewer',
            },
          },
          403,
        ),
      ),
    );

    const error = await apiRequest('/api/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      reason: 'missing_role',
      requiredRole: 'reviewer',
      retryable: false,
    });
  });

  it('keeps conflict versions and validation issues', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          json({ error: { code: 'VERSION_CONFLICT', message: 'x', currentVersion: 4 } }, 409),
        )
        .mockResolvedValueOnce(
          json(
            {
              error: {
                code: 'VALIDATION_FAILED',
                message: 'x',
                issues: [{ path: 'title', message: 'Too short' }],
              },
            },
            400,
          ),
        ),
    );

    await expect(apiRequest('/api/x')).rejects.toMatchObject({ currentVersion: 4 });
    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      issues: [{ path: 'title', message: 'Too short' }],
    });
  });

  it('reports non-JSON responses as unexpected and retryable when 5xx', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 502 })));

    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_RESPONSE',
      retryable: true,
    });
  });

  it('reports network failures as retryable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });
  });

  it('lets aborts through untouched', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));

    await expect(apiRequest('/api/x')).rejects.toBe(abort);
  });
});
