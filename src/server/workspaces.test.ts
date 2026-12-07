// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { required } from './testing.ts';
import { WorkspaceRegistry, isWorkspaceId } from './workspaces.ts';

function setup(options: { ttlMs?: number; maxWorkspaces?: number } = {}) {
  let now = Date.parse('2026-12-07T12:00:00.000Z');
  let counter = 0;
  const registry = new WorkspaceRegistry({
    ...options,
    now: () => now,
    createId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`,
  });
  return {
    registry,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('WorkspaceRegistry', () => {
  it('creates a seeded workspace when there is no id', async () => {
    const { registry } = setup();
    const { workspace, created } = await registry.resolve(undefined);

    expect(created).toBe(true);
    expect(isWorkspaceId(workspace.id)).toBe(true);
    expect((await workspace.service.listUsers()).length).toBeGreaterThan(0);
  });

  it('returns the same workspace for its id', async () => {
    const { registry } = setup();
    const first = await registry.resolve(undefined);
    const again = await registry.resolve(first.workspace.id);

    expect(again.created).toBe(false);
    expect(again.workspace).toBe(first.workspace);
  });

  it('keeps visitors apart', async () => {
    const { registry } = setup();
    const a = await registry.resolve(undefined);
    const b = await registry.resolve(undefined);
    const elif = required(await a.workspace.service.getUser('u-elif'));
    await a.workspace.service.changeRoles(elif, 'u-nora', ['author']);

    expect((await a.workspace.service.getUser('u-nora'))?.roles).toEqual(['author']);
    expect((await b.workspace.service.getUser('u-nora'))?.roles).toEqual([]);
  });

  it('replaces an unknown id with a new workspace', async () => {
    const { registry } = setup();
    const { workspace, created } = await registry.resolve('00000000-0000-4000-8000-999999999999');
    expect(created).toBe(true);
    expect(workspace.id).not.toBe('00000000-0000-4000-8000-999999999999');
  });

  it('expires workspaces left unused for the TTL, and extends used ones', async () => {
    const { registry, advance } = setup({ ttlMs: 1000 });
    const first = await registry.resolve(undefined);

    advance(800);
    expect((await registry.resolve(first.workspace.id)).created).toBe(false);
    advance(800); // 1.6 s after creation, but only 0.8 s after the last use
    expect((await registry.resolve(first.workspace.id)).created).toBe(false);
    advance(1001);
    expect((await registry.resolve(first.workspace.id)).created).toBe(true);
  });

  it('drops the least recently used workspace beyond the cap', async () => {
    const { registry } = setup({ maxWorkspaces: 2 });
    const a = await registry.resolve(undefined);
    const b = await registry.resolve(undefined);
    await registry.resolve(a.workspace.id); // a is now the most recent
    await registry.resolve(undefined); // evicts b

    expect(registry.size).toBe(2);
    expect((await registry.resolve(a.workspace.id)).created).toBe(false);
    expect((await registry.resolve(b.workspace.id)).created).toBe(true);
  });

  it('reset restores the seed data under the same id', async () => {
    const { registry } = setup();
    const { workspace } = await registry.resolve(undefined);
    const elif = required(await workspace.service.getUser('u-elif'));
    await workspace.service.changeRoles(elif, 'u-nora', ['author']);

    const fresh = await registry.reset(workspace.id);
    expect(fresh.id).toBe(workspace.id);
    expect((await fresh.service.getUser('u-nora'))?.roles).toEqual([]);
    expect((await registry.resolve(workspace.id)).workspace).toBe(fresh);
  });

  it('accepts only UUID-shaped ids', () => {
    expect(isWorkspaceId(crypto.randomUUID())).toBe(true);
    expect(isWorkspaceId('../../etc')).toBe(false);
    expect(isWorkspaceId('')).toBe(false);
  });
});
