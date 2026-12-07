import type { ReactNode } from 'react';
import type { DocumentStatus } from '@shared/domain/model';
import { cn } from '@client/lib/cn';
import { STATUS_META, type Tone } from '@client/lib/labels';

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'border-border-strong bg-surface-muted text-ink-muted',
  info: 'border-info/25 bg-info-soft text-info',
  warning: 'border-warning/25 bg-warning-soft text-warning',
  accent: 'border-accent/25 bg-accent-soft text-accent-strong',
  success: 'border-success/25 bg-success-soft text-success',
  muted: 'border-border-strong border-dashed bg-surface text-ink-muted',
};

const DOT_CLASSES: Record<Tone, string> = {
  neutral: 'bg-ink-subtle',
  info: 'bg-info',
  warning: 'bg-warning',
  accent: 'bg-accent',
  success: 'bg-success',
  muted: 'bg-border-strong',
};

export function Badge({
  tone = 'neutral',
  dot = false,
  children,
  className,
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {dot && (
        <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOT_CLASSES[tone])} />
      )}
      {children}
    </span>
  );
}

/** The status as text and colour — never colour alone. */
export function StatusBadge({ status }: { status: DocumentStatus }) {
  const { label, tone } = STATUS_META[status];
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}
