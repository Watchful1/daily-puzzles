import { useCallback, useEffect, useState } from 'react';
import type { CollectionPuzzle } from '../../shared/api.ts';
import { errorMessage, getCollection } from '../api.ts';

export type CollectionState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; puzzles: CollectionPuzzle[] };

/**
 * Loads the player's collection (every posted puzzle, oldest first) when `enabled` (a logged-out visitor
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
