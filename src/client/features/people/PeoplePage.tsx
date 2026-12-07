import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState, type SubmitEvent } from 'react';
import { ROLES, type Role } from '@shared/domain/model';
import { decideCapability } from '@shared/domain/policy';
import type { User } from '@shared/documents';
import { useAnnounce } from '@client/app/announcer';
import { PageHeader } from '@client/components/PageHeader';
import { Badge } from '@client/components/ui/Badge';
import { Button } from '@client/components/ui/Button';
import { useDialogFocusReturn } from '@client/components/ui/dialogFocus';
import { CheckIcon } from '@client/components/ui/icons';
import { ApiError, errorMessage } from '@client/lib/api';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, initials, rolesLabel } from '@client/lib/labels';
import { permissionMatrix } from '@client/lib/permissionMatrix';
import { useSession } from '@client/session/session';
import { useChangeRoles } from './api';

// The policy is static, so the matrix is computed once per page load.
const MATRIX = permissionMatrix();

export function PeoplePage() {
  const { session, currentUser } = useSession();
  const canManage = decideCapability(currentUser, 'manage_roles').allowed;
  const [editing, setEditing] = useState<User | null>(null);

  return (
    <>
      <PageHeader
        title="People"
        description={
          canManage
            ? 'Everyone in this workspace and what they may do. As an admin, you can change roles.'
            : 'Everyone in this workspace and what they may do. Only admins can change roles.'
        }
      />

      <section aria-labelledby="people-heading" className="mb-8">
        <h2 id="people-heading" className="sr-only">
          Workspace members
        </h2>
        <ul className="border-border bg-surface divide-border divide-y rounded-lg border">
          {session.users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-3 p-4">
              <span
                aria-hidden="true"
                className="bg-accent-soft text-accent-strong grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold"
              >
                {initials(user.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {user.name}
                  {user.id === currentUser.id && (
                    <span className="text-ink-muted font-normal"> (you)</span>
                  )}
                </p>
                <p className="text-ink-muted text-sm">{user.title}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {user.roles.length === 0 ? (
                  <Badge tone="muted">No roles</Badge>
                ) : (
                  user.roles.map((role) => (
                    <Badge key={role} tone={role === 'admin' ? 'accent' : 'neutral'}>
                      {ROLE_LABELS[role]}
                    </Badge>
                  ))
                )}
              </div>
              {canManage && (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditing(user);
                  }}
                >
                  Edit roles <span className="sr-only">of {user.name}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <PermissionMatrix />

      <Dialog.Root
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing && (
          <RoleDialog
            user={editing}
            onDone={() => {
              setEditing(null);
            }}
          />
        )}
      </Dialog.Root>
    </>
  );
}

function RoleDialog({ user, onDone }: { user: User; onDone: () => void }) {
  const focusReturn = useDialogFocusReturn();
  const changeRoles = useChangeRoles();
  const announce = useAnnounce();
  const [roles, setRoles] = useState<readonly Role[]>(user.roles);
  const descriptionId = useId();

  const unchanged =
    roles.length === user.roles.length && roles.every((role) => user.roles.includes(role));

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    changeRoles.mutate(
      { userId: user.id, roles: ROLES.filter((role) => roles.includes(role)) },
      {
        onSuccess: ({ user: updated }) => {
          announce(`${updated.name} now has: ${rolesLabel(updated.roles)}.`);
          onDone();
        },
      },
    );
  };

  const error = changeRoles.error;

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
      <Dialog.Content
        {...focusReturn}
        aria-describedby={descriptionId}
        className="bg-surface fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl p-6 shadow-xl"
      >
        <Dialog.Title className="text-lg font-semibold">Edit roles of {user.name}</Dialog.Title>
        <p id={descriptionId} className="text-ink-muted mt-2 text-sm">
          A person can hold several roles. The change is recorded in the audit log.
        </p>
        <form onSubmit={submit} className="mt-4">
          <fieldset>
            <legend className="sr-only">Roles</legend>
            <div className="space-y-3">
              {ROLES.map((role) => (
                <RoleCheckbox
                  key={role}
                  role={role}
                  checked={roles.includes(role)}
                  onChange={(checked) => {
                    changeRoles.reset();
                    setRoles((current) =>
                      checked ? [...current, role] : current.filter((each) => each !== role),
                    );
                  }}
                />
              ))}
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-danger mt-4 text-sm">
              {error instanceof ApiError && error.code === 'LAST_ADMIN'
                ? 'The workspace needs at least one admin. Make someone else an admin first.'
                : `The roles could not be changed: ${errorMessage(error)}`}
            </p>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close asChild>
              <Button disabled={changeRoles.isPending}>Cancel</Button>
            </Dialog.Close>
            <Button type="submit" variant="primary" disabled={changeRoles.isPending || unchanged}>
              {changeRoles.isPending ? 'Saving…' : 'Save roles'}
            </Button>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

function RoleCheckbox({
  role,
  checked,
  onChange,
}: {
  role: Role;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="border-border flex gap-3 rounded-lg border p-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        aria-describedby={`${id}-description`}
        className="accent-accent mt-0.5 size-4 shrink-0"
      />
      <div>
        <label htmlFor={id} className="font-medium">
          {ROLE_LABELS[role]}
        </label>
        <p id={`${id}-description`} className="text-ink-muted text-sm">
          {ROLE_DESCRIPTIONS[role]}
        </p>
      </div>
    </div>
  );
}

function PermissionMatrix() {
  return (
    <section aria-labelledby="matrix-heading">
      <h2 id="matrix-heading" className="text-lg font-semibold">
        What each role can do
      </h2>
      <p className="text-ink-muted mt-1 mb-4 max-w-prose text-sm">
        Generated from the same policy the server enforces. People with several roles can do
        everything each of their roles allows, except that nobody may review their own document.
      </p>
      <div
        role="region"
        aria-label="Permissions by role"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be reachable by keyboard (WCAG 2.1.1)
        tabIndex={0}
        className="border-border bg-surface relative overflow-x-auto rounded-lg border"
      >
        <table className="w-full min-w-[40rem] text-left text-sm">
          <caption className="sr-only">Permissions by role</caption>
          <thead className="bg-surface-muted text-ink-muted">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                Action
              </th>
              {ROLES.map((role) => (
                <th key={role} scope="col" className="px-3 py-2 text-center font-medium">
                  {ROLE_LABELS[role]}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 font-medium">
                Only when
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {MATRIX.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="px-3 py-2 font-medium">
                  {row.label}
                </th>
                {ROLES.map((role) => (
                  <td key={role} className="px-3 py-2 text-center">
                    {row.allowed[role] ? (
                      <>
                        <CheckIcon aria-hidden="true" className="text-success inline" />
                        <span className="sr-only">Yes</span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true" className="text-ink-muted">
                          —
                        </span>
                        <span className="sr-only">No</span>
                      </>
                    )}
                  </td>
                ))}
                <td className="text-ink-muted px-3 py-2">{row.conditions || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
