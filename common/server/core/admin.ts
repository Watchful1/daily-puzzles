// Moderator and testing tools. Each function acts on the data it is given; who may call it is
// decided by the route (Reddit only shows moderator menu items to moderators).
import { bestEffort } from './bestEffort.ts';
import type { TernIds } from '../../shared/api.ts';
import { findTerns } from '../../shared/cards.ts';
import { boardFor } from './boards.ts';
import {
  DONE_INDEX_MAX,
  MAX_TRANSACTION_ATTEMPTS,
  SAMPLE_HISTORY_COUNT,
} from './constants.ts';
import { readAttempt, readStats, statsFields } from './game.ts';
import {
  attemptKey,
  doneKey,
  hintsKey,
  leaderboardKey,
  nameIdsKey,
  namesKey,
  statsKey,
} from './keys.ts';
import { deleteUserData } from './userData.ts';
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
 * completion, shared flag, hints), their leaderboard entry and the puzzle's entry in their index of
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
          { kind: 'hDel', key: hintsKey(puzzle.date), field: userId },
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

const DAY_MS = 86_400_000;

/** A repeatable stream of numbers from 0 up to 1, different for each seed text. */
const randomFrom = (seed: string): (() => number) => {
  let state = 2166136261;
  for (const char of seed) {
    state = Math.imul(state ^ (char.codePointAt(0) ?? 0), 16777619);
  }
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
};

/**
 * The sample puzzles for a collection: one for each of the `count` days before puzzle 1, counted
 * back from the given puzzle on the assumption of one puzzle a day. They are numbered 0, -1 and
 * so on, so no post ever belongs to one.
 */
const samplePuzzles = (puzzle: PuzzleRef, count: number): PuzzleRef[] => {
  const first =
    Date.parse(`${puzzle.date}T00:00:00Z`) - (puzzle.number - 1) * DAY_MS;
  return Array.from({ length: count }, (_, i) => ({
    date: new Date(first - (i + 1) * DAY_MS).toISOString().slice(0, 10),
    number: 0 - i,
  }));
};

/**
 * Adds made-up finished puzzles to a user's collection so it can be seen full: for each sample
 * day, the day's real board solved in a made-up order with made-up times. Only the attempt and
 * the index of finished puzzles are written, so no leaderboard and no statistic changes. Days
 * the user already has are left alone. Returns how many were added.
 */
export const addSampleHistory = async (
  deps: Deps,
  puzzle: PuzzleRef,
  userId: string,
  count: number = SAMPLE_HISTORY_COUNT
): Promise<number> => {
  const { store } = deps;
  let added = 0;
  for (const sample of samplePuzzles(puzzle, count)) {
    if (await readAttempt(deps, sample, userId)) continue;
    const random = randomFrom(`${deps.app.id}:${sample.date}`);
    const found: TernIds[] = findTerns(boardFor(deps.app, sample.date));
    for (let i = found.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const [a, b] = [found[i], found[j]];
      if (a !== undefined && b !== undefined) {
        found[i] = b;
        found[j] = a;
      }
    }
    let elapsed = 0;
    const foundAtMs = found.map(() => {
      elapsed += 3000 + Math.floor(random() * 22_000);
      return elapsed;
    });
    await store.hSet(attemptKey(sample.date, userId), {
      startedAt: String(Date.parse(`${sample.date}T12:00:00Z`)),
      found: JSON.stringify(found),
      foundAtMs: JSON.stringify(foundAtMs),
      timeMs: String(elapsed),
    });
    await store.zAdd(doneKey(userId), sample.date, -sample.number);
    added += 1;
  }
  return added;
};

/**
 * Removes the sample puzzles from a user's collection: every entry of their index numbered 0 or
 * below, with its attempt. Returns how many were removed.
 */
export const clearSampleHistory = async (
  deps: Deps,
  userId: string
): Promise<number> => {
  const { store } = deps;
  const entries = await store.zLowest(doneKey(userId), DONE_INDEX_MAX);
  const samples = entries.filter((entry) => entry.score >= 0);
  if (samples.length === 0) return 0;
  await store.del(samples.map((entry) => attemptKey(entry.member, userId)));
  await store.zRem(
    doneKey(userId),
    samples.map((entry) => entry.member)
  );
  return samples.length;
};

/**
 * Removes everything stored for the player with this username, as the sweep does for a deleted
 * Reddit account: their times stay on the leaderboards as "[deleted]". A player who has finished
 * a puzzle is found by the name stored then; anyone else is looked up on Reddit, since nothing
 * of theirs is stored under a name. Returns false when neither knows the name.
 */
export const removePlayer = async (
  deps: Deps,
  username: string
): Promise<boolean> => {
  const userId =
    (await deps.store.hGet(nameIdsKey, username.toLowerCase())) ??
    (await deps.reddit.getUserId(username));
  if (userId === null) return false;
  await deleteUserData(deps, userId);
  return true;
};
