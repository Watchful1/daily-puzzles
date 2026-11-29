// Sends the terns the player has found to the server in batches, retrying failures with backoff.
// Whenever the queue is idle it sends every unconfirmed tern, oldest first, in one request, so a
// slow request never holds up the terns found after it.
import type { GuessResponse, TernIds } from '../../shared/api.ts';
import { ternKey } from '../../shared/cards.ts';

/** `failed` means the queue gave up after repeated server errors and waits for `restart`. */
export type QueueStatus = 'idle' | 'sending' | 'retrying' | 'failed';

/** Consecutive 'internal' failures after which the queue stops retrying. */
export const MAX_INTERNAL_FAILURES = 6;

export type GuessQueueOptions = {
  /** Sends one batch of terns, oldest first, with the stopwatch reading each was found at. */
  send: (terns: TernIds[], atMs: number[]) => Promise<GuessResponse>;
  /** Called after each accepted batch, with the queue's remaining items already updated. */
  onResponse: (response: GuessResponse, sent: TernIds[]) => void;
  /** Whether a failed send is worth retrying (see isRetryableFailure) rather than dropping. */
  isRetryable: (error: unknown) => boolean;
  /** Whether a failure is the server's own 'internal' error, which only gets a few retries. */
  isInternal?: (error: unknown) => boolean;
  /** Called when a batch is dropped because the server rejected it for good. */
  onDropped: (terns: TernIds[], error: unknown) => void;
  /** Called when the status changes. */
  onStatus?: (status: QueueStatus) => void;
  sleep: (ms: number) => Promise<void>;
  /** The wait before retry number `attempt` (0 for the first retry). */
  backoffMs?: (attempt: number) => number;
};

type QueuedTern = { tern: TernIds; atMs: number };

export type GuessQueue = {
  /** Queues a tern found at stopwatch reading `atMs` (ms from the start of the attempt). */
  push: (tern: TernIds, atMs: number) => void;
  /** Terns not yet acknowledged by the server, oldest first. */
  pending: () => TernIds[];
  status: () => QueueStatus;
  /** Starts again after the queue has failed, with every pending tern in the first request. */
  restart: () => void;
  /** Stops processing; queued items stay pending and later pushes are ignored. */
  stop: () => void;
};

/** 250 ms, 500 ms, 1 s, 2 s, then 4 s. */
export const defaultBackoffMs = (attempt: number): number =>
  Math.min(250 * 2 ** attempt, 4000);

export const createGuessQueue = (options: GuessQueueOptions): GuessQueue => {
  const items: QueuedTern[] = [];
  const backoff = options.backoffMs ?? defaultBackoffMs;
  let running = false;
  let stopped = false;
  let current: QueueStatus = 'idle';

  const setStatus = (next: QueueStatus) => {
    if (next === current) return;
    current = next;
    options.onStatus?.(next);
  };

  /** Removes the terns in `sent` from the queue; terns pushed since stay. */
  const remove = (sent: readonly TernIds[]) => {
    const keys = new Set(sent.map(ternKey));
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item !== undefined && keys.has(ternKey(item.tern))) {
        items.splice(i, 1);
      }
    }
  };

  const drain = async () => {
    running = true;
    let attempt = 0;
    let internalFailures = 0;
    let gaveUp = false;
    while (!stopped && !gaveUp) {
      if (items.length === 0) break;
      const batch = [...items];
      setStatus(attempt === 0 ? 'sending' : 'retrying');
      try {
        const response = await options.send(
          batch.map((item) => item.tern),
          batch.map((item) => item.atMs)
        );
        if (stopped) break;
        const sent = batch.map((item) => item.tern);
        remove(sent);
        attempt = 0;
        internalFailures = 0;
        options.onResponse(response, sent);
      } catch (error) {
        if (stopped) break;
        if (options.isRetryable(error)) {
          internalFailures = options.isInternal?.(error)
            ? internalFailures + 1
            : 0;
          if (internalFailures >= MAX_INTERNAL_FAILURES) {
            gaveUp = true;
            setStatus('failed');
          } else {
            setStatus('retrying');
            await options.sleep(backoff(attempt));
            attempt += 1;
          }
        } else {
          const dropped = batch.map((item) => item.tern);
          remove(dropped);
          attempt = 0;
          internalFailures = 0;
          options.onDropped(dropped, error);
        }
      }
    }
    running = false;
    if (!stopped && !gaveUp) setStatus('idle');
  };

  return {
    push: (tern, atMs) => {
      if (stopped || items.some((t) => ternKey(t.tern) === ternKey(tern))) {
        return;
      }
      items.push({ tern, atMs });
      if (!running && current !== 'failed') void drain();
    },
    pending: () => items.map((item) => item.tern),
    status: () => current,
    restart: () => {
      if (stopped || running || current !== 'failed') return;
      void drain();
    },
    stop: () => {
      stopped = true;
    },
  };
};
