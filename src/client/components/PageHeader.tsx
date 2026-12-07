import { useEffect, useRef, type ReactNode } from 'react';
import { takeHeadingFocusRequest } from '@client/app/headingFocus';
import { useDocumentTitle } from '@client/lib/useDocumentTitle';

export const PAGE_HEADING_ID = 'page-heading';

/**
 * The page's single `<h1>`. Also sets the browser tab title, and is the
 * target the layout moves focus to after navigation.
 */
export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  useDocumentTitle(title);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takeHeadingFocusRequest()) headingRef.current?.focus();
  }, []);
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {meta && <div className="mb-2 flex flex-wrap items-center gap-2">{meta}</div>}
        <h1
          ref={headingRef}
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight text-balance outline-none"
        >
          {title}
        </h1>
        {description && <div className="text-ink-muted mt-1 max-w-prose">{description}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
