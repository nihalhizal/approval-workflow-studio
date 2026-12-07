import { cn } from '@client/lib/cn';

/** Shared look of text inputs, selects and text areas. */
export function fieldClasses(invalid = false): string {
  return cn(
    'border-border-strong bg-surface text-ink placeholder:text-ink-subtle w-full rounded-md border px-3 text-sm',
    'focus-visible:border-accent',
    invalid && 'border-danger',
  );
}

export const labelClasses = 'text-ink block text-sm font-medium';
