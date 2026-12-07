import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  API_ROUTES,
  type ActivityResponse,
  type CommentListResponse,
  type CommentResponse,
  type DocumentListResponse,
  type DocumentResponse,
  type RevisionListResponse,
} from '@shared/api';
import type { TransitionAction } from '@shared/domain/model';
import type { DocumentContentInput } from '@shared/documents';
import { documentListSearchParams, type DocumentListQuery } from '@shared/queries';
import { useApi } from '@client/session/session';

export function useDocumentList(
  query: Partial<DocumentListQuery>,
  { keepPrevious = false }: { keepPrevious?: boolean } = {},
) {
  const api = useApi();
  const params = documentListSearchParams(query).toString();
  return useQuery({
    queryKey: api.key('documents', 'list', params),
    queryFn: ({ signal }) =>
      api.request<DocumentListResponse>(`${API_ROUTES.documents}${params ? `?${params}` : ''}`, {
        signal,
      }),
    // Lists that change with filters keep showing the last result until the next one arrives.
    ...(keepPrevious ? { placeholderData: keepPreviousData } : {}),
  });
}

export function useDocument(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: api.key('documents', 'detail', id),
    queryFn: ({ signal }) => api.request<DocumentResponse>(API_ROUTES.document(id), { signal }),
  });
}

/**
 * After a write, the saved document goes straight into the detail cache and
 * everything else this persona has cached is marked stale: lists, inbox,
 * revisions, activity and the audit log can all change with one write. Only
 * what is on screen refetches now; the rest refetches when it is next shown.
 */
function useStoreSavedDocument() {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = useRefreshPersonaData();
  return async ({ document }: DocumentResponse) => {
    queryClient.setQueryData(api.key('documents', 'detail', document.id), { document });
    await refresh();
  };
}

export function useCreateDocument() {
  const api = useApi();
  const store = useStoreSavedDocument();
  return useMutation({
    mutationFn: (content: DocumentContentInput) =>
      api.request<DocumentResponse>(API_ROUTES.documents, { method: 'POST', body: content }),
    onSuccess: store,
  });
}

export function useUpdateDocument(id: string) {
  const api = useApi();
  const store = useStoreSavedDocument();
  return useMutation({
    mutationFn: (input: DocumentContentInput & { expectedVersion: number }) =>
      api.request<DocumentResponse>(API_ROUTES.document(id), { method: 'PUT', body: input }),
    onSuccess: store,
  });
}

export function useRevisions(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: api.key('documents', 'revisions', id),
    queryFn: ({ signal }) =>
      api.request<RevisionListResponse>(API_ROUTES.revisions(id), { signal }),
  });
}

export function useComments(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: api.key('documents', 'comments', id),
    queryFn: ({ signal }) => api.request<CommentListResponse>(API_ROUTES.comments(id), { signal }),
  });
}

export function useActivity(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: api.key('documents', 'activity', id),
    queryFn: ({ signal }) => api.request<ActivityResponse>(API_ROUTES.activity(id), { signal }),
  });
}

/** Everything about documents may change after a workflow step or a comment. */
/** Marks every query of the current persona stale (see `useStoreSavedDocument`). */
export function useRefreshPersonaData() {
  const api = useApi();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: api.key() });
}

export function useTransition(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = useRefreshPersonaData();
  return useMutation({
    mutationFn: (request: {
      action: TransitionAction;
      expectedVersion: number;
      comment?: string;
    }) =>
      api.request<DocumentResponse>(API_ROUTES.transitions(id), { method: 'POST', body: request }),
    onSuccess: async ({ document }) => {
      queryClient.setQueryData(api.key('documents', 'detail', id), { document });
      await refresh();
    },
  });
}

export function useAddComment(id: string) {
  const api = useApi();
  const refresh = useRefreshPersonaData();
  return useMutation({
    mutationFn: (body: string) =>
      api.request<CommentResponse>(API_ROUTES.comments(id), { method: 'POST', body: { body } }),
    onSuccess: refresh,
  });
}
