import { useQuery } from '@tanstack/react-query';
import { API_ROUTES, type DocumentListResponse, type DocumentResponse } from '@shared/api';
import { documentListSearchParams, type DocumentListQuery } from '@shared/queries';
import { useApi } from '@client/session/session';

export function useDocumentList(query: Partial<DocumentListQuery>) {
  const api = useApi();
  const params = documentListSearchParams(query).toString();
  return useQuery({
    queryKey: api.key('documents', 'list', params),
    queryFn: ({ signal }) =>
      api.request<DocumentListResponse>(`${API_ROUTES.documents}${params ? `?${params}` : ''}`, {
        signal,
      }),
  });
}

export function useDocument(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: api.key('documents', 'detail', id),
    queryFn: ({ signal }) => api.request<DocumentResponse>(API_ROUTES.document(id), { signal }),
  });
}
