import { useCallback, useEffect, useRef, useState } from 'react';
import { confirmDelayMs, isConnectionLost } from '../logic/confirm.ts';

export type Confirmation = {
  /** True once several polls in a row have failed. */
  lost: boolean;
  /** Polls straight away, skipping the wait. */
  retryNow: () => void;
};

/**
 * While `active`, calls `poll` immediately and then again after growing waits until `active`
 * turns false. `poll` resolves true if it reached the server and false if it failed.
 */
export const useConfirmation = (
  active: boolean,
  poll: () => Promise<boolean>
): Confirmation => {
  const [failures, setFailures] = useState(0);
  const pollRef = useRef(poll);
  const retryRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    pollRef.current = poll;
  });

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let completed = 0;
    let failed = 0;

    const run = async () => {
      if (cancelled || inFlight) return;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      inFlight = true;
      const ok = await pollRef.current();
      inFlight = false;
      if (cancelled) return;
      failed = ok ? 0 : failed + 1;
      setFailures(failed);
      timer = setTimeout(() => {
        void run();
      }, confirmDelayMs(completed));
      completed += 1;
    };

    retryRef.current = () => {
      void run();
    };
    void run();

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
      retryRef.current = null;
      setFailures(0);
    };
  }, [active]);

  const retryNow = useCallback(() => {
    retryRef.current?.();
  }, []);

  return { lost: active && isConnectionLost(failures), retryNow };
};
