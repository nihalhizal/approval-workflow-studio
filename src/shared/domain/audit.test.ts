// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  GENESIS_HASH,
  createAuditEvent,
  sha256Hex,
  verifyAuditChain,
  type AuditEvent,
  type AuditEventInput,
} from './audit.ts';
import { canonicalJson } from './canonicalJson.ts';

describe('canonicalJson', () => {
  it('sorts keys at every depth so equal data serializes equally', () => {
    const a = { b: 1, a: { d: [1, { z: true, y: null }], c: 'x' } };
    const b = { a: { c: 'x', d: [1, { y: null, z: true }] }, b: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalJson(a)).toBe('{"a":{"c":"x","d":[1,{"y":null,"z":true}]},"b":1}');
  });

  it('escapes strings like JSON', () => {
    expect(canonicalJson({ 'k"': 'line\n"quoted"' })).toBe('{"k\\"":"line\\n\\"quoted\\""}');
  });

  it.each([
    ['undefined', { a: undefined }],
    ['NaN', { a: Number.NaN }],
    ['Infinity', [Infinity]],
    ['a Date', { at: new Date(0) }],
    ['a function', { f: () => 1 }],
    ['a bigint', { n: 1n }],
  ])('rejects %s instead of dropping it', (_label, value) => {
    expect(() => canonicalJson(value)).toThrow(TypeError);
  });
});

describe('sha256Hex', () => {
  it('matches the published SHA-256 test vector', async () => {
    // FIPS 180-2, appendix B.1
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

const INPUTS: AuditEventInput[] = [
  {
    at: '2026-01-01T09:00:00.000Z',
    actorId: 'u-author',
    payload: { type: 'document.created', documentId: 'd-1', title: 'Travel policy' },
  },
  {
    at: '2026-01-01T09:05:00.000Z',
    actorId: 'u-author',
    payload: {
      type: 'document.transitioned',
      documentId: 'd-1',
      action: 'submit',
      from: 'draft',
      to: 'in_review',
      comment: null,
    },
  },
  {
    at: '2026-01-01T10:00:00.000Z',
    actorId: 'u-reviewer',
    payload: { type: 'comment.added', documentId: 'd-1', commentId: 'c-1' },
  },
  {
    at: '2026-01-01T11:00:00.000Z',
    actorId: 'u-admin',
    payload: { type: 'user.roles_changed', userId: 'u-x', from: ['author'], to: ['reviewer'] },
  },
];

function nth<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at index ${index}`);
  return item;
}

async function buildChain(inputs = INPUTS): Promise<AuditEvent[]> {
  const chain: AuditEvent[] = [];
  for (const input of inputs) chain.push(await createAuditEvent(chain.at(-1), input));
  return chain;
}

describe('audit chain', () => {
  it('links each event to the one before it', async () => {
    const chain = await buildChain();

    expect(chain.map((event) => event.seq)).toEqual([1, 2, 3, 4]);
    expect(chain[0]?.prevHash).toBe(GENESIS_HASH);
    for (let i = 1; i < chain.length; i++) expect(chain[i]?.prevHash).toBe(chain[i - 1]?.hash);
    expect(new Set(chain.map((event) => event.hash)).size).toBe(chain.length);
  });

  it('is deterministic', async () => {
    expect(await buildChain()).toEqual(await buildChain());
  });

  it('verifies an intact chain and reports its head', async () => {
    const chain = await buildChain();
    expect(await verifyAuditChain(chain)).toEqual({
      valid: true,
      count: 4,
      headHash: chain[3]?.hash,
    });
  });

  it('treats an empty log as valid', async () => {
    expect(await verifyAuditChain([])).toEqual({ valid: true, count: 0, headHash: GENESIS_HASH });
  });

  it('detects an edited payload', async () => {
    const chain = await buildChain();
    const tampered = chain.map((event, i) =>
      i === 1 ? { ...event, payload: { ...event.payload, comment: 'looks fine' } } : event,
    ) as AuditEvent[];
    expect(await verifyAuditChain(tampered)).toEqual({
      valid: false,
      index: 1,
      reason: 'hash_mismatch',
    });
  });

  it('detects an edited actor or timestamp', async () => {
    const chain = await buildChain();
    const byActor = chain.map((e, i) => (i === 2 ? { ...e, actorId: 'u-admin' } : e));
    const byTime = chain.map((e, i) => (i === 0 ? { ...e, at: '2025-12-31T00:00:00.000Z' } : e));
    expect(await verifyAuditChain(byActor)).toMatchObject({ valid: false, index: 2 });
    expect(await verifyAuditChain(byTime)).toMatchObject({ valid: false, index: 0 });
  });

  it('detects a removed event', async () => {
    const chain = await buildChain();
    expect(await verifyAuditChain([nth(chain, 0), nth(chain, 2), nth(chain, 3)])).toEqual({
      valid: false,
      index: 1,
      reason: 'sequence_gap',
    });
  });

  it('detects a removed event even after renumbering', async () => {
    const chain = await buildChain();
    const renumbered = [nth(chain, 0), { ...nth(chain, 2), seq: 2 }, { ...nth(chain, 3), seq: 3 }];
    expect(await verifyAuditChain(renumbered)).toMatchObject({
      valid: false,
      index: 1,
      reason: 'broken_link',
    });
  });

  it('detects reordered events', async () => {
    const chain = await buildChain();
    expect(await verifyAuditChain([nth(chain, 1), nth(chain, 0), ...chain.slice(2)])).toMatchObject(
      {
        valid: false,
        index: 0,
      },
    );
  });

  it('detects an event whose hash was recomputed after editing', async () => {
    // Re-hashing one event is not enough: the next event still links to the old hash.
    const chain = await buildChain();
    const forged = await createAuditEvent(chain[0], { ...nth(INPUTS, 1), actorId: 'u-admin' });
    expect(await verifyAuditChain([nth(chain, 0), forged, ...chain.slice(2)])).toEqual({
      valid: false,
      index: 2,
      reason: 'broken_link',
    });
  });
});
