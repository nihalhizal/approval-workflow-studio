import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  API_ROUTES,
  type AuditChainResponse,
  type AuditListResponse,
  type AuditVerifyResponse,
} from '@shared/api';
import type { AuditEvent } from '@shared/domain/audit';
import { MAX_AUDIT_PAGE_SIZE, auditSearchParams, type AuditQuery } from '@shared/queries';
import { useApi } from '@client/session/session';

export function useAuditPage(query: AuditQuery) {
  const api = useApi();
  const params = auditSearchParams(query).toString();
  return useQuery({
    queryKey: api.key('audit', 'page', params),
    queryFn: ({ signal }) =>
      api.request<AuditListResponse>(`${API_ROUTES.audit}${params ? `?${params}` : ''}`, {
        signal,
      }),
    placeholderData: keepPreviousData,
  });
}

/** Requests the audit endpoints make on demand, outside the query cache. */
export function useAuditRequests() {
  const api = useApi();
  return {
    /** The complete chain, oldest first: the input for verification in the browser. */
    chain: async (): Promise<AuditEvent[]> =>
      (await api.request<AuditChainResponse>(API_ROUTES.auditChain)).items,
    /** The server's own verdict, shown next to the browser's. */
    serverVerdict: () => api.request<AuditVerifyResponse>(API_ROUTES.auditVerify),
    /** Every event matching the filters, newest first, page by page. */
    allMatching: async (filters: Omit<AuditQuery, 'page' | 'pageSize'>): Promise<AuditEvent[]> => {
      const events: AuditEvent[] = [];
      for (let page = 1; ; page += 1) {
        const params = auditSearchParams({ ...filters, page, pageSize: MAX_AUDIT_PAGE_SIZE });
        const result = await api.request<AuditListResponse>(`${API_ROUTES.audit}?${params}`);
        events.push(...result.items);
        if (events.length >= result.total || result.items.length === 0) return events;
      }
    },
  };
}
