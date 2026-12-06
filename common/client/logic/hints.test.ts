import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TERN } from '../../shared/apps.ts';
import { hintedCards } from '../../shared/hints.ts';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import { initialGameState, step } from './gameState.ts';
import { isHintResponse, isStartResponse } from './guards.ts';
import { parseLoggedOutResult } from './loggedOutResult.ts';
import { resultFromLocalTime } from './result.ts';
import { gameStatus } from './status.ts';
import {
  addPenalty,
  elapsedMs,
  startTimer,
  stopTimer,
  timerFromServer,
} from './timer.ts';

const [first] = FIXTURE_TERNS;
if (first === undefined) throw new Error('No terns in the fixture');

void test('a penalty moves the clock on, running or stopped', () => {
  const running = addPenalty(startTimer(5000, 100), 30_000);
  assert.equal(elapsedMs(running, 600), 35_500);
  const stopped = addPenalty(stopTimer(startTimer(5000, 100), 600), 30_000);
  assert.equal(elapsedMs(stopped, 9999), 35_500);
  assert.equal(elapsedMs(addPenalty(running, -5), 600), 35_500);
});

void test('a resumed clock includes the penalties of the hints already taken', () => {
  assert.equal(elapsedMs(timerFromServer(1000, 6000, 100), 100), 5000);
  assert.equal(
    elapsedMs(timerFromServer(1000, 6000, 100, 60_000), 100),
    65_000
  );
});

void test('a hint marks its items until its tern is found', () => {
  let state = initialGameState(FIXTURE_BOARD);
  assert.equal(state.hint, null);
  state = step(state, {
    type: 'hint',
    hint: { tern: first, shown: 2 },
  }).state;
  assert.deepEqual(hintedCards(state.hint, state.found), [first[0], first[1]]);
  first.forEach((card, i) => {
    state = step(state, { type: 'tap', card, atMs: 1000 + i }).state;
  });
  assert.equal(state.found.length, 1);
  assert.deepEqual(hintedCards(state.hint, state.found), []);
});

void test('a game resumed with a hint shows it', () => {
  const state = initialGameState(FIXTURE_BOARD, [], [], {
    tern: first,
    shown: 1,
  });
  assert.deepEqual(hintedCards(state.hint, state.found), [first[0]]);
});

void test('the status line says what the marked items mean', () => {
  const resting = initialGameState(FIXTURE_BOARD);
  const status = (shown: number) =>
    gameStatus(
      TERN,
      step(resting, { type: 'hint', hint: { tern: first, shown } }).state,
      'idle',
      true
    ).text;
  assert.equal(
    status(1),
    "Hint: the marked one is in a tern you haven't found"
  );
  assert.equal(status(2), 'Hint: the two marked cards are in the same tern');
  assert.equal(
    gameStatus(TERN, resting, 'idle', true).text,
    'Tap three cards that make a tern'
  );
});

void test('a hint response is a count and a hint or null', () => {
  assert.equal(isHintResponse({ hints: 0, hint: null }), true);
  assert.equal(
    isHintResponse({ hints: 1, hint: { tern: first, shown: 1 } }),
    true
  );
  assert.equal(isHintResponse({ hints: 1 }), false);
  assert.equal(isHintResponse({ hints: -1, hint: null }), false);
  assert.equal(
    isHintResponse({ hints: 3, hint: { tern: first, shown: 3 } }),
    false
  );
  assert.equal(
    isHintResponse({ hints: 1, hint: { tern: [1, 1, 2], shown: 1 } }),
    false
  );
  const start = {
    board: FIXTURE_BOARD,
    found: [],
    foundAtMs: [],
    startedAt: 1,
    serverNow: 2,
  };
  assert.equal(isStartResponse(start), false);
  assert.equal(isStartResponse({ ...start, hints: 0, hint: null }), true);
});

void test('an unranked result keeps its hints, and one kept from before hints has none', () => {
  assert.equal(resultFromLocalTime(40_000, 1).hints, 1);
  assert.equal(resultFromLocalTime(40_000).hints, 0);
  const kept = {
    date: '2026-11-20',
    timeMs: 40_000,
    board: FIXTURE_BOARD,
    terns: FIXTURE_TERNS,
    foundAtMs: FIXTURE_TERNS.map(() => null),
  };
  assert.equal(parseLoggedOutResult(JSON.stringify(kept), kept.date)?.hints, 0);
  assert.equal(
    parseLoggedOutResult(JSON.stringify({ ...kept, hints: 2 }), kept.date)
      ?.hints,
    2
  );
});
