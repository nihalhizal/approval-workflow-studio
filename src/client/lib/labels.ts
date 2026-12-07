import type { DocumentSort } from '@shared/api';
import type { DocumentStatus, Role, TransitionAction } from '@shared/domain/model';
import { TRANSITIONS } from '@shared/domain/model';
import type { Category } from '@shared/documents';

export type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'accent' | 'muted';

export const STATUS_META: Record<DocumentStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  in_review: { label: 'In review', tone: 'info' },
  changes_requested: { label: 'Changes requested', tone: 'warning' },
  approved: { label: 'Approved', tone: 'accent' },
  published: { label: 'Published', tone: 'success' },
  archived: { label: 'Archived', tone: 'muted' },
};

export const CATEGORY_LABELS: Record<Category, string> = {
  policy: 'Policy',
  procedure: 'Procedure',
  guideline: 'Guideline',
  announcement: 'Announcement',
};

export const ROLE_LABELS: Record<Role, string> = {
  author: 'Author',
  reviewer: 'Reviewer',
  publisher: 'Publisher',
  admin: 'Admin',
};

export function actionLabel(action: TransitionAction): string {
  return TRANSITIONS[action].label;
}

/** A short phrase for an inbox entry: what the person is asked to do. */
export const TASK_LABELS: Partial<Record<TransitionAction, string>> = {
  submit: 'Ready to submit',
  approve: 'Waiting for your review',
  request_changes: 'Waiting for your review',
  resubmit: 'Changes requested',
  publish: 'Ready to publish',
};

export function rolesLabel(roles: readonly Role[]): string {
  return roles.length === 0 ? 'No roles' : roles.map((role) => ROLE_LABELS[role]).join(', ');
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export const SORT_LABELS: Record<DocumentSort, string> = {
  updated_desc: 'Newest update',
  updated_asc: 'Oldest update',
  title_asc: 'Title A–Z',
  title_desc: 'Title Z–A',
};
