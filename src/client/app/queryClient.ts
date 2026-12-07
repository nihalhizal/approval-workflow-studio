import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@client/lib/api';

/** Retries only failures that might go away on their own: network errors and 5xx. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < 2 && error instanceof ApiError && error.retryable;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: shouldRetry },
      mutations: { retry: false },
    },
  });
}
