// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../../shared/domain/audit.ts';
import { DOCUMENT_STATUSES } from '../../shared/domain/model.ts';
import { MemoryWorkspaceRepository } from '../repository/memory.ts';
import { SEED_USERS } from './content.ts';
import { seedWorkspace } from './seed.ts';

const NOW = new Date('2026-12-07T12:34:56.000Z');

async function seeded(now = NOW) {
  const repo = new MemoryWorkspaceRepository();
  await seedWorkspace(repo, now);
  return repo;
}

describe('seedWorkspace', () => {
  it('produces a valid, chronological audit chain', async () => {
    const audit = await (await seeded()).listAudit();

    expect(await verifyAuditChain(audit)).toMatchObject({ valid: true, count: audit.length });
    const times = audit.map((event) => event.at);
    expect(times).toEqual(times.toSorted());
    expect(times.every((at) => at <= NOW.toISOString())).toBe(true);
  });

  it('puts documents in every workflow status', async () => {
    const docs = await (await seeded()).listDocuments();
    const statuses = new Set(docs.map((doc) => doc.status));
    expect([...statuses].sort()).toEqual([...DOCUMENT_STATUSES].sort());
  });

  it('includes revisions, comments and a role change to explore', async () => {
    const repo = await seeded();
    const docs = await repo.listDocuments();
    const revised = docs.filter((doc) => doc.revision > 1);
    const audit = await repo.listAudit();

    expect(revised.length).toBeGreaterThanOrEqual(2);
    expect(audit.some((event) => event.payload.type === 'comment.added')).toBe(true);
    expect(audit.some((event) => event.payload.type === 'user.roles_changed')).toBe(true);
    expect((await repo.getUser('u-tom'))?.roles).toEqual(['author', 'reviewer']);
  });

  it('only references seeded users', async () => {
    const repo = await seeded();
    const ids = new Set(SEED_USERS.map((user) => user.id));
    for (const doc of await repo.listDocuments()) expect(ids).toContain(doc.authorId);
    for (const event of await repo.listAudit()) expect(ids).toContain(event.actorId);
  });

  it('is deterministic for the same time', async () => {
    const [a, b] = await Promise.all([seeded(), seeded()]);
    expect(await a.listAudit()).toEqual(await b.listAudit());
  });

  it('refuses to seed a workspace twice', async () => {
    const repo = await seeded();
    await expect(seedWorkspace(repo, NOW)).rejects.toThrow('not empty');
  });
});
