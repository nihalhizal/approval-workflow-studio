import {
  DOCUMENT_STATUSES,
  ROLES,
  TRANSITION_ACTIONS,
  type DocumentStatus,
  type Role,
  type WorkflowDocument,
} from '@shared/domain/model';
import {
  decide,
  decideCapability,
  type Capability,
  type DocumentAction,
} from '@shared/domain/policy';
import { STATUS_META, actionLabel } from './labels';

export interface MatrixRow {
  id: string;
  label: string;
  /** Whether a person with only this role may do it, in at least one situation. */
  allowed: Record<Role, boolean>;
  /** When it is possible, in words; empty when there is no condition. */
  conditions: string;
}

const PROBE_ID = 'probe';

/**
 * The permission matrix, computed by asking the real policy (`decide`) about
 * every role, status and ownership combination. It cannot drift from the
 * rules the server enforces, because it is those rules.
 */
export function permissionMatrix(): MatrixRow[] {
  const documentActions: { action: DocumentAction; label: string }[] = [
    { action: 'edit', label: 'Edit content' },
    { action: 'comment', label: 'Comment' },
    ...TRANSITION_ACTIONS.map((action) => ({ action, label: actionLabel(action) })),
  ];
  const capabilities: { capability: Capability; label: string }[] = [
    { capability: 'create_document', label: 'Create documents' },
    { capability: 'view_audit_log', label: 'View the audit log' },
    { capability: 'manage_roles', label: 'Change people’s roles' },
  ];

  return [
    ...documentActions.map(({ action, label }) => documentRow(action, label)),
    ...capabilities.map(({ capability, label }) => ({
      id: capability,
      label,
      allowed: byRole(
        (role) => decideCapability({ id: PROBE_ID, roles: [role] }, capability).allowed,
      ),
      conditions: '',
    })),
  ];
}

function documentRow(action: DocumentAction, label: string): MatrixRow {
  const statuses = new Set<DocumentStatus>();
  const ownership = new Set<'own' | 'others'>();
  const allowed = byRole((role) => {
    let any = false;
    for (const status of DOCUMENT_STATUSES) {
      for (const own of [true, false]) {
        if (decide({ id: PROBE_ID, roles: [role] }, action, probeDocument(status, own)).allowed) {
          any = true;
          statuses.add(status);
          ownership.add(own ? 'own' : 'others');
        }
      }
    }
    return any;
  });
  return { id: action, label, allowed, conditions: describeConditions(statuses, ownership) };
}

function probeDocument(status: DocumentStatus, own: boolean): WorkflowDocument {
  return {
    id: 'doc-probe',
    authorId: own ? PROBE_ID : 'someone-else',
    status,
    version: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: null,
  };
}

function byRole(check: (role: Role) => boolean): Record<Role, boolean> {
  return Object.fromEntries(ROLES.map((role) => [role, check(role)])) as Record<Role, boolean>;
}

function describeConditions(
  statuses: ReadonlySet<DocumentStatus>,
  ownership: ReadonlySet<'own' | 'others'>,
): string {
  const parts: string[] = [];
  if (ownership.size === 1) {
    parts.push(
      ownership.has('own') ? 'Only on their own documents' : 'Never on their own documents',
    );
  }
  const allowed = DOCUMENT_STATUSES.filter((status) => statuses.has(status));
  const excluded = DOCUMENT_STATUSES.filter((status) => !statuses.has(status));
  const label = (status: DocumentStatus) => STATUS_META[status].label;
  if (excluded.length > 0) {
    parts.push(
      allowed.length > excluded.length
        ? `not when ${excluded.map(label).join(' or ')}`
        : `when ${allowed.map(label).join(' or ')}`,
    );
  }
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
