import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ErrorCode, TernIds } from '../../shared/api.ts';
import { cardFromId } from '../../shared/cards.ts';
import { isRecord } from '../../shared/guards.ts';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import { describeCard } from './cardText.ts';
import { paletteById } from './palette.ts';
import {
  CONFIRM_LOST_AFTER,
  confirmDelayMs,
  isConnectionLost,
} from './confirm.ts';
import { playersLine } from './copy.ts';
import { wrapFocusIndex } from './focusTrap.ts';
import {
  isBoard,
  isErrorResponse,
  isGuessResponse,
  isInitResponse,
  isFoundList,
  isStartResponse,
} from './guards.ts';
import { addConfirmed, decideRefresh } from './refresh.ts';
import { isRetryableFailure } from './retry.ts';
import { initialGameState } from './gameState.ts';
import { gameStatus } from './status.ts';
import { TERN } from '../../shared/apps.ts';

// Retry classification

void test('network failures and timeouts (no status) are retryable', () => {
  assert.equal(isRetryableFailure(null, null), true);
});

void test('5xx, 408 and 429 are retryable', () => {
  for (const status of [500, 502, 503, 504, 408, 429]) {
    assert.equal(isRetryableFailure(status, null), true, String(status));
  }
});

void test("the server's retry code is retryable whatever the status", () => {
  assert.equal(isRetryableFailure(503, 'retry'), true);
  assert.equal(isRetryableFailure(409, 'retry'), true);
});

void test('other statuses and codes are final', () => {
  const finalCodes: ErrorCode[] = [
    'bad_request',
    'unauthorized',
    'not_found',
    'not_started',
    'already_completed',
    'already_shared',
    'share_unavailable',
    'internal',
  ];
  for (const status of [200, 400, 401, 403, 404, 409]) {
    assert.equal(isRetryableFailure(status, null), false, String(status));
    for (const code of finalCodes) {
      assert.equal(
        isRetryableFailure(status, code),
        false,
        `${status} ${code}`
      );
    }
  }
});

// Stale refresh

const [t0, t1, t2] = FIXTURE_TERNS;
if (!t0 || !t1 || !t2) throw new Error('fixture needs three terns');

/** Terns with split times of 1 s, 2 s and so on. */
const found = (...terns: TernIds[]) => ({
  found: terns,
  foundAtMs: terns.map((_, i) => 1000 * (i + 1)),
});

void test('a refresh that started before an applied guess response is discarded', () => {
  assert.deepEqual(
    decideRefresh({
      appliedAtStart: 3,
      appliedNow: 4,
      refresh: found(t0),
      confirmed: found(t0, t1),
    }),
    { kind: 'discard' }
  );
});

void test('a refresh with no newer response is applied', () => {
  assert.deepEqual(
    decideRefresh({
      appliedAtStart: 2,
      appliedNow: 2,
      refresh: found(t0, t1),
      confirmed: found(t0),
    }),
    { kind: 'apply', server: found(t0, t1) }
  );
});

void test('an applied refresh never drops a tern a guess response confirmed', () => {
  assert.deepEqual(
    decideRefresh({
      appliedAtStart: 1,
      appliedNow: 1,
      refresh: found(t0),
      confirmed: found(t0, t1, t2),
    }),
    { kind: 'apply', server: found(t0, t1, t2) }
  );
  assert.deepEqual(
    decideRefresh({
      appliedAtStart: 0,
      appliedNow: 0,
      refresh: found(),
      confirmed: found(t1),
    }),
    { kind: 'apply', server: found(t1) }
  );
});

void test('addConfirmed keeps order and ignores repeats', () => {
  const same: TernIds = [t0[0], t0[1], t0[2]];
  assert.deepEqual(addConfirmed(found(t0), found(same, t1)), found(t0, t1));
  assert.deepEqual(addConfirmed(found(), found()), found());
  // A tern keeps the split time of the list it first appeared in.
  assert.deepEqual(
    addConfirmed(
      { found: [t0], foundAtMs: [1000] },
      { found: [same, t1], foundAtMs: [9999, 2000] }
    ),
    { found: [t0, t1], foundAtMs: [1000, 2000] }
  );
});

// Confirming state

void test('confirmation polling backs off 3 s, 6 s, 12 s and caps at 15 s', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 10].map(confirmDelayMs),
    [3000, 6000, 12000, 15000, 15000, 15000]
  );
});

void test('the connection counts as lost after three failed polls in a row', () => {
  assert.equal(CONFIRM_LOST_AFTER, 3);
  assert.equal(isConnectionLost(2), false);
  assert.equal(isConnectionLost(3), true);
});

