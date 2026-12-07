import type { AuditEvent, AuditEventType, AuditPayload } from '@shared/domain/audit';
import type { User } from '@shared/documents';
import { STATUS_META, actionLabel, rolesLabel } from './labels';

export const EVENT_TYPE_LABELS: Record<AuditEventType, string> = {
  'document.created': 'Document created',
  'document.updated': 'Document edited',
  'document.transitioned': 'Workflow step',
  'comment.added': 'Comment added',
  'user.roles_changed': 'Roles changed',
};

/** One line describing what an audit event records, for the log and the CSV export. */
export function describeEvent(payload: AuditPayload, usersById: ReadonlyMap<string, User>): string {
  switch (payload.type) {
    case 'document.created':
      return `Created “${payload.title}”`;
    case 'document.updated':
      return `Saved revision ${payload.revision}`;
    case 'document.transitioned': {
      const step = `${actionLabel(payload.action)}: ${STATUS_META[payload.from].label} → ${STATUS_META[payload.to].label}`;
      return payload.comment ? `${step}. Comment: “${payload.comment}”` : step;
    }
    case 'comment.added':
      return `Added comment ${payload.commentId}`;
    case 'user.roles_changed': {
      const name = usersById.get(payload.userId)?.name ?? payload.userId;
      return `Changed the roles of ${name} from ${rolesLabel(payload.from)} to ${rolesLabel(payload.to)}`;
    }
  }
}

/** The first and last characters of a hash: enough to compare by eye. */
export function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-4)}`;
}

export function eventDocumentId(event: AuditEvent): string | null {
  return 'documentId' in event.payload ? event.payload.documentId : null;
}
