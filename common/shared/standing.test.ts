import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HISTOGRAM_MAX_BUCKETS } from './constants.ts';
import { histogramOf, standingFromTimes } from './standing.ts';

const seconds = (...values: number[]): number[] =>
  values.map((value) => value * 1000);

void test('no standing at all below five finishers', () => {
  for (const times of [[], seconds(10), seconds(10, 20, 30, 40)]) {
    assert.deepEqual(standingFromTimes(times, times[0] ?? null), {
      percentile: null,
      histogram: null,
    });
  }
});

void test('five finishers give a percentile and a histogram', () => {
  const times = seconds(10, 20, 30, 40, 50);
  const fastest = standingFromTimes(times, 10_000);
  assert.equal(fastest.percentile, 100);
  assert.ok(fastest.histogram);
  const slowest = standingFromTimes(times, 50_000);
  assert.equal(slowest.percentile, 0);
  assert.equal(standingFromTimes(times, 30_000).percentile, 50);
});

void test('the percentile rounds down and never counts equal times as beaten', () => {
  // Beats 1 of 3 others: 33.3 rounds down to 33.
  assert.equal(
    standingFromTimes(seconds(10, 20, 30, 40, 50, 60), 50_000).percentile,
    20
  );
  assert.equal(
    standingFromTimes(seconds(10, 20, 30, 30, 30, 90, 95), 30_000).percentile,
    33
  );
  // Everyone tied: nobody was beaten.
  assert.equal(
    standingFromTimes(seconds(30, 30, 30, 30, 30), 30_000).percentile,
    0
  );
});

void test('a viewer who has not finished gets a histogram without their bucket', () => {
  const standing = standingFromTimes(seconds(10, 20, 30, 40, 50), null);
  assert.equal(standing.percentile, null);
  assert.equal(standing.histogram?.mine, null);
});

void test('twelve finishers: counts add up and the viewer is in the right bucket', () => {
  const times = seconds(31, 33, 38, 44, 47, 52, 58, 61, 66, 72, 85, 97);
  const standing = standingFromTimes(times, 52_000);
  const histogram = standing.histogram;
  assert.ok(histogram);
  assert.equal(
    histogram.counts.reduce((sum, n) => sum + n, 0),
    12
  );
  assert.ok(histogram.counts.length <= HISTOGRAM_MAX_BUCKETS);
  assert.ok(histogram.mine !== null);
  const index = histogram.mine;
  assert.ok(52_000 >= histogram.startMs + index * histogram.bucketMs);
  assert.ok(52_000 < histogram.startMs + (index + 1) * histogram.bucketMs);
  assert.equal(histogram.startMs % histogram.bucketMs, 0);
  // 31 s to 97 s fits in seven 10-second buckets from 30 s.
  assert.equal(histogram.bucketMs, 10_000);
  assert.equal(histogram.startMs, 30_000);
  // 52 s beats 6 of the 11 others.
  assert.equal(standing.percentile, 54);
});

void test('the bucket width is the narrowest round one that fits in ten buckets', () => {
  const cases: [number[], number][] = [
    [seconds(30, 31, 32, 33, 34), 5_000],
    [seconds(30, 60, 70, 80, 85), 10_000],
    [seconds(30, 100, 110, 120, 125), 10_000],
    [seconds(30, 150, 155, 160, 165), 15_000],
    [seconds(30, 300, 310, 320, 325), 30_000],
    [seconds(30, 3000, 3100, 3200, 3300), 10 * 60_000],
    [seconds(30, 560, 570, 580, 590), 60_000],
    [seconds(30, 1000, 1050, 1090, 1100), 2 * 60_000],
    [seconds(30, 2500, 2600, 2650, 2700), 5 * 60_000],
  ];
  for (const [times, width] of cases) {
    assert.equal(histogramOf(times, null).bucketMs, width, times.join());
  }
});

void test('very slow times widen the buckets beyond the list instead of overflowing', () => {
  const histogram = histogramOf(seconds(60, 60 * 60 * 100), null);
  assert.ok(histogram.counts.length <= HISTOGRAM_MAX_BUCKETS);
  assert.equal(
    histogram.counts.reduce((sum, n) => sum + n, 0),
    2
  );
});

void test('identical times make one bucket', () => {
  const histogram = histogramOf(seconds(42, 42, 42, 42, 42), 42_000);
  assert.deepEqual(histogram.counts, [5]);
  assert.equal(histogram.mine, 0);
});
