/**
 * HTTP contract shared by the API server and the browser client.
 * Both sides import these types, so a change here is a compile error on both.
 */
export const API_ROUTES = {
  health: '/api/health',
} as const;

export interface HealthResponse {
  status: 'ok';
}

export type ApiErrorCode = 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
  };
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const { error } = value;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}
