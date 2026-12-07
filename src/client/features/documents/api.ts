import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_ROUTES, type DocumentListResponse, type DocumentResponse } from '@shared/api';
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
 * every list of this persona refetches (status, order and counts may change).
 */
function useStoreSavedDocument() {
  const api = useApi();
  const queryClient = useQueryClient();
  return async ({ document }: DocumentResponse) => {
    queryClient.setQueryData(api.key('documents', 'detail', document.id), { document });
    await queryClient.invalidateQueries({ queryKey: api.key('documents', 'list') });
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
