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

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  author: 'Writes documents and sends them for review.',
  reviewer: 'Approves documents or asks for changes, never on their own work.',
  publisher: 'Publishes approved documents and archives old ones.',
  admin: 'Sees the audit log and changes people’s roles.',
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

/** Wording around each workflow action: the dialog, the result and the history entry. */
export const TRANSITION_COPY: Record<
  TransitionAction,
  { explain: string; done: string; past: string }
> = {
  submit: {
    explain:
      'Reviewers can then approve it or ask for changes. You cannot edit it while it is in review.',
    done: 'Submitted for review.',
    past: 'submitted it for review',
  },
  withdraw: {
    explain: 'It goes back to draft, so you can edit it again. Reviewers no longer see it.',
    done: 'Withdrawn to draft.',
    past: 'withdrew it from review',
  },
  request_changes: {
    explain: 'The author can then edit it and resubmit it. Say what needs to change.',
    done: 'Changes requested.',
    past: 'requested changes',
  },
  approve: {
    explain: 'A publisher can then publish it.',
    done: 'Approved.',
    past: 'approved it',
  },
  resubmit: {
    explain: 'Reviewers will see it again.',
    done: 'Resubmitted for review.',
    past: 'resubmitted it for review',
  },
  publish: {
    explain: 'Everyone in the workspace can read it, and it can no longer be edited.',
    done: 'Published.',
    past: 'published it',
  },
  archive: {
    explain: 'It stays readable, but takes no more comments or changes.',
    done: 'Archived.',
    past: 'archived it',
  },
};

/** Who moves a document on from each status. */
export const STATUS_NEXT_STEP: Record<DocumentStatus, string> = {
  draft: 'The author submits it for review when it is ready.',
  in_review: 'A reviewer approves it or requests changes. The author may withdraw it.',
  changes_requested: 'The author edits it and resubmits it for review.',
  approved: 'A publisher publishes it.',
  published: 'An admin can archive it when it is no longer current.',
  archived: 'Archived documents are final. There are no further steps.',
};
