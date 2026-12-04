import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CollectionPuzzle, CollectionResult } from '../../shared/api.ts';
import { errorMessage, getCollection, getCollectionResults } from '../api.ts';
import type { CollectedPuzzle } from '../kit.ts';
import {
  planResultRequests,
  RESULT_RETRY_MS,
  RESULT_TRIES,
} from '../logic/collectionRequests.ts';

export type CollectionState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; puzzles: CollectedPuzzle[] };

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; puzzles: CollectionPuzzle[] };

export type Collection = {
  state: CollectionState;
  /** Loads the list again after it failed. */
  retry: () => void;
  /**
   * Loads the results of the puzzles of these dates, unless they are loaded or on their way.
   * Whoever draws a finished puzzle asks for it here, so only what is looked at is loaded.
   */
  need: (dates: readonly string[]) => void;
};

/**
 * The player's collection when `enabled` (a logged-out visitor has none): the list of every
 * posted puzzle, oldest first, loaded at once, and the player's results, loaded as they are
 * asked for with `need`.
 */
export const useCollection = (enabled: boolean): Collection => {
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [results, setResults] = useState<
    Readonly<Record<string, CollectionResult>>
  >({});
  const [attempt, setAttempt] = useState(0);
  const asked = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getCollection().then(
      ({ puzzles }) => {
        if (!cancelled) setList({ status: 'ready', puzzles });
      },
      (error: unknown) => {
        if (!cancelled) {
          setList({ status: 'error', message: errorMessage(error) });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  const retry = useCallback(() => {
    setList({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const need = useCallback((dates: readonly string[]) => {
    const request = (batch: string[], triesLeft: number): void => {
      getCollectionResults(batch).then(
        (loaded) => {
          if (!mounted.current) return;
          setResults((before) => {
            const after = { ...before };
            for (const result of loaded.results) after[result.date] = result;
            return after;
          });
        },
        () => {
          if (triesLeft > 1) {
            setTimeout(() => {
              if (mounted.current) request(batch, triesLeft - 1);
            }, RESULT_RETRY_MS);
            return;
          }
          // Given up for now, and forgotten so that the next look at these puzzles asks again.
          for (const date of batch) asked.current.delete(date);
        }
      );
    };
    for (const batch of planResultRequests(dates, asked.current)) {
      for (const date of batch) asked.current.add(date);
      request(batch, RESULT_TRIES);
    }
  }, []);

  const state = useMemo((): CollectionState => {
    if (list.status !== 'ready') return list;
    return {
      status: 'ready',
      puzzles: list.puzzles.map((puzzle) => ({
        ...puzzle,
        result: results[puzzle.date] ?? null,
      })),
    };
  }, [list, results]);

  return { state, retry, need };
};
