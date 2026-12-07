import { createContext, useContext } from 'react';
import type { SessionResponse } from '@shared/api';
import type { User } from '@shared/documents';
import { apiRequest, type RequestOptions } from '@client/lib/api';

export interface SessionValue {
  session: SessionResponse;
  /** The demo persona the app is acting as. */
  currentUser: User;
  usersById: ReadonlyMap<string, User>;
  switchUser: (id: string) => void;
}

export const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}

export const SESSION_QUERY_KEY = ['session'] as const;
export const PERSONA_STORAGE_KEY = 'approval-studio.persona';

/**
 * Query keys of per-user data start with the user id, so each persona has its
 * own cache: switching persona never shows data fetched with other permissions.
 */
export function userQueryKey(userId: string, ...parts: unknown[]): unknown[] {
  return ['user', userId, ...parts];
}

/** API calls on behalf of the current persona. */
export function useApi() {
  const { currentUser } = useSession();
  return {
    userId: currentUser.id,
    key: (...parts: unknown[]) => userQueryKey(currentUser.id, ...parts),
    request: <T>(url: string, options: Omit<RequestOptions, 'userId'> = {}) =>
      apiRequest<T>(url, { ...options, userId: currentUser.id }),
  };
}

export function readStoredPersona(): string | null {
  try {
    return localStorage.getItem(PERSONA_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storePersona(id: string): void {
  try {
    localStorage.setItem(PERSONA_STORAGE_KEY, id);
  } catch {
    // Storage can be unavailable (private mode, quota); the choice then lasts for this visit.
  }
}
