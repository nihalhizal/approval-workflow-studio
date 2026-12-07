import {
  USER_HEADER,
  isApiErrorBody,
  type ApiErrorBody,
  type ApiErrorCode,
  type ApiIssue,
} from '@shared/api';
import type { Role } from '@shared/domain/model';
import type { DenialReason } from '@shared/domain/policy';

export type ApiErrorKind = ApiErrorCode | 'NETWORK_ERROR' | 'UNEXPECTED_RESPONSE';

/** A failed API call, carrying the server's error details when it sent them. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorKind;
  readonly issues: readonly ApiIssue[];
  readonly reason: DenialReason | undefined;
  readonly requiredRole: Role | undefined;
  readonly currentVersion: number | undefined;

  constructor(
    status: number,
    code: ApiErrorKind,
    message: string,
    details?: ApiErrorBody['error'],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.issues = details?.issues ?? [];
    this.reason = details?.reason;
    this.requiredRole = details?.requiredRole;
    this.currentVersion = details?.currentVersion;
  }

  /** Whether trying again unchanged might succeed. */
  get retryable(): boolean {
    return this.code === 'NETWORK_ERROR' || this.status >= 500;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
  body?: unknown;
  /** The demo persona to act as. */
  userId?: string | undefined;
  signal?: AbortSignal | undefined;
}

/**
 * Calls the API and returns its JSON. Every failure — network, HTTP error or
 * a body that is not JSON — becomes an `ApiError`, so callers handle one type.
 * Aborts are passed through unchanged.
 */
export async function apiRequest<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (options.userId !== undefined) headers.set(USER_HEADER, options.userId);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers,
      credentials: 'same-origin',
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.');
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ApiError(
      res.status,
      'UNEXPECTED_RESPONSE',
      'The server sent an unexpected response.',
    );
  }

  if (!res.ok) {
    if (isApiErrorBody(body)) {
      throw new ApiError(res.status, body.error.code, body.error.message, body.error);
    }
    throw new ApiError(res.status, 'UNEXPECTED_RESPONSE', `Request failed (${res.status}).`);
  }
  return body as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Please try again.';
}