void test('a finished ranked game says so when the connection is lost', () => {
  const finished = initialGameState(FIXTURE_BOARD, FIXTURE_TERNS);
  assert.equal(
    gameStatus(TERN, finished, 'idle', true, true).text,
    'Connection lost. Retrying…'
  );
  // The queue's own retrying message stays visible in this state too.
  assert.match(
    gameStatus(TERN, finished, 'retrying', true, false).text,
    /Retrying/
  );
  assert.equal(gameStatus(TERN, finished, 'idle', true, false).tone, 'good');
});

void test('only events are announced, not the resting hint', () => {
  const state = initialGameState(FIXTURE_BOARD);
  assert.equal(gameStatus(TERN, state, 'idle', true).announce, false);
  assert.equal(
    gameStatus(TERN, { ...state, shaking: [1, 2, 3] }, 'idle', true).announce,
    true
  );
  assert.equal(
    gameStatus(TERN, { ...state, notice: 'already_found' }, 'idle', true)
      .announce,
    true
  );
  assert.equal(
    gameStatus(TERN, { ...state, lastFound: t0 }, 'idle', true).announce,
    true
  );
  const finished = initialGameState(FIXTURE_BOARD, FIXTURE_TERNS);
  assert.equal(gameStatus(TERN, finished, 'idle', false).announce, true);
});

// Focus trap

void test('Tab wraps from the last element to the first and Shift+Tab the other way', () => {
  assert.equal(wrapFocusIndex(3, 2, false), 0);
  assert.equal(wrapFocusIndex(3, 0, true), 2);
  assert.equal(wrapFocusIndex(3, 1, false), null);
  assert.equal(wrapFocusIndex(3, 1, true), null);
  // Focus on the dialog itself (not in the list).
  assert.equal(wrapFocusIndex(3, -1, false), 0);
  assert.equal(wrapFocusIndex(3, -1, true), 2);
  assert.equal(wrapFocusIndex(1, 0, false), 0);
  assert.equal(wrapFocusIndex(1, 0, true), 0);
  assert.equal(wrapFocusIndex(0, -1, false), null);
});

// Copy

void test('wording says today only for the current puzzle', () => {
  assert.match(playersLine(0, true), /today/);
  assert.equal(playersLine(0, false), 'Be the first to finish this puzzle');
  assert.equal(playersLine(1, false), '1 player has finished');
  assert.equal(playersLine(1200, true), '1,200 players have finished');
});

// Card names

void test('describeCard names outlined and three-count cards', () => {
  assert.equal(
    describeCard({ shape: 2, colour: 2, count: 2, fill: 1 }, paletteById('k1')),
    'three red outlined crystals'
  );
  assert.equal(
    describeCard({ shape: 1, colour: 0, count: 2, fill: 1 }, paletteById('k1')),
    'three teal outlined bolts'
  );
  assert.equal(
    describeCard({ shape: 0, colour: 1, count: 1, fill: 1 }, paletteById('k1')),
    'two yellow outlined bars'
  );
});

// Response guards

const initBody = {
  puzzle: { date: '2026-11-20', number: 3, isCurrent: true },
  username: 'alice',
  attempt: {
    status: 'in_progress',
    board: FIXTURE_BOARD,
    found: [t0],
    foundAtMs: [900],
    startedAt: 1000,
    serverNow: 2000,
    hints: 0,
    hint: null,
  },
  stats: { currentStreak: 1, bestStreak: 2, bestTimeMs: null, played: 3 },
  totalPlayers: 10,
  shareAvailable: true,
  serverNow: 2000,
  nextPuzzleAt: 36_000_000,
  joined: false,
  challenges: [
    { username: 'bob', result: 'pending', theirTimeMs: null, avatarUrl: null },
  ],
  challengesLeft: 2,
  challengedBy: [{ username: 'quickfox', timeMs: 38_400, avatarUrl: null }],
  muted: null,
  timerHidden: null,
  admin: false,
};

void test('isRecord rejects null, arrays and primitives', () => {
  assert.equal(isRecord({}), true);
  assert.equal(isRecord(null), false);
  assert.equal(isRecord([]), false);
  assert.equal(isRecord('x'), false);
});

void test('a valid init response passes', () => {
  assert.equal(isInitResponse(initBody), true);
  assert.equal(
    isInitResponse({ ...initBody, stats: null, username: null }),
    true
  );
  assert.equal(
    isInitResponse({ ...initBody, attempt: { status: 'not_started' } }),
    true
  );
});

void test('init is rejected for a board of the wrong length', () => {
  const short = {
    ...initBody,
    attempt: { ...initBody.attempt, board: FIXTURE_BOARD.slice(0, 11) },
  };
  assert.equal(isInitResponse(short), false);
  const long = {
    ...initBody,
    attempt: { ...initBody.attempt, board: [...FIXTURE_BOARD, 40] },
  };
  assert.equal(isInitResponse(long), false);
});

