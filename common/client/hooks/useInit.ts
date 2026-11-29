import { useCallback, useEffect, useRef, useState } from 'react';
import type { InitResponse } from '../../shared/api.ts';
import { errorMessage, getInit } from '../api.ts';
import { monotonicNow } from '../clock.ts';

export type InitState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** `receivedAt` is the monotonic local clock when the response arrived. */
  | { status: 'ready'; init: InitResponse; receivedAt: number };

/** Least time between two refreshes triggered by the view becoming visible again. */
const REFRESH_THROTTLE_MS = 4000;

/**
 * Loads GET /api/init, with a retry for failures. Once loaded it loads again whenever the view
 * becomes visible or focused (the player may have played on another device), at most once every
 * few seconds. A failed refresh keeps what is already shown. The third value loads again at
 * once, for a screen that knows its data has gone stale (the throttle does not apply).
 */
export const useInit = (): [InitState, () => void, () => void] => {
  const [state, setState] = useState<InitState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const lastStart = useRef(monotonicNow());
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getInit().then(
      (init) => {
        if (!cancelled) {
          setState({ status: 'ready', init, receivedAt: monotonicNow() });
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setState({ status: 'error', message: errorMessage(error) });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback((force: boolean) => {
    if (document.visibilityState !== 'visible' || inFlight.current) return;
    if (!force && monotonicNow() - lastStart.current < REFRESH_THROTTLE_MS) {
      return;
    }
    inFlight.current = true;
    lastStart.current = monotonicNow();
    getInit().then(
      (init) => {
        inFlight.current = false;
        if (!mounted.current) return;
        setState((prev) =>
          prev.status === 'ready'
            ? { status: 'ready', init, receivedAt: monotonicNow() }
            : prev
        );
      },
      () => {
        inFlight.current = false;
      }
    );
  }, []);

  useEffect(() => {
    const onWake = () => reload(false);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [reload]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  const refreshNow = useCallback(() => reload(true), [reload]);

  return [state, retry, refreshNow];
};
