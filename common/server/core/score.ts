import { SCORE_ORDER_SCALE } from './constants.ts';

/**
 * The score that ranks a finish (lower is better): the time, then the number of players who had
 * already finished as a tiebreak, so an earlier finisher ranks ahead on equal times.
 */
export const leaderboardScore = (timeMs: number, finishOrder: number): number =>
  timeMs + Math.min(finishOrder, SCORE_ORDER_SCALE - 1) / SCORE_ORDER_SCALE;

/** The whole milliseconds of a leaderboard score. */
export const scoreTimeMs = (score: number): number => Math.floor(score);
