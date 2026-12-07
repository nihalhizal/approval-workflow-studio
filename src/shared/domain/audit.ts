/**
 * Append-only, hash-chained audit log.
 *
 * Every event stores the hash of the event before it and a SHA-256 hash of
 * its own canonical content including that link. Changing, removing,
 * inserting or reordering any event breaks the chain at that point, and
 * `verifyAuditChain` reports where.
 *
 * What this does and does not guarantee: the chain makes tampering
 * *evident*; it does not make it impossible. Someone with write access to the
 * storage could rewrite the entire chain from the altered event onwards. To
 * detect that too, the head hash has to be recorded outside the system (it is
 * shown in the UI for that reason) or signed with a key the storage cannot
 * reach.
 *
 * Uses Web Crypto, available in browsers (secure contexts) and Node.js, so the
 * client can verify a downloaded chain on its own.
 */
import { canonicalJson } from './canonicalJson.ts';
import type { DocumentStatus, Role, TransitionAction } from './model.ts';

export interface TransitionedPayload {
  readonly type: 'document.transitioned';
  readonly documentId: string;
  readonly action: TransitionAction;
  readonly from: DocumentStatus;
  readonly to: DocumentStatus;
  readonly comment: string | null;
}

export type AuditPayload =
  | { readonly type: 'document.created'; readonly documentId: string; readonly title: string }
  | { readonly type: 'document.updated'; readonly documentId: string; readonly revision: number }
  | TransitionedPayload
  | { readonly type: 'comment.added'; readonly documentId: string; readonly commentId: string }
  | {
      readonly type: 'user.roles_changed';
      readonly userId: string;
      readonly from: readonly Role[];
      readonly to: readonly Role[];
    };

export type AuditEventType = AuditPayload['type'];

// A record keyed by every type, so adding a payload type without listing it here fails to compile.
const AUDIT_EVENT_TYPE_KEYS: Record<AuditEventType, true> = {
  'document.created': true,
  'document.updated': true,
  'document.transitioned': true,
  'comment.added': true,
  'user.roles_changed': true,
};
export const AUDIT_EVENT_TYPES = Object.keys(AUDIT_EVENT_TYPE_KEYS) as [
  AuditEventType,
  ...AuditEventType[],
];

/** The document an event concerns, if any. */
export function auditDocumentId(payload: AuditPayload): string | null {
  return 'documentId' in payload ? payload.documentId : null;
}

export interface AuditEventInput {
  /** ISO-8601 timestamp. */
  readonly at: string;
  readonly actorId: string;
  readonly payload: AuditPayload;
}

export interface AuditEvent extends AuditEventInput {
  /** 1-based position in the chain; consecutive, without gaps. */
  readonly seq: number;
  readonly prevHash: string;
  readonly hash: string;
}

/** The `prevHash` of the first event. */
export const GENESIS_HASH = '0'.repeat(64);

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The hash of an event: everything it records, including the link to its predecessor. */
export function hashAuditEvent(event: Omit<AuditEvent, 'hash'>): Promise<string> {
  const { seq, at, actorId, payload, prevHash } = event;
  return sha256Hex(canonicalJson({ seq, at, actorId, payload, prevHash }));
}

/** Creates the event that follows `previous` (or starts the chain when there is none). */
export async function createAuditEvent(
  previous: AuditEvent | undefined,
  input: AuditEventInput,
): Promise<AuditEvent> {
  const unsigned = {
    seq: (previous?.seq ?? 0) + 1,
    at: input.at,
    actorId: input.actorId,
    payload: input.payload,
    prevHash: previous?.hash ?? GENESIS_HASH,
  };
  return { ...unsigned, hash: await hashAuditEvent(unsigned) };
}

export type ChainVerification =
  | { readonly valid: true; readonly count: number; readonly headHash: string }
  | {
      readonly valid: false;
      /** Index in the given array of the first event that fails. */
      readonly index: number;
      readonly reason: 'sequence_gap' | 'broken_link' | 'hash_mismatch';
    };

/** Verifies a complete chain, ordered by `seq`, from its first event. */
export async function verifyAuditChain(events: readonly AuditEvent[]): Promise<ChainVerification> {
  let previousHash = GENESIS_HASH;
  for (const [index, event] of events.entries()) {
    if (event.seq !== index + 1) return { valid: false, index, reason: 'sequence_gap' };
    if (event.prevHash !== previousHash) return { valid: false, index, reason: 'broken_link' };
    if ((await hashAuditEvent(event)) !== event.hash) {
      return { valid: false, index, reason: 'hash_mismatch' };
    }
    previousHash = event.hash;
  }
  return { valid: true, count: events.length, headHash: previousHash };
}
