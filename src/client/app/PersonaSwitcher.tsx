import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Avatar } from '@client/components/Avatar';
import { CheckIcon, ChevronDownIcon } from '@client/components/ui/icons';
import { rolesLabel } from '@client/lib/labels';
import { useSession } from '@client/session/session';
import { useAnnounce } from './announcer';

/** Switches the demo persona the app acts as. Not a login: see README, "Demo identity". */
export function PersonaSwitcher() {
  const { session, currentUser, switchUser } = useSession();
  const announce = useAnnounce();

  return (
    <DropdownMenu.Root>
      {/* The accessible name is built from the visible text (WCAG 2.5.3, label in
          name); on small screens the same text stays available to screen readers. */}
      <DropdownMenu.Trigger className="hover:bg-surface-muted data-[state=open]:bg-surface-muted flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 text-left">
        <Avatar id={currentUser.id} name={currentUser.name} />
        <span className="sr-only min-w-0 sm:not-sr-only sm:block">
          <span className="block truncate text-sm leading-tight font-medium">
            <span className="sr-only">Acting as</span> {currentUser.name}
          </span>{' '}
          <span className="text-ink-muted block truncate text-xs leading-tight">
            {rolesLabel(currentUser.roles)}
          </span>
        </span>{' '}
        <span className="sr-only">Switch demo user</span>
        <ChevronDownIcon className="text-ink-muted" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="bg-surface border-border z-30 max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-72 overflow-y-auto rounded-xl border p-1 shadow-lg"
        >
          <DropdownMenu.Label className="text-ink-muted px-3 pt-2 pb-1 text-xs">
            Act as a demo user. Each one sees and can do different things.
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={currentUser.id}
            onValueChange={(id) => {
              const user = session.users.find((candidate) => candidate.id === id);
              if (!user) return;
              switchUser(id);
              announce(`Now acting as ${user.name}, ${rolesLabel(user.roles)}.`);
            }}
          >
            {session.users.map((user) => (
              <DropdownMenu.RadioItem
                key={user.id}
                value={user.id}
                className="data-[highlighted]:bg-surface-muted flex cursor-default items-center gap-3 rounded-lg px-3 py-2 outline-none"
              >
                <Avatar id={user.id} name={user.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{user.name}</span>
                  <span className="text-ink-muted block truncate text-xs">
                    {user.title} · {rolesLabel(user.roles)}
                  </span>
                </span>
                <DropdownMenu.ItemIndicator>
                  <CheckIcon className="text-accent" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
