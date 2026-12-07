import { Link } from 'react-router';
import { PageHeader } from '@client/components/PageHeader';
import { buttonClasses } from '@client/components/ui/buttonClasses';
import { EmptyState } from '@client/components/ui/states';

/** Shown for unknown ids and for drafts the persona may not see: the API does not tell them apart. */
export function DocumentNotFound() {
  return (
    <>
      <PageHeader title="Document not found" />
      <EmptyState
        title="This document does not exist or you cannot see it"
        action={
          <Link to="/" className={buttonClasses('secondary')}>
            Go to your inbox
          </Link>
        }
      >
        Drafts are visible only to their author and admins. Try switching to another demo user.
      </EmptyState>
    </>
  );
}
