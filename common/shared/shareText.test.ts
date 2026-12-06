import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_MESSAGE_LENGTH } from './constants.ts';
import {
  challengeCommentText,
  challengeOutcome,
  challengeReplyText,
  cleanMessage,
  normalizeUsername,
  playedFlairText,
  shareCommentText,
  ternSquare,
  ternSquares,
} from './format.ts';
import type { ShareTextInput } from './format.ts';
import { PATCHWORK, TERN } from './apps.ts';

const input: ShareTextInput = {
  puzzleNumber: 12,
  timeMs: 83_456,
  rank: 14,
  totalPlayers: 132,
  percentile: 89,
  splits: [5000, 15_000, 30_000, 45_000, 60_000, 83_456],
  message: null,
};

void test('squares are coloured by the time each tern took', () => {
  assert.equal(ternSquare(0), '🟩');
  assert.equal(ternSquare(9999), '🟩');
  assert.equal(ternSquare(10_000), '🟨');
  assert.equal(ternSquare(19_999), '🟨');
  assert.equal(ternSquare(20_000), '🟧');
  assert.equal(ternSquare(39_999), '🟧');
  assert.equal(ternSquare(40_000), '🟥');
  assert.equal(ternSquare(600_000), '🟥');
});

void test('squares use the time since the previous tern, in found order', () => {
  // Durations: 5 s, 10 s, 15 s, 15 s, 15 s, 23.456 s.
  assert.equal(ternSquares(input.splits), '🟩🟨🟨🟨🟨🟧');
  // A slow first tern and quick rest.
  assert.equal(
    ternSquares([50_000, 51_000, 52_000, 53_000, 54_000, 55_000]),
    '🟥🟩🟩🟩🟩🟩'
  );
});

void test('no squares when a split is unknown or the count is wrong', () => {
  assert.equal(ternSquares([1, 2, 3, null, 5, 6]), null);
  assert.equal(ternSquares([1, 2, 3]), null);
  assert.equal(ternSquares([]), null);
});

void test('the full share text', () => {
  assert.equal(
    shareCommentText(TERN, input),
    'Tern #12 · 1:23.4\n\nRank #14 of 132 · faster than 89%\n\n🟩🟨🟨🟨🟨🟧'
  );
});

void test('the faster-than part needs a percentile', () => {
  assert.equal(
    shareCommentText(TERN, { ...input, percentile: null }),
    'Tern #12 · 1:23.4\n\nRank #14 of 132\n\n🟩🟨🟨🟨🟨🟧'
  );
});

void test('with one player there is no rank line', () => {
  assert.equal(
    shareCommentText(TERN, {
      ...input,
      rank: 1,
      totalPlayers: 1,
      percentile: null,
    }),
    'Tern #12 · 1:23.4\n\n🟩🟨🟨🟨🟨🟧'
  );
  assert.equal(
    shareCommentText(TERN, {
      ...input,
      rank: 2,
      totalPlayers: 2,
      percentile: null,
    }),
    'Tern #12 · 1:23.4\n\nRank #2 of 2\n\n🟩🟨🟨🟨🟨🟧'
  );
});

void test('a null split drops the squares line', () => {
  assert.equal(
    shareCommentText(TERN, {
      ...input,
      splits: [5000, null, 30_000, 45_000, 60_000, 83_456],
    }),
    'Tern #12 · 1:23.4\n\nRank #14 of 132 · faster than 89%'
  );
});

void test('the message is its own last line and is cleaned', () => {
  assert.equal(
    shareCommentText(TERN, { ...input, message: '  Tough one!  ' }),
    'Tern #12 · 1:23.4\n\nRank #14 of 132 · faster than 89%\n\n🟩🟨🟨🟨🟨🟧\n\nTough one!'
  );
  // A message that cleans to nothing adds no line.
  assert.equal(
    shareCommentText(TERN, { ...input, message: ' > # ' }),
    shareCommentText(TERN, { ...input, message: null })
  );
});

void test('cleanMessage collapses lines and trims', () => {
  assert.equal(cleanMessage(null), null);
  assert.equal(cleanMessage(''), null);
  assert.equal(cleanMessage('   \n\t '), null);
  assert.equal(cleanMessage('a\nb\r\n\r\nc\t d'), 'a b c d');
});

void test('cleanMessage strips markers that would change the format', () => {
  assert.equal(cleanMessage('# Big heading'), 'Big heading');
  assert.equal(cleanMessage('### three'), 'three');
  assert.equal(cleanMessage('> quoted'), 'quoted');
  assert.equal(cleanMessage('>>> deep'), 'deep');
  assert.equal(cleanMessage('- item'), 'item');
  assert.equal(cleanMessage('* item'), 'item');
  assert.equal(cleanMessage('+ item'), 'item');
  assert.equal(cleanMessage('1. first'), 'first');
  assert.equal(cleanMessage('---'), null);
  assert.equal(cleanMessage('line\n# not a heading'), 'line # not a heading');
  // The marker only matters at the start, so # in the middle is kept.
  assert.equal(cleanMessage('so #hard'), 'so #hard');
});

