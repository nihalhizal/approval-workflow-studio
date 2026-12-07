import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { PAGE_HEADING_ID } from '@client/components/PageHeader';
import { decideCapability } from '@shared/domain/policy';
import { DocumentIcon, InboxIcon, PeopleIcon, ShieldIcon } from '@client/components/ui/icons';
import { cn } from '@client/lib/cn';
import { useSession } from '@client/session/session';
import { ErrorBoundary } from './ErrorBoundary';
import { requestHeadingFocus, takeHeadingFocusRequest } from './headingFocus';
import { PersonaSwitcher } from './PersonaSwitcher';
import { WorkspaceFooter } from './WorkspaceFooter';

const NAV_ITEMS = [
  { to: '/', label: 'Inbox', icon: InboxIcon, end: true },
  { to: '/documents', label: 'Documents', icon: DocumentIcon, end: false },
  { to: '/people', label: 'People', icon: PeopleIcon, end: false },
  { to: '/audit', label: 'Audit log', icon: ShieldIcon, end: false, adminOnly: true },
];

export function AppLayout() {
  const location = useLocation();
  useFocusHeadingOnNavigation(location.pathname);
  const { currentUser } = useSession();
  const canSeeAudit = decideCapability(currentUser, 'view_audit_log').allowed;
  const navItems = NAV_ITEMS.filter((item) => !item.adminOnly || canSeeAudit);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="bg-accent sr-only z-50 rounded-md px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="border-border bg-surface sticky top-0 z-20 border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 sm:h-14 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-0">
          <Link to="/" className="mr-auto flex items-center gap-2 rounded-md font-semibold sm:mr-0">
            <img src="/favicon.svg" alt="" width={28} height={28} />
            <span className="hidden sm:inline">Approval Workflow Studio</span>
            <span className="sm:hidden">Studio</span>
          </Link>
          <nav
            aria-label="Main"
            className="relative order-last -mx-1 w-full overflow-x-auto px-1 sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:px-0"
          >
            <ul className="flex gap-1">
              {navItems.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap sm:px-3',
                        isActive
                          ? 'bg-accent-soft text-accent-strong'
                          : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                      )
                    }
                  >
                    <Icon className="hidden sm:block" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <PersonaSwitcher />
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
      >
        <ErrorBoundary key={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <WorkspaceFooter />
      {/* New pages start at the top; Back and Forward return to where you were. */}
      <ScrollRestoration />
    </div>
  );
}

/**
 * After client-side navigation, move focus to the new page's heading (see
 * `headingFocus.ts`). The first render is left alone.
 */
function useFocusHeadingOnNavigation(pathname: string): void {
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    requestHeadingFocus();
    const heading = document.getElementById(PAGE_HEADING_ID);
    if (heading) {
      takeHeadingFocusRequest();
      heading.focus();
    } else {
      // Until the heading renders, focus the start of the new content.
      document.getElementById('main')?.focus();
    }
  }, [pathname]);
}
