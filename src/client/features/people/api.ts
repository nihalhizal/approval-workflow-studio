import { useMutation, useQueryClient } from '@tanstack/react-query';
import { API_ROUTES, type SessionResponse, type UserResponse } from '@shared/api';
import type { Role } from '@shared/domain/model';
import { SESSION_QUERY_KEY, useApi } from '@client/session/session';

/**
 * Changes a person's roles. The session holds the user list (and the current
 * persona's roles), so it is updated in place; every per-user query is then
 * refetched, because what each persona may see or do can have changed.
 */
export function useChangeRoles() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, roles }: { userId: string; roles: Role[] }) =>
      api.request<UserResponse>(API_ROUTES.userRoles(userId), {
        method: 'PATCH',
        body: { roles },
      }),
    onSuccess: async ({ user }) => {
      queryClient.setQueryData<SessionResponse>(SESSION_QUERY_KEY, (session) =>
        session
          ? { ...session, users: session.users.map((each) => (each.id === user.id ? user : each)) }
          : session,
      );
      await queryClient.invalidateQueries({ queryKey: ['user'] });
    },
  });
}
