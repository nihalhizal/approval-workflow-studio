import { describe, expect, it } from 'vitest';
import { permissionMatrix } from './permissionMatrix';

const row = (id: string) => {
  const found = permissionMatrix().find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No row ${id}`);
  return found;
};

describe('permission matrix', () => {
  it('derives each workflow step from the policy, with its conditions', () => {
    expect(row('approve')).toEqual({
      id: 'approve',
      label: 'Approve',
      allowed: { author: false, reviewer: true, publisher: false, admin: false },
      conditions: 'Never on their own documents, when In review',
    });
    expect(row('submit')).toMatchObject({
      allowed: { author: true, reviewer: false, publisher: false, admin: false },
      conditions: 'Only on their own documents, when Draft',
    });
    expect(row('publish')).toMatchObject({
      allowed: { author: false, reviewer: false, publisher: true, admin: false },
      conditions: 'Never on their own documents, when Approved',
    });
    expect(row('archive')).toMatchObject({
      allowed: { author: false, reviewer: false, publisher: false, admin: true },
      conditions: 'When Published',
    });
  });

  it('covers editing, commenting and the capabilities', () => {
    expect(row('edit')).toMatchObject({
      allowed: { author: true, reviewer: false, publisher: false, admin: false },
      conditions: 'Only on their own documents, when Draft or Changes requested',
    });
    expect(row('comment')).toMatchObject({
      allowed: { author: true, reviewer: true, publisher: true, admin: true },
      conditions: 'Not when Archived',
    });
    expect(row('create_document').allowed).toEqual({
      author: true,
      reviewer: false,
      publisher: false,
      admin: false,
    });
    expect(row('view_audit_log').allowed.admin).toBe(true);
    expect(row('manage_roles').allowed).toEqual({
      author: false,
      reviewer: false,
      publisher: false,
      admin: true,
    });
  });

  it('has one row per document action and capability', () => {
    expect(permissionMatrix().map((r) => r.id)).toEqual([
      'edit',
      'comment',
      'submit',
      'withdraw',
      'request_changes',
      'approve',
      'resubmit',
      'publish',
      'archive',
      'create_document',
      'view_audit_log',
      'manage_roles',
    ]);
  });
});
