import type { ReactNode } from 'react';
import { Component, Fragment } from 'react';
import { reportClientError } from '../api.ts';
import { Button } from './Button.tsx';

type ErrorBoundaryProps = { children: ReactNode };
type ErrorBoundaryState = { failed: boolean; generation: number };

/**
 * Catches errors thrown while rendering and shows a message with a Reload button instead of a
 * blank screen, and reports the error to the server's log. Reload remounts the whole app, which
 * loads its data again.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { failed: false, generation: 0 };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    reportClientError('render', error);
  }

  override render(): ReactNode {
    if (!this.state.failed) {
      return (
        <Fragment key={this.state.generation}>{this.props.children}</Fragment>
      );
    }
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center"
      >
        <p className="text-lg font-semibold">Something went wrong.</p>
        <Button
          variant="primary"
          onClick={() =>
            this.setState((s) => ({
              failed: false,
              generation: s.generation + 1,
            }))
          }
        >
          Reload
        </Button>
      </div>
    );
  }
}
