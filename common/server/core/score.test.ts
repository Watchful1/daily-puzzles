import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leaderboardScore, scoreTimeMs } from './score.ts';

void test('the time survives in the score, even for a very long attempt', () => {
  for (const timeMs of [0, 1, 83_456, 6e8]) {
    for (const finishOrder of [0, 1, 999_999, 5_000_000]) {
      assert.equal(
        scoreTimeMs(leaderboardScore(timeMs, finishOrder)),
        timeMs,
        `${timeMs} / ${finishOrder}`
      );
    }
  }
});

void test('a later finisher scores higher on equal times, even at a large time and order', () => {
  const timeMs = 6e8;
  for (const order of [0, 1, 10, 500_000, 999_997]) {
    assert.ok(
      leaderboardScore(timeMs, order) < leaderboardScore(timeMs, order + 1),
      `order ${order}`
    );
  }
});

void test('a faster time always beats a slower one whatever the finish order', () => {
  assert.ok(leaderboardScore(6e8 - 1, 999_999) < leaderboardScore(6e8, 0));
  assert.ok(leaderboardScore(1000, 5_000_000) < leaderboardScore(1001, 0));
});
