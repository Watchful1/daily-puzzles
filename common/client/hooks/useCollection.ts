import { useCallback, useEffect, useState } from 'react';
import type { FinishedPuzzle } from '../../shared/api.ts';
import { errorMessage, getCollection } from '../api.ts';

export type CollectionState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; puzzles: FinishedPuzzle[] };

/**
 * Loads the puzzles the player has finished, newest first, when `enabled` (a logged-out visitor
 * has none to load), with a retry.
 */
export const useCollection = (
  enabled: boolean
): [CollectionState, () => void] => {
  const [load, setLoad] = useState<CollectionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getCollection().then(
      ({ puzzles }) => {
        if (!cancelled) setLoad({ status: 'ready', puzzles });
      },
      (error: unknown) => {
        if (!cancelled) {
          setLoad({ status: 'error', message: errorMessage(error) });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  const retry = useCallback(() => {
    setLoad({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return [load, retry];
};
