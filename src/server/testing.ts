/** Helpers for server tests. Not imported by application code. */
import type { User } from '../shared/documents.ts';
import { MemoryWorkspaceRepository } from './repository/memory.ts';
import { seedWorkspace } from './seed/seed.ts';
import { WorkflowService, type ServiceResult } from './service.ts';

export const TEST_NOW = '2026-12-07T12:00:00.000Z';

export function required<T>(value: T | undefined | null, label = 'value'): T {
  if (value === undefined || value === null) throw new Error(`Expected ${label}`);
  return value;
}

export function unwrap<T>(result: ServiceResult<T>): T {
  if (!result.ok) throw new Error(`Expected success, got ${JSON.stringify(result.error)}`);
  return result.value;
}

/** A service over freshly seeded data, with a clock fixed at `TEST_NOW`. */
export async function seededService() {
  const repository = new MemoryWorkspaceRepository();
  await seedWorkspace(repository, new Date(TEST_NOW));
  const service = new WorkflowService(repository, { clock: () => TEST_NOW });
  const user = async (id: string): Promise<User> => required(await service.getUser(id), id);
  return { repository, service, user };
}
