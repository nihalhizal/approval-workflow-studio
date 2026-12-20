// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { emptyData } from './data.ts';
import {
  MAX_TRANSACTION_ATTEMPTS,
  MemorySnapshotStore,
  SnapshotWorkspaceRepository,
  WriteContentionError,
  type SnapshotStore,
} from './snapshot.ts';
import { UpstashSnapshotStore, createUpstashClient, readUpstashConfig } from './upstash.ts';

const HOUR = 60 * 60 * 1000;

/**
 * What every `SnapshotStore` must do. Runs against the in-memory store always,
 * and against a real Upstash database when its connection is in the environment
 * (otherwise those tests are reported as skipped).
 */
function contract(name: string, create: () => SnapshotStore, skip = false) {
  describe.skipIf(skip)(`${name} (SnapshotStore contract)`, () => {
    const id = () => `test-${crypto.randomUUID()}`;
    const data = (title: string) => ({ ...emptyData(), counters: { [title]: 1 } });

    it('creates only when nothing is stored, then loads what it stored', async () => {
      const store = create();
      const key = id();
      expect(await store.load(key)).toBeNull();
      expect(await store.save(key, data('a'), null, 't1')).toBe(true);
      expect(await store.save(key, data('b'), null, 't2')).toBe(false);
      expect(await store.load(key)).toEqual({ token: 't1', data: data('a') });
    });

    it('writes only over the token it expects', async () => {
      const store = create();
      const key = id();
      await store.save(key, data('a'), null, 't1');
      expect(await store.save(key, data('b'), 't1', 't2')).toBe(true);
      // A writer that started from t1 lost the race and must not overwrite.
      expect(await store.save(key, data('c'), 't1', 't3')).toBe(false);
      expect(await store.load(key)).toEqual({ token: 't2', data: data('b') });
    });

    it('replaces whatever is stored', async () => {
      const store = create();
      const key = id();
      await store.save(key, data('a'), null, 't1');
      await store.replace(key, data('fresh'), 't9');
      expect(await store.load(key)).toEqual({ token: 't9', data: data('fresh') });
    });
  });
}

contract('MemorySnapshotStore', () => new MemorySnapshotStore(HOUR));

// Runs against a real database only when its REST URL and token are in the environment.
const upstash = readUpstashConfig(process.env);
contract(
  'UpstashSnapshotStore',
  () => {
    if (!upstash) throw new Error('Upstash is not configured');
    return new UpstashSnapshotStore(createUpstashClient(upstash), 60_000);
  },
  upstash === null,
);

describe('MemorySnapshotStore expiry', () => {
  it('forgets a snapshot not used within its lifetime, and each load extends it', async () => {
    let now = 0;
    const store = new MemorySnapshotStore(HOUR, () => now);
    await store.save('w', emptyData(), null, 't1');
    now = 50 * 60 * 1000;
    expect(await store.load('w')).not.toBeNull();
    now += 50 * 60 * 1000;
    expect(await store.load('w')).not.toBeNull();
    now += HOUR;
    expect(await store.load('w')).toBeNull();
  });
});

describe('SnapshotWorkspaceRepository', () => {
  async function twoRequests() {
    const store = new MemorySnapshotStore(HOUR);
    let tokens = 0;
    const createToken = () => `t${++tokens}`;
    await store.save('w', emptyData(), null, createToken());
    const load = async () => {
      const snapshot = await store.load('w');
      if (!snapshot) throw new Error('missing');
      return new SnapshotWorkspaceRepository(store, 'w', snapshot, createToken);
    };
    return { store, first: await load(), second: await load() };
  }

  it('retries a transaction on the latest data when another request wrote first', async () => {
    const { store, first, second } = await twoRequests();
    // Both requests loaded the same snapshot; the first one writes.
    expect(await first.transaction((tx) => tx.nextId('doc'))).toBe('doc-0001');
    // The second, still holding the old snapshot, must not reuse doc-0001.
    expect(await second.transaction((tx) => tx.nextId('doc'))).toBe('doc-0002');
    expect((await store.load('w'))?.data.counters).toEqual({ doc: 2 });
  });

  it('does not store anything for a transaction that wrote nothing', async () => {
    const { store, first } = await twoRequests();
    const before = await store.load('w');
    expect(await first.transaction(async (tx) => (await tx.listDocuments()).length)).toBe(0);
    expect((await store.load('w'))?.token).toBe(before?.token);
  });

  it('gives up with a retryable error when other writes keep winning', async () => {
    const { first } = await twoRequests();
    const losing: SnapshotStore = {
      load: () => Promise.resolve({ token: 'other', data: emptyData() }),
      save: () => Promise.resolve(false),
      replace: () => Promise.resolve(),
    };
    let attempts = 0;
    const repository = new SnapshotWorkspaceRepository(losing, 'w', {
      token: 'mine',
      data: emptyData(),
    });
    await expect(
      repository.transaction(async (tx) => {
        attempts += 1;
        return tx.nextId('doc');
      }),
    ).rejects.toBeInstanceOf(WriteContentionError);
    expect(attempts).toBe(MAX_TRANSACTION_ATTEMPTS);
    // The repository it was compared with is unaffected.
    expect(await first.listDocuments()).toEqual([]);
  });
});
