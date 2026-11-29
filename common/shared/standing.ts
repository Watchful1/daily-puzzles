// How a time compares with everyone else's on the same puzzle. Pure, so the server computes it
// from the leaderboard and tests can check it without a store.
import type { Histogram, Standing } from './api.ts';
import { HISTOGRAM_MAX_BUCKETS, MIN_PLAYERS_FOR_STATS } from './constants.ts';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

/** The bucket widths tried in order, narrowest first: the first that fits the times is used. */
export const BUCKET_WIDTHS_MS: readonly number[] = [
  5 * SECOND_MS,
  10 * SECOND_MS,
  15 * SECOND_MS,
  30 * SECOND_MS,
  MINUTE_MS,
  2 * MINUTE_MS,
  5 * MINUTE_MS,
  10 * MINUTE_MS,
  15 * MINUTE_MS,
  30 * MINUTE_MS,
  60 * MINUTE_MS,
];

/** The buckets needed to cover `lowMs` to `highMs` with buckets `widthMs` wide on a grid of that width. */
const bucketsNeeded = (
  lowMs: number,
  highMs: number,
  widthMs: number
): number => Math.floor(highMs / widthMs) - Math.floor(lowMs / widthMs) + 1;

/**
 * The narrowest round bucket width from BUCKET_WIDTHS_MS for which the times fit in at most
 * HISTOGRAM_MAX_BUCKETS buckets. Beyond the list the last width doubles until they fit.
 */
const chooseBucketWidth = (lowMs: number, highMs: number): number => {
  for (const width of BUCKET_WIDTHS_MS) {
    if (bucketsNeeded(lowMs, highMs, width) <= HISTOGRAM_MAX_BUCKETS) {
      return width;
    }
  }
  let width = BUCKET_WIDTHS_MS[BUCKET_WIDTHS_MS.length - 1] ?? MINUTE_MS;
  while (bucketsNeeded(lowMs, highMs, width) > HISTOGRAM_MAX_BUCKETS) {
    width *= 2;
  }
  return width;
};

/** Buckets `timesMs` (at least one) into equal round-width buckets and marks `myTimeMs`'s bucket. */
export const histogramOf = (
  timesMs: readonly number[],
  myTimeMs: number | null
): Histogram => {
  const low = Math.min(...timesMs);
  const high = Math.max(...timesMs);
  const bucketMs = chooseBucketWidth(low, high);
  const startMs = Math.floor(low / bucketMs) * bucketMs;
  const counts: number[] = Array.from(
    { length: bucketsNeeded(low, high, bucketMs) },
    () => 0
  );
  const indexOf = (timeMs: number): number =>
    Math.min(counts.length - 1, Math.floor((timeMs - startMs) / bucketMs));
  for (const time of timesMs) {
    const index = indexOf(time);
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return {
    bucketMs,
    startMs,
    counts,
    mine: myTimeMs === null ? null : indexOf(myTimeMs),
  };
};

/**
 * The standing of a viewer among all finishers. `timesMs` holds every finisher's time, the
 * viewer's included; `myTimeMs` is the viewer's own time or null if they have not finished.
 * Both parts are null with fewer than MIN_PLAYERS_FOR_STATS finishers. The percentile is the
 * share of the other finishers whose time is strictly slower than the viewer's, rounded down,
 * so equal times never count as beaten and 100 means the viewer was strictly fastest.
 */
export const standingFromTimes = (
  timesMs: readonly number[],
  myTimeMs: number | null
): Standing => {
  if (timesMs.length < MIN_PLAYERS_FOR_STATS) {
    return { percentile: null, histogram: null };
  }
  const histogram = histogramOf(timesMs, myTimeMs);
  if (myTimeMs === null) return { percentile: null, histogram };
  const slower = timesMs.filter((time) => time > myTimeMs).length;
  const others = timesMs.length - 1;
  return { percentile: Math.floor((100 * slower) / others), histogram };
};
