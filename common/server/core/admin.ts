// Moderator and testing tools. Each function acts on the data it is given; who may call it is
// decided by the route (Reddit only shows moderator menu items to moderators).
import { bestEffort } from './bestEffort.ts';
import { MAX_TRANSACTION_ATTEMPTS } from './constants.ts';
import { readAttempt, readStats, statsFields } from './game.ts';
import {
  attemptKey,
  doneKey,
  leaderboardKey,
  namesKey,
  statsKey,
} from './keys.ts';
import type { StoreOp } from './store.ts';
import type { Deps, PuzzleRef } from './types.ts';

export type ResetResult =
  | { status: 'nothing_to_reset' }
  | {
      status: 'reset';
      /** True if the attempt was finished, so it was ranked and counted in the stats. */
      wasCompleted: boolean;
      /** How many terns the removed attempt had found. */
      ternsFound: number;
    }
  /** Other requests kept changing the same data; nothing was changed. */
  | { status: 'busy' };

/** Sets the games-played flair after a reset rolled the count back. Best effort. */
const updateFlair = async (
  deps: Deps,
  userId: string,
  played: number | null
): Promise<void> => {
  if (played === null) return;
  await bestEffort('Updating the played flair', async () => {
    const name = await deps.store.hGet(namesKey, userId);
    if (name !== undefined) await deps.reddit.setPlayedFlair(name, played);
  });
};

/**
 * Removes a user's attempt on one puzzle: the attempt record (found terns and their split times,
 * completion, shared flag), their leaderboard entry and the puzzle's entry in their index of
 * finished puzzles, in one transaction. A finished attempt also rolls the stats back: `played` goes down by one and, if this puzzle was the last one that counted
 * towards the streak, the streak steps back by one.
 *
 * `bestTimeMs` and `bestStreak` cannot be recomputed from what is stored, so they keep their
 * values. The name entry stays because other puzzles may use it. Other players' ranks follow
 * from the leaderboard order; the finish-order tie-break stored in later finishers' scores is
 * not rewritten.
 *
 * After a finished attempt is removed the player's games-played flair is set to the new count
 * (cleared at 0), best effort. Comments already posted (the shared result, challenges) are public
 * and are left alone, and so are the challenge records.
 */
export const resetAttempt = async (
  deps: Deps,
  puzzle: PuzzleRef,
  userId: string
): Promise<ResetResult> => {
  const { store } = deps;
  const attempt = attemptKey(puzzle.date, userId);
  const leaderboard = leaderboardKey(puzzle.date);
  const stats = statsKey(userId);

  for (let tries = 0; tries < MAX_TRANSACTION_ATTEMPTS; tries += 1) {
    const box: { result: ResetResult; played: number | null } = {
      result: { status: 'busy' },
      played: null,
    };
    const committed = await store.transact(
      [attempt, leaderboard, stats],
      async () => {
        const stored = await readAttempt(deps, puzzle, userId);
        if (!stored) {
          box.result = { status: 'nothing_to_reset' };
          return null;
        }
        const wasCompleted = stored.timeMs !== null;
        const ops: StoreOp[] = [
          { kind: 'del', key: attempt },
          { kind: 'zRem', key: leaderboard, member: userId },
          { kind: 'zRem', key: doneKey(userId), member: puzzle.date },
        ];
        if (wasCompleted) {
          const before = await readStats(deps, userId);
          const rolledBack = {
            ...before,
            played: Math.max(0, before.played - 1),
          };
          if (before.lastStreakNumber === puzzle.number) {
            rolledBack.streak = Math.max(0, before.streak - 1);
            rolledBack.lastStreakNumber =
              rolledBack.streak === 0 ? 0 : puzzle.number - 1;
          }
          box.played = rolledBack.played;
          ops.push({
            kind: 'hSet',
            key: stats,
            fields: statsFields(rolledBack),
          });
        }
        box.result = {
          status: 'reset',
          wasCompleted,
          ternsFound: stored.found.length,
        };
        return ops;
      }
    );
    if (box.result.status === 'nothing_to_reset') return box.result;
    if (committed) {
      await updateFlair(deps, userId, box.played);
      return box.result;
    }
    // Not reported as committed: if the attempt is gone the reset landed.
    if (!(await readAttempt(deps, puzzle, userId))) {
      await updateFlair(deps, userId, box.played);
      return box.result;
    }
  }
  return { status: 'busy' };
};
