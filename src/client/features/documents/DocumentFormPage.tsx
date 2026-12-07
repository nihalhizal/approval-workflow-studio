import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { decide, decideCapability, describeDenial } from '@shared/domain/policy';
import { useAnnounce } from '@client/app/announcer';
import { PageHeader } from '@client/components/PageHeader';
import { buttonClasses } from '@client/components/ui/buttonClasses';
import { EmptyState, ErrorState, LoadingState } from '@client/components/ui/states';
import { ApiError } from '@client/lib/api';
import { useSession } from '@client/session/session';
import { useCreateDocument, useDocument, useUpdateDocument } from './api';
import { DocumentForm } from './DocumentForm';
import { EMPTY_VALUES, valuesFrom } from './formValues';
import { DocumentNotFound } from './DocumentNotFound';
import { BackLink } from './DocumentPage';

export function NewDocumentPage() {
  const { currentUser } = useSession();
  const create = useCreateDocument();
  const navigate = useNavigate();
  const announce = useAnnounce();
  const decision = decideCapability(currentUser, 'create_document');

  if (!decision.allowed) {
    return (
      <>
        <BackLink />
        <PageHeader title="New document" />
        <EmptyState
          title="You cannot create documents"
          action={
            <Link to="/documents" className={buttonClasses('secondary')}>
              Go to documents
            </Link>
          }
        >
          {describeDenial(decision)} Switch to a demo user with the Author role, such as Ada Okafor.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <BackLink />
      <PageHeader
        title="New document"
        description="It starts as a draft that only you and admins can see, until you submit it for review."
      />
      <DocumentForm
        initial={EMPTY_VALUES}
        submitLabel="Save draft"
        cancelTo="/documents"
        onSave={async ({ input }) => (await create.mutateAsync(input)).document.id}
        onSaved={(documentId) => {
          announce('Draft saved.');
          void navigate(`/documents/${documentId}`);
        }}
      />
    </>
  );
}

export function EditDocumentPage() {
  const { id = '' } = useParams();
  const query = useDocument(id);
  const update = useUpdateDocument(id);
  const { currentUser } = useSession();
  const navigate = useNavigate();
  const announce = useAnnounce();
  // Bumped to start the form again from the latest version after a conflict.
  const [formKey, setFormKey] = useState(0);

  if (query.isPending) return <LoadingState label="Loading document…" rows={3} />;
  if (query.isError) {
    return query.error instanceof ApiError && query.error.code === 'NOT_FOUND' ? (
      <DocumentNotFound />
    ) : (
      <ErrorState
        title="The document could not be loaded"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { document } = query.data;
  const backTo = `/documents/${document.id}`;
  const decision = decide(currentUser, 'edit', document);

  if (!decision.allowed) {
    return (
      <>
        <BackLink to={backTo} label="Back to document" />
        <PageHeader title={`Edit “${document.title}”`} />
        <EmptyState
          title="You cannot edit this document"
          action={
            <Link to={backTo} className={buttonClasses('secondary')}>
              Back to document
            </Link>
          }
        >
          {describeDenial(decision)}
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <BackLink to={backTo} label="Back to document" />
      <PageHeader
        title={`Edit “${document.title}”`}
        description="Saving stores a new revision. The status does not change."
      />
      <DocumentForm
        key={formKey}
        initial={valuesFrom(document)}
        version={document.version}
        submitLabel="Save changes"
        cancelTo={backTo}
        onSave={async ({ input, expectedVersion }) => {
          const saved = await update.mutateAsync({
            ...input,
            expectedVersion: expectedVersion ?? document.version,
          });
          return saved.document.id;
        }}
        onSaved={() => {
          announce('Changes saved.');
          void navigate(backTo);
        }}
        onLoadLatest={() => {
          void query.refetch().then(() => {
            setFormKey((key) => key + 1);
            announce('Loaded the latest version. Your changes were discarded.');
          });
        }}
      />
    </>
  );
}
