// The player's collection: every puzzle they have finished, read through their index of finished
// puzzles (see doneKey in keys.ts).
import type { CollectionResponse, FinishedPuzzle } from '../../shared/api.ts';
import { COLLECTION_LIMIT } from './constants.ts';
import { readAttempt } from './game.ts';
import { doneKey } from './keys.ts';
import type { Deps, Player } from './types.ts';

/**
 * The puzzles the player has finished, newest first: the `limit` newest in their index, where
 * `limit` is at most (and by default) COLLECTION_LIMIT. An index entry whose attempt is missing
 * or not completed is left out, so the answer can be shorter than the index. Empty when logged
 * out.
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

  const entries = await deps.store.zLowest(doneKey(player.id), limit);
  const read = await Promise.all(
    entries.map(async (entry): Promise<FinishedPuzzle | null> => {
      const puzzle = { date: entry.member, number: 0 - entry.score };
      const stored = await readAttempt(deps, puzzle, player.id);
      if (!stored || stored.timeMs === null) return null;
      return {
        ...puzzle,
        timeMs: stored.timeMs,
        found: stored.found,
        foundAtMs: stored.foundAtMs,
      };
    })
  );
  return { puzzles: read.filter((puzzle) => puzzle !== null) };
};
