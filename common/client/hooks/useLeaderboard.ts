import { useCallback, useEffect, useState } from 'react';
import type { Leaderboard } from '../../shared/api.ts';
import { errorMessage, getLeaderboard } from '../api.ts';
import type { ResultData } from '../logic/result.ts';

export type LeaderboardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; board: Leaderboard };

/**
 * Loads the leaderboard, with a retry, and again whenever `refreshKey` changes (the number of
 * finishers, so new finishers show up); the rows already shown stay until the new ones arrive. The
 * leaderboard can lag the completion by a moment, so a missing player row is filled in from the
 * known result. The third value reads it again without clearing the rows.
 */
export const useLeaderboard = (
  result: ResultData,
  username: string | null,
  refreshKey: number
): [LeaderboardState, () => void, () => void] => {
  const [load, setLoad] = useState<LeaderboardState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getLeaderboard().then(
      (board) => {
        if (!cancelled) setLoad({ status: 'ready', board });
      },
      (error: unknown) => {
        if (!cancelled) {
          const message = errorMessage(error);
          setLoad((prev) =>
            prev.status === 'ready' ? prev : { status: 'error', message }
          );
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, refreshKey]);

  const retry = useCallback(() => {
    setLoad({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  // Reads the leaderboard again while the rows already shown stay in place.
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  if (
    load.status === 'ready' &&
    load.board.me === null &&
    result.rank !== null &&
    username !== null
  ) {
    return [
      {
        status: 'ready',
        board: {
          ...load.board,
          me: {
            rank: result.rank,
            username,
            timeMs: result.timeMs,
            hints: result.hints,
            isMe: true,
            avatarUrl: null,
            hidden: false,
          },
        },
      },
      retry,
      refresh,
    ];
  }
  return [load, retry, refresh];
};