void test('card id 81, negative and fractional ids are rejected', () => {
  assert.equal(isBoard(FIXTURE_BOARD), true);
  assert.equal(isBoard([...FIXTURE_BOARD.slice(0, 11), 81]), false);
  assert.equal(isBoard([...FIXTURE_BOARD.slice(0, 11), -1]), false);
  assert.equal(isBoard([...FIXTURE_BOARD.slice(0, 11), 1.5]), false);
  assert.equal(
    isBoard([...FIXTURE_BOARD.slice(0, 11), FIXTURE_BOARD[0]]),
    false
  );
  assert.equal(isFoundList([[0, 1, 81]]), false);
  assert.equal(isFoundList([[0, 1, 80]]), true);
  assert.equal(isFoundList([[0, 1]]), false);
  assert.equal(isFoundList([t0, t1, t2, t0, t1, t2, t0]), false);
  const bad = {
    ...initBody,
    attempt: { ...initBody.attempt, found: [[0, 1, 81]] },
  };
  assert.equal(isInitResponse(bad), false);
});

void test('split times must be one number or null per found tern', () => {
  const withSplits = (foundAtMs: unknown) => ({
    ...initBody,
    attempt: { ...initBody.attempt, foundAtMs },
  });
  assert.equal(isInitResponse(withSplits([null])), true);
  assert.equal(isInitResponse(withSplits([0])), true);
  assert.equal(isInitResponse(withSplits([])), false);
  assert.equal(isInitResponse(withSplits([1, 2])), false);
  assert.equal(isInitResponse(withSplits(['1'])), false);
  assert.equal(isInitResponse(withSplits([-1])), false);
  assert.equal(isInitResponse(withSplits([Number.NaN])), false);
  assert.equal(isInitResponse(withSplits(undefined)), false);
  const { foundAtMs: _omitted, ...rest } = initBody.attempt;
  assert.equal(isInitResponse({ ...initBody, attempt: rest }), false);
  assert.equal(
    isGuessResponse({
      results: ['found'],
      found: [t0],
      foundAtMs: [1, 2],
      completed: null,
    }),
    false
  );
});

void test('init requires shareAvailable to be a boolean', () => {
  assert.equal(isInitResponse({ ...initBody, shareAvailable: false }), true);
  const { shareAvailable: _omitted, ...without } = initBody;
  assert.equal(isInitResponse(without), false);
  assert.equal(isInitResponse({ ...initBody, shareAvailable: 'yes' }), false);
  assert.equal(isInitResponse({ ...initBody, shareAvailable: null }), false);
});

void test('init requires isCurrent and complete stats', () => {
  const noCurrent = { ...initBody, puzzle: { date: '2026-11-20', number: 3 } };
  assert.equal(isInitResponse(noCurrent), false);
  const badStats = {
    ...initBody,
    stats: { currentStreak: 1, bestStreak: 2, played: 3 },
  };
  assert.equal(isInitResponse(badStats), false);
});

void test('start and guess responses are checked', () => {
  const start = {
    board: FIXTURE_BOARD,
    found: [],
    foundAtMs: [],
    startedAt: 1,
    serverNow: 2,
    hints: 0,
    hint: null,
  };
  assert.equal(isStartResponse(start), true);
  assert.equal(
    isStartResponse({ ...start, board: FIXTURE_BOARD.slice(1) }),
    false
  );

  const guess = {
    results: ['found'],
    found: [t0],
    foundAtMs: [900],
    completed: null,
  };
  assert.equal(isGuessResponse(guess), true);
  assert.equal(isGuessResponse({ ...guess, results: ['maybe'] }), false);
  assert.equal(isGuessResponse({ ...guess, results: [] }), false);
  assert.equal(isGuessResponse({ ...guess, results: undefined }), false);
  assert.equal(
    isGuessResponse({ ...guess, results: ['found', 'already_found'] }),
    true
  );
  const completed = {
    ...guess,
    completed: {
      timeMs: 5000,
      hints: 0,
      rank: 1,
      totalPlayers: 2,
      percentile: null,
      newBest: true,
      stats: { currentStreak: 1, bestStreak: 1, bestTimeMs: 5000, played: 1 },
    },
  };
  assert.equal(isGuessResponse(completed), true);
  assert.equal(
    isGuessResponse({
      ...completed,
      completed: { ...completed.completed, stats: {} },
    }),
    false
  );
});

void test('error responses need a known code', () => {
  assert.equal(
    isErrorResponse({ status: 'error', code: 'retry', message: 'Try again' }),
    true
  );
  assert.equal(
    isErrorResponse({ status: 'error', code: 'nope', message: 'x' }),
    false
  );
  assert.equal(isErrorResponse({ status: 'error', message: 'x' }), false);
});

void test('every fixture board card has a name', () => {
  for (const id of FIXTURE_BOARD) {
    assert.ok(describeCard(cardFromId(id), paletteById('k1')).length > 0);
  }
});
