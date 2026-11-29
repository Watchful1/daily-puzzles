import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Histogram } from '../../shared/api.ts';
import {
  HISTOGRAM_TOP_HEIGHT,
  HISTOGRAM_VIEW_HEIGHT,
  HISTOGRAM_VIEW_WIDTH,
  histogramGeometry,
  histogramPlacement,
} from './histogram.ts';

const histogram: Histogram = {
  bucketMs: 10_000,
  startMs: 20_000,
  counts: [1, 4, 2, 0, 3],
  mine: 1,
};

void test('one bar per bucket, scaled to the tallest, inside the box', () => {
  const geometry = histogramGeometry(histogram);
  assert.equal(geometry.bars.length, 5);
  const tallest = geometry.bars[1];
  assert.ok(tallest);
  assert.ok(tallest.height > (geometry.bars[0]?.height ?? 0) * 3.9);
  for (const bar of geometry.bars) {
    assert.ok(bar.x >= 0 && bar.x + bar.width <= HISTOGRAM_VIEW_WIDTH);
    assert.ok(bar.y >= 0 && bar.y + bar.height <= HISTOGRAM_VIEW_HEIGHT + 1e-9);
  }
  // Every bar sits on the baseline.
  for (const bar of geometry.bars) {
    assert.ok(Math.abs(bar.y + bar.height - HISTOGRAM_VIEW_HEIGHT) < 1e-9);
  }
  // Room is left above the tallest bar for the marker.
  assert.ok(tallest.y > 0);
});

void test('an empty bucket has no height and a non-empty one is at least visible', () => {
  const geometry = histogramGeometry({ ...histogram, counts: [1, 100, 0] });
  assert.equal(geometry.bars[2]?.height, 0);
  assert.ok((geometry.bars[0]?.height ?? 0) >= 1);
});

void test("only the viewer's bucket is marked, and the marker is above it", () => {
  const geometry = histogramGeometry(histogram);
  assert.deepEqual(
    geometry.bars.map((bar) => bar.mine),
    [false, true, false, false, false]
  );
  const mine = geometry.bars[1];
  assert.ok(mine && geometry.marker);
  assert.ok(Math.abs(geometry.marker.x - (mine.x + mine.width / 2)) < 1e-9);
  assert.ok(geometry.marker.y < mine.y);
});

void test('without a viewer bucket nothing is marked', () => {
  const geometry = histogramGeometry({ ...histogram, mine: null });
  assert.equal(geometry.marker, null);
  assert.ok(geometry.bars.every((bar) => !bar.mine));
  assert.doesNotMatch(geometry.summary, /Your time/);
});

void test('axis labels are the first lower edge and the last upper edge, as times', () => {
  const geometry = histogramGeometry(histogram);
  assert.equal(geometry.startLabel, '0:20.0');
  assert.equal(geometry.endLabel, '1:10.0');
});

void test('the summary reads the whole chart', () => {
  const geometry = histogramGeometry(histogram);
  assert.equal(
    geometry.summary,
    '10 finishing times from 0:20.0 to 1:10.0. Most common: 0:30.0 to 0:40.0, 4 players. Your time is in 0:30.0 to 0:40.0.'
  );
});

void test('a single bucket is one centred bar of limited width', () => {
  const geometry = histogramGeometry({
    bucketMs: 5000,
    startMs: 60_000,
    counts: [7],
    mine: 0,
  });
  assert.equal(geometry.bars.length, 1);
  const bar = geometry.bars[0];
  assert.ok(bar);
  assert.ok(bar.width < HISTOGRAM_VIEW_WIDTH / 2);
  assert.ok(Math.abs(bar.x + bar.width / 2 - HISTOGRAM_VIEW_WIDTH / 2) < 1e-9);
  assert.equal(bar.mine, true);
  assert.equal(geometry.startLabel, '1:00.0');
  assert.equal(geometry.endLabel, '1:05.0');
  assert.match(
    geometry.summary,
    /^7 finishing times from 1:00\.0 to 1:05\.0\./
  );
});

void test('a single finisher reads in the singular', () => {
  const geometry = histogramGeometry({
    bucketMs: 5000,
    startMs: 0,
    counts: [1],
    mine: null,
  });
  assert.match(geometry.summary, /^1 finishing time from/);
  assert.match(geometry.summary, /1 player\.$/);
});

void test('ten buckets fit without overlapping', () => {
  const geometry = histogramGeometry({
    bucketMs: 15_000,
    startMs: 0,
    counts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    mine: 9,
  });
  for (let i = 1; i < geometry.bars.length; i++) {
    const before = geometry.bars[i - 1];
    const bar = geometry.bars[i];
    assert.ok(before && bar);
    assert.ok(before.x + before.width <= bar.x);
  }
});

void test('placement: beside the list when wide, above when tall enough, else hidden', () => {
  assert.equal(histogramPlacement(900, 400), 'side');
  assert.equal(histogramPlacement(520, 120), 'side');
  assert.equal(histogramPlacement(448, 300), 'top');
  assert.equal(histogramPlacement(296, 252), 'top');
  assert.equal(histogramPlacement(296, 229), 'hidden');
  assert.equal(histogramPlacement(296, 90), 'hidden');
  assert.equal(histogramPlacement(900, 100), 'hidden');
  assert.ok(HISTOGRAM_TOP_HEIGHT < 100);
});
