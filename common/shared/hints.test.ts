import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TERN } from './apps.ts';
import { findTerns } from './cards.ts';
import {
  challengeCommentText,
  challengeReplyText,
  formatTimeWithHints,
  shareCommentText,
} from './format.ts';
import {
  HINT_PENALTY_MS,
  hintPenaltyMs,
  hintedCards,
  hintsText,
  nextHint,
} from './hints.ts';
import { generateBoard } from './puzzle.ts';

const board = generateBoard(TERN, '2026-11-20');
const terns = findTerns(board);
const [first, second] = terns;
if (first === undefined || second === undefined) throw new Error('No terns');

void test('the first hint marks one item of the first tern not found', () => {
  assert.deepEqual(nextHint(board, [], null), { tern: first, shown: 1 });
  assert.deepEqual(nextHint(board, [first], null), { tern: second, shown: 1 });
});

void test('a second hint marks another item of the same tern, and there is no third', () => {
  const one = { tern: first, shown: 1 };
  const two = { tern: first, shown: 2 };
  assert.deepEqual(nextHint(board, [], one), two);
  assert.equal(nextHint(board, [], two), null);
  // Finding another tern does not move the hint on.
  assert.deepEqual(nextHint(board, [second], one), two);
});

void test('once the hinted tern is found the next hint is for another tern', () => {
  const two = { tern: first, shown: 2 };
  assert.deepEqual(nextHint(board, [first], two), { tern: second, shown: 1 });
});

void test('there is no hint when every tern is found', () => {
  assert.equal(nextHint(board, terns, null), null);
  assert.equal(nextHint(board, terns, { tern: first, shown: 1 }), null);
});

void test('a hint marks its items until its tern is found', () => {
  assert.deepEqual(hintedCards(null, []), []);
  assert.deepEqual(hintedCards({ tern: first, shown: 1 }, []), [first[0]]);
  assert.deepEqual(hintedCards({ tern: first, shown: 2 }, [second]), [
    first[0],
    first[1],
  ]);
  assert.deepEqual(hintedCards({ tern: first, shown: 2 }, [first]), []);
});

void test('each hint costs the same fixed time', () => {
  assert.equal(HINT_PENALTY_MS, 30_000);
  assert.equal(hintPenaltyMs(0), 0);
  assert.equal(hintPenaltyMs(3), 90_000);
});

void test('times that include hints say so in every comment', () => {
  assert.equal(hintsText(1), '1 hint');
  assert.equal(hintsText(2), '2 hints');
  assert.equal(formatTimeWithHints(83_456), '1:23.4');
  assert.equal(formatTimeWithHints(83_456, 0), '1:23.4');
  assert.equal(formatTimeWithHints(83_456, 2), '1:23.4 (2 hints)');
  const share = shareCommentText(TERN, {
    puzzleNumber: 12,
    timeMs: 83_456,
    hints: 1,
    rank: 1,
    totalPlayers: 1,
    percentile: null,
    splits: [],
    message: null,
  });
  assert.equal(share, 'Tern #12 · 1:23.4 (1 hint)');
  assert.equal(
    challengeCommentText(TERN, {
      friend: 'bob',
      puzzleNumber: 12,
      timeMs: 83_456,
      hints: 2,
      message: null,
    }),
    'u/bob, I found all six terns in 1:23.4 (2 hints) on Tern #12. Can you beat it?'
  );
  assert.equal(
    challengeReplyText({
      friend: 'bob',
      challenger: 'alice',
      challengerMs: 83_456,
      friendMs: 60_000,
      challengerHints: 0,
      friendHints: 1,
    }),
    "u/bob finished in 1:00.0 (1 hint) and beat u/alice's 1:23.4."
  );
});