void test('cleanMessage removes link, code and html characters', () => {
  assert.equal(cleanMessage('[click](http://x.test)'), 'click(http://x.test)');
  assert.equal(
    cleanMessage('use `code` and <b>bold</b>'),
    'use code and bbold/b'
  );
  assert.equal(cleanMessage('a \\ b'), 'a b');
});

void test('cleanMessage cannot mention anyone', () => {
  assert.equal(cleanMessage('thanks u/spez'), 'thanks spez');
  assert.equal(cleanMessage('thanks /u/spez!'), 'thanks spez!');
  assert.equal(cleanMessage('U/Spez and u/a_b-c'), 'Spez and a_b-c');
  // Words that merely end in "u" followed by a slash are left alone.
  assert.equal(cleanMessage('menu/dinner'), 'menu/dinner');
});

void test('cleanMessage cuts to the maximum length by characters', () => {
  const long = 'x'.repeat(MAX_MESSAGE_LENGTH + 50);
  assert.equal(cleanMessage(long)?.length, MAX_MESSAGE_LENGTH);
  const emoji = '🎴'.repeat(MAX_MESSAGE_LENGTH + 5);
  assert.equal(
    Array.from(cleanMessage(emoji) ?? '').length,
    MAX_MESSAGE_LENGTH
  );
  // Cutting never leaves trailing space.
  const spaced = `${'x'.repeat(MAX_MESSAGE_LENGTH - 1)} y`;
  assert.equal(cleanMessage(spaced), 'x'.repeat(MAX_MESSAGE_LENGTH - 1));
});

void test('cleanMessage drops control and zero-width characters', () => {
  assert.equal(cleanMessage('a\u0000b​c'), 'a b c');
});

void test('normalizeUsername', () => {
  assert.equal(normalizeUsername('alice'), 'alice');
  assert.equal(normalizeUsername('u/alice'), 'alice');
  assert.equal(normalizeUsername('/u/Alice'), 'Alice');
  assert.equal(normalizeUsername('U/alice'), 'alice');
  assert.equal(normalizeUsername('  a_b-c  '), 'a_b-c');
  assert.equal(normalizeUsername('abc'), 'abc');
  assert.equal(normalizeUsername('a'.repeat(20)), 'a'.repeat(20));
  for (const bad of [
    '',
    'ab',
    'a'.repeat(21),
    'has space',
    'dot.ted',
    'u/',
    'r/alice',
    '@alice',
    'ali/ce',
    'élan',
  ]) {
    assert.equal(normalizeUsername(bad), null, bad);
  }
});

void test('the challenge comment', () => {
  const base = {
    friend: 'alice',
    puzzleNumber: 12,
    timeMs: 83_456,
    message: null,
  };
  assert.equal(
    challengeCommentText(TERN, base),
    'u/alice, I found all six terns in 1:23.4 on Tern #12. Can you beat it?'
  );
  assert.equal(
    challengeCommentText(TERN, {
      ...base,
      message: '  Bet you cannot\nbeat it ',
    }),
    'u/alice, I found all six terns in 1:23.4 on Tern #12. Can you beat it?\n\nBet you cannot beat it'
  );
  assert.equal(
    challengeCommentText(TERN, { ...base, message: '> ' }),
    challengeCommentText(TERN, base)
  );
});

void test('challenge outcomes compare the times shown on screen', () => {
  assert.equal(challengeOutcome(83_400, 70_200), 'lost');
  assert.equal(challengeOutcome(83_400, 100_000), 'won');
  assert.equal(challengeOutcome(83_400, 83_400), 'tied');
  // 83.45 s and 83.41 s both show 1:23.4, so they tie.
  assert.equal(challengeOutcome(83_450, 83_410), 'tied');
});

void test('the app replies by outcome', () => {
  const base = { friend: 'bob', challenger: 'alice', challengerMs: 83_456 };
  assert.equal(
    challengeReplyText({ ...base, friendMs: 70_234 }),
    "u/bob finished in 1:10.2 and beat u/alice's 1:23.4."
  );
  assert.equal(
    challengeReplyText({ ...base, friendMs: 100_000 }),
    "u/bob finished in 1:40.0. u/alice's 1:23.4 stands."
  );
  assert.equal(
    challengeReplyText({ ...base, friendMs: 83_400 }),
    "u/bob finished in 1:23.4, tying u/alice's 1:23.4."
  );
});

void test('the flair text', () => {
  assert.equal(playedFlairText(TERN, 1), '🎴 1 played');
  assert.equal(playedFlairText(TERN, 12), '🎴 12 played');
  assert.equal(playedFlairText(PATCHWORK, 1), '🧵 1 quilt');
  assert.equal(playedFlairText(PATCHWORK, 2), '🧵 2 quilts');
  assert.equal(playedFlairText(PATCHWORK, 12), '🧵 12 quilts');
});

void test('the share and challenge comments use the app\x27s name and word', () => {
  assert.equal(
    shareCommentText(PATCHWORK, input).split('\n')[0],
    'Patchwork #12 · 1:23.4'
  );
  assert.equal(
    challengeCommentText(PATCHWORK, {
      friend: 'pat',
      puzzleNumber: 12,
      timeMs: 83_456,
      message: null,
    }),
    'u/pat, I found all six strips in 1:23.4 on Patchwork #12. Can you beat it?'
  );
});
