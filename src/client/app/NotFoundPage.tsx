import { Link } from 'react-router';
import { PageHeader } from '@client/components/PageHeader';
import { buttonClasses } from '@client/components/ui/buttonClasses';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" description="There is no page at this address." />
      <Link to="/" className={buttonClasses('secondary')}>
        Go to your inbox
      </Link>
    </>
  );
}
