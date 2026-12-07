import { Link } from 'react-router';
import { buttonClasses } from '@client/components/ui/buttonClasses';
import { ChevronLeftIcon, ChevronRightIcon } from '@client/components/ui/icons';
import { cn } from '@client/lib/cn';

/** Previous / next links with the current position. Pages are addressable URLs. */
export function Pagination({
  page,
  pageCount,
  hrefFor,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-4">
      <PageLink to={page > 1 ? hrefFor(page - 1) : null} page={page - 1} direction="previous" />
      <span className="text-ink-muted text-sm tabular-nums">
        Page {page} of {pageCount}
      </span>
      <PageLink to={page < pageCount ? hrefFor(page + 1) : null} page={page + 1} direction="next" />
    </nav>
  );
}

function PageLink({
  to,
  page,
  direction,
}: {
  to: string | null;
  page: number;
  direction: 'previous' | 'next';
}) {
  const content =
    direction === 'previous' ? (
      <>
        <ChevronLeftIcon />
        Previous
      </>
    ) : (
      <>
        Next
        <ChevronRightIcon />
      </>
    );
  if (to === null) {
    // Not a link: there is nowhere to go. Kept in place so the layout does not jump.
    return (
      <span
        aria-hidden="true"
        className={cn(
          buttonClasses('secondary', 'sm'),
          'text-ink-muted bg-surface-muted border-border hover:bg-surface-muted',
        )}
      >
        {content}
      </span>
    );
  }
  return (
    <Link
      to={to}
      className={buttonClasses('secondary', 'sm')}
      aria-label={`${direction === 'previous' ? 'Previous' : 'Next'} page, page ${page}`}
    >
      {content}
    </Link>
  );
}
