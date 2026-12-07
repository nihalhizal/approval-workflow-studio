import type { ReactNode } from 'react';
import { ApiError, errorMessage } from '@client/lib/api';
import { cn } from '@client/lib/cn';
import { Button } from './Button';
import { AlertIcon } from './icons';

/** Placeholder rows while content loads; announced once to screen readers. */
export function LoadingState({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="border-border bg-surface animate-pulse rounded-lg border p-4"
        >
          <div className="bg-surface-muted h-4 w-2/5 rounded" />
          <div className="bg-surface-muted mt-3 h-3 w-4/5 rounded" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  error,
  onRetry,
  className,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  // Retrying a request the server refused (4xx) would fail the same way.
  const canRetry = onRetry !== undefined && (!(error instanceof ApiError) || error.retryable);
  return (
    <div
      role="alert"
      className={cn('border-danger/30 bg-danger-soft rounded-lg border p-4 text-sm', className)}
    >
      <div className="flex gap-3">
        <AlertIcon className="text-danger mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-danger font-semibold">{title}</p>
          <p className="text-ink mt-1">{errorMessage(error)}</p>
          {canRetry && (
            <Button size="sm" className="mt-3" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="border-border-strong rounded-lg border border-dashed px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && (
        <div className="text-ink-muted mx-auto mt-1 max-w-prose text-sm">{children}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
