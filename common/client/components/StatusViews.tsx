import { Button } from './Button.tsx';

export const LoadingView = () => (
  <div
    role="status"
    className="flex h-full items-center justify-center text-lg font-semibold text-muted"
  >
    Loading…
  </div>
);

type ErrorViewProps = { message: string; onRetry: () => void };

export const ErrorView = ({ message, onRetry }: ErrorViewProps) => (
  <div
    role="alert"
    className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center"
  >
    <p className="text-lg font-semibold">Could not load the puzzle.</p>
    <p className="text-muted">{message}</p>
    <Button variant="primary" onClick={onRetry}>
      Try again
    </Button>
  </div>
);
