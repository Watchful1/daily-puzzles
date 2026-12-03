// The player's collection: every puzzle that has been posted, with the player's result on the
// ones they have finished (read through their index of finished puzzles; see doneKey in keys.ts).
import type { CollectionPuzzle, CollectionResponse } from '../../shared/api.ts';
import { COLLECTION_LIMIT } from './constants.ts';
import { readAttempt } from './game.ts';
import { datesKey, doneKey, puzzleKey } from './keys.ts';
import { parseNumber } from './parse.ts';
import type { Deps, Player } from './types.ts';

/**
 * The puzzles of a player's collection, oldest first: every puzzle that has a post, and every
 * puzzle in the player's index of finished puzzles (which can hold puzzles without a post), each
 * with the player's result if they finished it. Only the `limit` newest are given, where `limit`
 * is at most (and by default) COLLECTION_LIMIT. Empty when logged out.
 */
export const getCollection = async (
  deps: Deps,
  input: { player: Player | null; limit?: number }
): Promise<CollectionResponse> => {
  const { player } = input;
  if (!player) return { puzzles: [] };
  const limit = Math.min(
    COLLECTION_LIMIT,
    Math.max(0, Math.floor(input.limit ?? COLLECTION_LIMIT))
  );
  if (limit === 0) return { puzzles: [] };

  const { store } = deps;
  const [dates, done] = await Promise.all([
    store.hGetAll(datesKey),
    store.zLowest(doneKey(player.id), limit),
  ]);
  const finished = new Set(done.map((entry) => entry.member));
  const numbers = new Map<string, number>();
  for (const [number, date] of Object.entries(dates)) {
    numbers.set(date, parseNumber(number, 0));
  }
  for (const entry of done) numbers.set(entry.member, 0 - entry.score);
  const newest = [...numbers]
    .map(([date, number]) => ({ date, number }))
    .sort((a, b) => a.number - b.number)
    .slice(-limit);

  const read = await Promise.all(
    newest.map(async (puzzle): Promise<CollectionPuzzle | null> => {
      const [postId, stored] = await Promise.all([
        store.hGet(puzzleKey(puzzle.date), 'postId'),
        finished.has(puzzle.date) ? readAttempt(deps, puzzle, player.id) : null,
      ]);
      const result =
        stored && stored.timeMs !== null
          ? {
              timeMs: stored.timeMs,
              found: stored.found,
              foundAtMs: stored.foundAtMs,
            }
          : null;
      // A puzzle with neither a post nor a result has nothing to show or open.
      if (postId === undefined && result === null) return null;
      return { ...puzzle, postId: postId ?? null, result };
    })
  );
  return { puzzles: read.filter((puzzle) => puzzle !== null) };
};
