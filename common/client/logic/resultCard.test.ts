import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ternSquares } from '../../shared/format.ts';
import type { InitResponse } from '../../shared/api.ts';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import { pickChallenges } from './live.ts';
import type { ResultData } from './result.ts';
import { refreshedResult, resultFromLocalTime } from './result.ts';
import {
  nextPuzzleOutText,
  fitRows,
  nextTernText,
  rankLine,
  serverTimeAt,
  squaresRow,
  statsLine,
} from './resultCard.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

// Rank line

void test('rank line with 132 players and a percentile', () => {
  assert.equal(rankLine(14, 132, 89), '#14 of 132 · faster than 89%');
});

void test('rank line with 5 players has a percentile; with 4 it does not', () => {
  assert.equal(rankLine(2, 5, 75), '#2 of 5 · faster than 75%');
  assert.equal(rankLine(2, 4, null), '#2 of 4');
});

void test('rank line with 2 players, both orders', () => {
  assert.equal(rankLine(1, 2, null), '#1 of 2');
  assert.equal(rankLine(2, 2, null), '#2 of 2');
});

void test('a single player is the first to finish, never "#1 of 1"', () => {
  assert.equal(rankLine(1, 1, null), 'First to finish');
  assert.equal(rankLine(1, 0, null), 'First to finish');
  assert.equal(rankLine(1, null, null), 'First to finish');
});

void test('a percentile of 0 still reads when there are enough finishers', () => {
  assert.equal(rankLine(5, 5, 0), '#5 of 5 · faster than 0%');
});

void test('an unranked result has no rank line', () => {
  assert.equal(rankLine(null, null, null), null);
});

void test('a field size that lags behind the rank is raised to the rank', () => {
  assert.equal(rankLine(3, 2, null), '#3 of 3');
});

// Squares and stats

void test('squares match the share comment squares', () => {
  const splits = [5000, 20_000, 40_000, 100_000, 105_000, 108_000];
  const row = squaresRow(TERN, splits);
  assert.equal(row?.text, ternSquares(splits));
  assert.match(row?.label ?? '', /green, yellow, orange, red, green, green/);
});

void test('squares are null with an unknown split or the wrong count', () => {
  assert.equal(squaresRow(TERN, [1000, null, 3000, 4000, 5000, 6000]), null);
  assert.equal(squaresRow(TERN, [1000, 2000]), null);
  assert.equal(squaresRow(TERN, []), null);
});

void test('stats line', () => {
  assert.equal(
    statsLine({ currentStreak: 3, bestStreak: 5, bestTimeMs: 1, played: 12 }),
    'Streak 3 · 12 played'
  );
  assert.equal(statsLine(null), null);
});

// Countdown

const HOUR = 3_600_000;
const MIN = 60_000;

void test('serverTimeAt adds the local time since the response', () => {
  assert.equal(serverTimeAt(1_000_000, 500, 500), 1_000_000);
  assert.equal(serverTimeAt(1_000_000, 500, 2500), 1_002_000);
});

void test('countdown before the rollover', () => {
  const next = 10 * HOUR;
  assert.equal(
    nextTernText(TERN, next, next - (3 * HOUR + 12 * MIN), 0, 0),
    'Next Tern in 3h 12m'
  );
  assert.equal(
    nextTernText(TERN, next, next - 3 * HOUR, 0, 0),
    'Next Tern in 3h'
  );
  assert.equal(
    nextTernText(TERN, next, next - 42 * MIN, 0, 0),
    'Next Tern in 42m'
  );
});

void test('the countdown rounds minutes up and never reads 0m', () => {
  const next = 10 * HOUR;
  assert.equal(
    nextTernText(TERN, next, next - 30_000, 0, 0),
    'Next Tern in 1m'
  );
  assert.equal(
    nextTernText(TERN, next, next - (MIN + 1), 0, 0),
    'Next Tern in 2m'
  );
});

void test('countdown counts down with the local clock and switches at the rollover', () => {
  const next = 10 * HOUR;
  const serverNow = next - 5 * MIN;
  assert.equal(
    nextTernText(TERN, next, serverNow, 1000, 1000),
    'Next Tern in 5m'
  );
  assert.equal(
    nextTernText(TERN, next, serverNow, 1000, 1000 + 2 * MIN),
    'Next Tern in 3m'
  );
  assert.equal(
    nextTernText(TERN, next, serverNow, 1000, 1000 + 5 * MIN),
    nextPuzzleOutText(TERN)
  );
  assert.equal(
    nextTernText(TERN, next, serverNow, 1000, 1000 + 6 * MIN),
    nextPuzzleOutText(TERN)
  );
});

