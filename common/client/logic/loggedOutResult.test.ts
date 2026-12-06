import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InitResponse } from '../../shared/api.ts';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import type { LoggedOutResult } from './loggedOutResult.ts';
import { parseLoggedOutResult } from './loggedOutResult.ts';
import { initialScreen, reconcileScreen } from './screen.ts';

const DATE = '2026-11-20';

const KEPT: LoggedOutResult = {
  date: DATE,
  timeMs: 83_456,
  hints: 0,
  board: FIXTURE_BOARD,
  terns: FIXTURE_TERNS,
  foundAtMs: FIXTURE_TERNS.map((_, i) => 10_000 * (i + 1)),
};

const init = (username: string | null): InitResponse => ({
  puzzle: { date: DATE, number: 3, isCurrent: true },
  username,
  stats: null,
  totalPlayers: 4,
  shareAvailable: true,
  attempt: { status: 'not_started' },
  serverNow: 0,
  nextPuzzleAt: 0,
  joined: false,
  challenges: [],
  challengesLeft: 3,
  challengedBy: [],
  muted: null,
  timerHidden: null,
  admin: false,
});

void test('a kept result reads back for its own puzzle only', () => {
  const raw = JSON.stringify(KEPT);
  assert.deepEqual(parseLoggedOutResult(raw, DATE), KEPT);
  assert.equal(parseLoggedOutResult(raw, '2026-11-21'), null);
  assert.equal(parseLoggedOutResult(null, DATE), null);
});

void test('anything that is not a whole result is ignored', () => {
  const broken: unknown[] = [
    'not json',
    '[]',
    JSON.stringify({ ...KEPT, timeMs: -1 }),
    JSON.stringify({ ...KEPT, timeMs: '83456' }),
    JSON.stringify({ ...KEPT, board: FIXTURE_BOARD.slice(1) }),
    JSON.stringify({ ...KEPT, terns: [[0, 0, 1]] }),
    JSON.stringify({ ...KEPT, foundAtMs: [1000] }),
  ];
  for (const raw of broken) {
    assert.equal(
      parseLoggedOutResult(typeof raw === 'string' ? raw : null, DATE),
      null
    );
  }
});

void test('a visitor who is still logged out comes back to the kept result', () => {
  const screen = initialScreen(init(null), 0, KEPT);
  assert.equal(screen.kind, 'results');
  if (screen.kind !== 'results') return;
  assert.equal(screen.result.ranked, false);
  assert.equal(screen.result.timeMs, KEPT.timeMs);
  assert.deepEqual(screen.found, KEPT.terns);
  assert.deepEqual(screen.board, KEPT.board);
  // A refresh leaves that screen alone.
  assert.equal(reconcileScreen(screen, init(null), 5), screen);
});

void test('once logged in, the kept result gives way to the ready screen', () => {
  assert.equal(initialScreen(init('a'), 0, KEPT).kind, 'ready');
  assert.equal(initialScreen(init(null), 0, null).kind, 'ready');
});
