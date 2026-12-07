import { useRef } from 'react';
import { PAGE_HEADING_ID } from '@client/components/PageHeader';

/**
 * Focus handling for controlled Radix dialogs (no `Dialog.Trigger`): remember
 * what had focus when the dialog opened and return there when it closes. If
 * that element is gone — an action removed its own button — focus the page
 * heading instead, so keyboard and screen reader users are not dropped at
 * the top of the document. If closing already moved focus elsewhere (a
 * navigation focused the new page), leave it there.
 */
export function useDialogFocusReturn() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    // Runs before focus moves into the dialog, so this is the opener.
    onOpenAutoFocus: () => {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement ? active : null;
    },
    onCloseAutoFocus: (event: Event) => {
      // Radix would focus its Trigger, which these dialogs do not use.
      event.preventDefault();
      const target = opener.current;
      opener.current = null;
      const active = document.activeElement;
      if (active !== null && active !== document.body) return;
      if (target?.isConnected) target.focus();
      else document.getElementById(PAGE_HEADING_ID)?.focus();
    },
  };
}