void test('countdown after the rollover on the server clock', () => {
  const next = 10 * HOUR;
  assert.equal(nextTernText(TERN, next, next, 0, 0), nextPuzzleOutText(TERN));
  assert.equal(
    nextTernText(TERN, next, next + HOUR, 0, 0),
    nextPuzzleOutText(TERN)
  );
});

void test('a skewed client wall clock changes nothing: only the server time and the local elapsed time count', () => {
  const next = 1_900_000_000_000;
  const serverNow = next - 2 * HOUR;
  // The client's own Date.now() could be hours off; it is not an input.
  const text = nextTernText(TERN, next, serverNow, 12_345, 12_345 + 30 * MIN);
  assert.equal(text, 'Next Tern in 1h 30m');
});

// Row fitting

void test('fitRows keeps the rows that fit in priority order and skips ones that do not', () => {
  const rows = [
    { id: 'a', height: 20 },
    { id: 'b', height: 52 },
    { id: 'c', height: 18 },
  ];
  assert.deepEqual([...fitRows(200, rows, 4)], ['a', 'b', 'c']);
  assert.deepEqual([...fitRows(50, rows, 4)], ['a', 'c']);
  assert.deepEqual([...fitRows(10, rows, 4)], []);
  assert.deepEqual([...fitRows(-5, rows, 4)], []);
});

// Result merging

const stats = { currentStreak: 2, bestStreak: 2, bestTimeMs: 6000, played: 4 };

const initWith = (patch: Partial<InitResponse>): InitResponse => ({
  puzzle: { date: '2026-11-20', number: 3, isCurrent: true },
  username: 'alice',
  attempt: {
    status: 'completed',
    board: FIXTURE_BOARD,
    found: FIXTURE_TERNS,
    foundAtMs: [1, 2, 3, 4, 5, 6],
    timeMs: 6000,
    hints: 0,
    rank: 3,
    percentile: 60,
    newBest: false,
    shared: true,
  },
  stats,
  totalPlayers: 9,
  shareAvailable: true,
  serverNow: 0,
  nextPuzzleAt: 0,
  joined: false,
  challenges: [],
  challengesLeft: 3,
  challengedBy: [],
  muted: null,
  timerHidden: null,
  admin: false,
  ...patch,
});

const ranked: ResultData = {
  ranked: true,
  timeMs: 6000,
  hints: 0,
  rank: 1,
  totalPlayers: 1,
  percentile: null,
  newBest: true,
  stats: null,
  shared: false,
};

void test('a refreshed init updates a ranked result with the new rank, field size and share', () => {
  const next = refreshedResult(ranked, initWith({}));
  assert.equal(next.rank, 3);
  assert.equal(next.totalPlayers, 9);
  assert.equal(next.percentile, 60);
  assert.equal(next.shared, true);
  assert.deepEqual(next.stats, stats);
});

void test('an init from before the completion leaves the result alone', () => {
  const stale = initWith({ attempt: { status: 'not_started' } });
  assert.equal(refreshedResult(ranked, stale), ranked);
});

void test('a local result is never replaced by an init', () => {
  const local = resultFromLocalTime(5000);
  assert.equal(refreshedResult(local, initWith({})), local);
});

void test('shared only turns on', () => {
  const sharedResult = { ...ranked, shared: true };
  const init = initWith({});
  const unshared = {
    ...init,
    attempt:
      init.attempt.status === 'completed'
        ? { ...init.attempt, shared: false }
        : init.attempt,
  };
  assert.equal(refreshedResult(sharedResult, unshared).shared, true);
});

// Challenge list freshness

void test("the player's own challenge list wins only while it is newer than the init", () => {
  const init = { challenges: [], challengesLeft: 3 };
  const local = {
    challenges: [
      {
        username: 'bob',
        result: 'pending' as const,
        theirTimeMs: null,
        avatarUrl: null,
      },
    ],
    challengesLeft: 2,
    at: 500,
  };
  assert.equal(pickChallenges(init, 400, local).challengesLeft, 2);
  assert.equal(pickChallenges(init, 600, local).challengesLeft, 3);
  assert.equal(pickChallenges(init, 500, local).challengesLeft, 3);
  assert.equal(pickChallenges(init, 400, null).challengesLeft, 3);
});

void test('the countdown, the new-puzzle line and the squares label use the app\x27s words', () => {
  assert.equal(
    nextTernText(PATCHWORK, 3 * HOUR, 0, 0, 0),
    'Next Patchwork in 3h'
  );
  assert.equal(nextPuzzleOutText(PATCHWORK), 'A new Patchwork is out');
  const row = squaresRow(
    PATCHWORK,
    [5000, 20_000, 40_000, 100_000, 105_000, 108_000]
  );
  assert.match(row?.label ?? '', /^How fast each strip was found/);
});
