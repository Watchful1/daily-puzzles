import type { Standing } from '../../shared/api.ts';
import { MIN_PLAYERS_FOR_STATS } from '../../shared/constants.ts';
import { standingFromTimes } from '../../shared/standing.ts';
import { STANDING_MAX_ENTRIES } from './constants.ts';
import { leaderboardKey } from './keys.ts';
import { scoreTimeMs } from './score.ts';
import type { Deps, PuzzleRef } from './types.ts';

/**
 * The standing of a player (or of a viewer who has not finished, with `userId` null or absent
 * from the leaderboard) on a puzzle, worked out from every score on its leaderboard. Reading
 * every score is one sorted-set read of at most STANDING_MAX_ENTRIES entries: cheap at the
 * expected few players a day, and bounded beyond that. Past the cap, or below
 * MIN_PLAYERS_FOR_STATS finishers, nothing is computed and both parts are null.
 */
export const readStanding = async (
  deps: Deps,
  puzzle: PuzzleRef,
  userId: string | null
): Promise<Standing> => {
  const key = leaderboardKey(puzzle.date);
  const total = await deps.store.zCard(key);
  if (total < MIN_PLAYERS_FOR_STATS || total > STANDING_MAX_ENTRIES) {
    return { percentile: null, histogram: null };
  }
  const all = await deps.store.zLowest(key, total);
  const mine = all.find((entry) => entry.member === userId);
  return standingFromTimes(
    all.map((entry) => scoreTimeMs(entry.score)),
    mine === undefined ? null : scoreTimeMs(mine.score)
  );
};
