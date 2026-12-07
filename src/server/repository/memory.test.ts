// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createAuditEvent } from '../../shared/domain/audit.ts';
import type { User } from '../../shared/documents.ts';
import { MemoryWorkspaceRepository } from './memory.ts';

const ada: User = { id: 'u-ada', name: 'Ada', title: 'Writer', roles: ['author'] };

describe('MemoryWorkspaceRepository', () => {
  it('commits the writes of a successful transaction', async () => {
    const repo = new MemoryWorkspaceRepository();
    const result = await repo.transaction(async (tx) => {
      await tx.saveUser(ada);
      return tx.nextId('doc');
    });

    expect(result).toBe('doc-0001');
    expect(await repo.listUsers()).toEqual([ada]);
  });

  it('discards every write of a failed transaction', async () => {
    const repo = new MemoryWorkspaceRepository();
    await expect(
      repo.transaction(async (tx) => {
        await tx.saveUser(ada);
        await tx.nextId('doc');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await repo.listUsers()).toEqual([]);
    // The id counter was rolled back too.
    expect(await repo.transaction((tx) => tx.nextId('doc'))).toBe('doc-0001');
  });

  it('keeps working after a failed transaction', async () => {
    const repo = new MemoryWorkspaceRepository();
    await repo.transaction(() => Promise.reject(new Error('first fails'))).catch(() => undefined);
    await repo.transaction((tx) => tx.saveUser(ada));
    expect(await repo.listUsers()).toHaveLength(1);
  });

  it('runs transactions one at a time, in call order', async () => {
    const repo = new MemoryWorkspaceRepository();
    const order: string[] = [];
    const slow = repo.transaction(async (tx) => {
      order.push('slow:start');
      await new Promise((resolve) => setTimeout(resolve, 20));
      await tx.saveUser(ada);
      order.push('slow:end');
    });
    const fast = repo.transaction(async (tx) => {
      order.push('fast:start');
      // Sees the slow transaction's committed write.
      order.push(`fast:sees ${(await tx.listUsers()).length}`);
    });
    await Promise.all([slow, fast]);

    expect(order).toEqual(['slow:start', 'slow:end', 'fast:start', 'fast:sees 1']);
  });

  it('does not expose uncommitted writes to readers', async () => {
    const repo = new MemoryWorkspaceRepository();
    let seenOutside: User[] = [];
    await repo.transaction(async (tx) => {
      await tx.saveUser(ada);
      seenOutside = await repo.listUsers();
    });
    expect(seenOutside).toEqual([]);
  });

  it('replaces a stored record by id without changing the old object', async () => {
    const repo = new MemoryWorkspaceRepository();
    await repo.transaction((tx) => tx.saveUser(ada));
    const before = await repo.getUser('u-ada');
    await repo.transaction((tx) => tx.saveUser({ ...ada, roles: ['reviewer'] }));

    expect(before?.roles).toEqual(['author']);
    expect((await repo.getUser('u-ada'))?.roles).toEqual(['reviewer']);
    expect(await repo.listUsers()).toHaveLength(1);
  });

  it('refuses audit events that do not extend the chain head', async () => {
    const repo = new MemoryWorkspaceRepository();
    const input = {
      at: '2026-01-01T00:00:00.000Z',
      actorId: 'u-ada',
      payload: { type: 'document.created', documentId: 'doc-0001', title: 'T' },
    } as const;
    const first = await createAuditEvent(undefined, input);
    await repo.transaction((tx) => tx.appendAudit(first));

    // Built from a stale head (none), so it would fork the chain.
    const stale = await createAuditEvent(undefined, input);
    await expect(repo.transaction((tx) => tx.appendAudit(stale))).rejects.toThrow(/chain head/);
    expect(await repo.listAudit()).toEqual([first]);
  });
});
