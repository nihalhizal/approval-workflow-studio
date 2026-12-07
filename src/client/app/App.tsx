import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router';
import { DocumentListPage } from '@client/features/documents/DocumentListPage';
import { DocumentPage } from '@client/features/documents/DocumentPage';
import { EditDocumentPage, NewDocumentPage } from '@client/features/documents/DocumentFormPage';
import { AuditPage } from '@client/features/audit/AuditPage';
import { InboxPage } from '@client/features/inbox/InboxPage';
import { PeoplePage } from '@client/features/people/PeoplePage';
import { SessionProvider } from '@client/session/SessionProvider';
import { AnnouncerProvider } from './announcer';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';
import { createQueryClient } from './queryClient';

/**
 * A data router, so the editor can block navigation while it has unsaved
 * changes (`useBlocker`). Data loading stays in TanStack Query; no loaders.
 */
const routes: RouteObject[] = [
  {
    Component: AppLayout,
    children: [
      { index: true, Component: InboxPage },
      { path: 'documents', Component: DocumentListPage },
      { path: 'documents/new', Component: NewDocumentPage },
      { path: 'documents/:id', Component: DocumentPage },
      { path: 'documents/:id/edit', Component: EditDocumentPage },
      { path: 'people', Component: PeoplePage },
      { path: 'audit', Component: AuditPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export function App({ queryClient }: { queryClient?: QueryClient }) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  // One router per app instance (tests render several apps in one page).
  const [router] = useState(() => createBrowserRouter(routes));
  return (
    <QueryClientProvider client={client}>
      <AnnouncerProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </AnnouncerProvider>
    </QueryClientProvider>
  );
}
