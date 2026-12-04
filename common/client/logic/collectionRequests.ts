// Which results of a player's collection to ask the server for, and when to try again.
import { COLLECTION_RESULTS_LIMIT } from '../../shared/constants.ts';

/** How many times a request for results is made before it is given up. */
export const RESULT_TRIES = 3;

/** How long to wait before trying a failed request for results again, in milliseconds. */
export const RESULT_RETRY_MS = 1500;

/**
 * The requests to make for these dates: the ones not in `asked` (loaded or on their way), each
 * once, in batches no larger than the server answers.
 */
export const planResultRequests = (
  dates: readonly string[],
  asked: ReadonlySet<string>,
  size: number = COLLECTION_RESULTS_LIMIT
): string[][] => {
  const fresh = [...new Set(dates)].filter((date) => !asked.has(date));
  const batches: string[][] = [];
  for (let at = 0; at < fresh.length; at += Math.max(1, size)) {
    batches.push(fresh.slice(at, at + Math.max(1, size)));
  }
  return batches;
};
