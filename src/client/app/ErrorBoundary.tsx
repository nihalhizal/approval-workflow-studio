import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@client/components/ui/Button';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Catches rendering errors so one broken page does not blank the whole app. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    return (
      <div role="alert" className="border-danger/30 bg-danger-soft rounded-lg border p-6">
        <h1 className="text-danger text-lg font-semibold">This page could not be displayed</h1>
        <p className="mt-1 text-sm">
          An unexpected error occurred. Reloading the page usually helps.
        </p>
        <Button
          className="mt-4"
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload page
        </Button>
      </div>
    );
  }
}
