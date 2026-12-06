// What the results screen shows, built from whichever source has the player's finished attempt.
import type { InitResponse, PlayerStats } from '../../shared/api.ts';

export type ResultData = {
  /** True when the time is on the leaderboard; false for local-only (logged-out) play. */
  ranked: boolean;
  /** The time, which includes the penalty of each hint. */
  timeMs: number;
  /** How many hints the player took. */
  hints: number;
  rank: number | null;
  totalPlayers: number | null;
  /** The percentage of other finishers beaten, or null while there are too few finishers. */
  percentile: number | null;
  /** True when this time is the player's best so far. */
  newBest: boolean;
  stats: PlayerStats | null;
  shared: boolean;
};

/** What the server reported when it recorded the player's completion. */
export type RankedOutcome = {
  timeMs: number;
  hints: number;
  rank: number;
  totalPlayers: number;
  percentile: number | null;
  newBest: boolean;
  stats: PlayerStats | null;
};

export const resultFromCompletion = (
  completion: RankedOutcome
): ResultData => ({
  ranked: true,
  timeMs: completion.timeMs,
  hints: completion.hints,
  rank: completion.rank,
  totalPlayers: completion.totalPlayers,
  percentile: completion.percentile,
  newBest: completion.newBest,
  stats: completion.stats,
  shared: false,
});

/** Null unless init says the player has already completed this puzzle. */
export const resultFromInit = (init: InitResponse): ResultData | null =>
  init.attempt.status === 'completed'
    ? {
        ranked: true,
        timeMs: init.attempt.timeMs,
        hints: init.attempt.hints,
        rank: init.attempt.rank,
        totalPlayers: init.totalPlayers,
        percentile: init.attempt.percentile,
        newBest: init.attempt.newBest,
        stats: init.stats,
        shared: init.attempt.shared,
      }
    : null;

export const resultFromLocalTime = (timeMs: number, hints = 0): ResultData => ({
  ranked: false,
  timeMs,
  hints,
  rank: null,
  totalPlayers: null,
  percentile: null,
  newBest: false,
  stats: null,
  shared: false,
});

/**
 * The result with whatever a newer `init` says about it. A ranked result adopts the rank,
 * percentile, field size and stats of a completed attempt in `init` (they change as others
 * finish); an `init` that predates the completion leaves the result as it is. `shared` only ever
 * turns on.
 */
export const refreshedResult = (
  result: ResultData,
  init: InitResponse
): ResultData => {
  const resolved = resultFromInit(init);
  if (!result.ranked || resolved === null) return result;
  return {
    ...resolved,
    stats: resolved.stats ?? result.stats,
    shared: result.shared || resolved.shared,
  };
};
