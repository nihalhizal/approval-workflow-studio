import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { DocumentPage } from '@client/features/documents/DocumentPage';
import { InboxPage } from '@client/features/inbox/InboxPage';
import { SessionProvider } from '@client/session/SessionProvider';
import { AnnouncerProvider } from './announcer';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';
import { createQueryClient } from './queryClient';

export function App({ queryClient }: { queryClient?: QueryClient }) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <QueryClientProvider client={client}>
      <AnnouncerProvider>
        <SessionProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<InboxPage />} />
                <Route path="documents/:id" element={<DocumentPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </SessionProvider>
      </AnnouncerProvider>
    </QueryClientProvider>
  );
}
