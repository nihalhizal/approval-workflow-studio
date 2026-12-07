import * as Dialog from '@radix-ui/react-dialog';
import { useRef, type ReactNode } from 'react';
import { Button } from './Button';

/**
 * A modal confirmation. Radix handles focus trapping, Escape and hiding the
 * rest of the page from assistive technology. The dialog is controlled (no
 * Radix Trigger), so it remembers what had focus when it opened and returns
 * focus there on close.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  pending = false,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  pending?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
}) {
  const returnFocusRef = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content
          onOpenAutoFocus={() => {
            // Runs before focus moves into the dialog, so this is the opener.
            const active = document.activeElement;
            returnFocusRef.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            // Radix would focus its Trigger, which this dialog does not use.
            event.preventDefault();
            const opener = returnFocusRef.current;
            returnFocusRef.current = null;
            // If closing led somewhere else (a navigation focused the new page), leave focus there.
            const active = document.activeElement;
            const focusMoved = active !== null && active !== document.body;
            if (!focusMoved && opener?.isConnected) opener.focus();
          }}
          className="bg-surface fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl p-6 shadow-xl"
        >
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Description asChild>
            <div className="text-ink-muted mt-2 text-sm">{description}</div>
          </Dialog.Description>
          {error && (
            <p role="alert" className="text-danger mt-3 text-sm">
              {error}
            </p>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close asChild>
              <Button disabled={pending}>{cancelLabel}</Button>
            </Dialog.Close>
            <Button variant={tone} onClick={onConfirm} disabled={pending}>
              {pending ? 'Working…' : confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
