import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import {
  isChallengeResponse,
  isCollectionResponse,
  isCollectionResultsResponse,
  isGuessResponse,
  isHistogram,
  isInitResponse,
  isJoinResponse,
  isLeaderboardResponse,
  isStanding,
} from './guards.ts';

const found = FIXTURE_TERNS;
const stats = { currentStreak: 1, bestStreak: 2, bestTimeMs: 5000, played: 3 };

const completedInit = {
  puzzle: { date: '2026-11-20', number: 3, isCurrent: true },
  username: 'alice',
  attempt: {
    status: 'completed',
    board: FIXTURE_BOARD,
    found,
    foundAtMs: [1, 2, 3, 4, 5, 6],
    timeMs: 6000,
    hints: 0,
    rank: 2,
    percentile: 80,
    newBest: true,
    shared: false,
  },
  stats,
  totalPlayers: 6,
  shareAvailable: true,
  serverNow: 2000,
  nextPuzzleAt: 36_000_000,
  joined: true,
  challenges: [
    { username: 'bob', result: 'won', theirTimeMs: 9000, avatarUrl: null },
  ],
  challengesLeft: 2,
  challengedBy: [{ username: 'quickfox', timeMs: 38_400, avatarUrl: null }],
  muted: null,
  timerHidden: null,
  admin: false,
};

void test('a completed init with percentile, newBest and the social fields passes', () => {
  assert.equal(isInitResponse(completedInit), true);
  assert.equal(
    isInitResponse({
      ...completedInit,
      attempt: { ...completedInit.attempt, percentile: null },
    }),
    true
  );
});

void test('a completed attempt needs a whole percentile from 0 to 100 or null, and newBest', () => {
  const withAttempt = (patch: Record<string, unknown>) => ({
    ...completedInit,
    attempt: { ...completedInit.attempt, ...patch },
  });
  assert.equal(isInitResponse(withAttempt({ percentile: 0 })), true);
  assert.equal(isInitResponse(withAttempt({ percentile: 100 })), true);
  assert.equal(isInitResponse(withAttempt({ percentile: 101 })), false);
  assert.equal(isInitResponse(withAttempt({ percentile: -1 })), false);
  assert.equal(isInitResponse(withAttempt({ percentile: 50.5 })), false);
  assert.equal(isInitResponse(withAttempt({ percentile: '80' })), false);
  assert.equal(isInitResponse(withAttempt({ percentile: undefined })), false);
  assert.equal(isInitResponse(withAttempt({ newBest: undefined })), false);
  assert.equal(isInitResponse(withAttempt({ newBest: 'yes' })), false);
});

void test('init needs serverNow, nextPuzzleAt, joined, challenges, challengesLeft and challengedBy', () => {
  for (const key of [
    'serverNow',
    'nextPuzzleAt',
    'joined',
    'challenges',
    'challengesLeft',
    'challengedBy',
  ]) {
    const without = Object.fromEntries(
      Object.entries(completedInit).filter(([name]) => name !== key)
    );
    assert.equal(isInitResponse(without), false, key);
  }
  assert.equal(isInitResponse({ ...completedInit, serverNow: 'x' }), false);
  assert.equal(isInitResponse({ ...completedInit, joined: 1 }), false);
  assert.equal(isInitResponse({ ...completedInit, challengesLeft: -1 }), false);
  assert.equal(
    isInitResponse({ ...completedInit, challengesLeft: 1.5 }),
    false
  );
});

void test('init challenges are validated one by one', () => {
  const challenges = (list: unknown) => ({
    ...completedInit,
    challenges: list,
  });
  assert.equal(isInitResponse(challenges([])), true);
  for (const result of ['pending', 'won', 'lost', 'tied']) {
    assert.equal(
      isInitResponse(
        challenges([
          { username: 'x', result, theirTimeMs: null, avatarUrl: null },
        ])
      ),
      true,
      result
    );
  }
  assert.equal(
    isInitResponse(
      challenges([
        { username: 'x', result: 'drew', theirTimeMs: null, avatarUrl: null },
      ])
    ),
    false
  );
  assert.equal(
    isInitResponse(challenges([{ username: 'x', result: 'won' }])),
    false
  );
  assert.equal(
    isInitResponse(
      challenges([
        { username: 3, result: 'won', theirTimeMs: 1, avatarUrl: null },
      ])
    ),
    false
  );
  const incoming = (list: unknown) => ({
    ...completedInit,
    challengedBy: list,
    muted: null,
    timerHidden: null,
    admin: false,
  });
  assert.equal(isInitResponse(incoming([])), true);
  assert.equal(
    isInitResponse(incoming([{ username: 'q', avatarUrl: null }])),
    false
  );
  assert.equal(
    isInitResponse(
      incoming([{ username: 'q', timeMs: 'fast', avatarUrl: null }])
    ),
    false
  );
  assert.equal(isInitResponse(incoming('none')), false);
});

void test('a guess completion needs percentile and newBest', () => {
  const completion = {
    timeMs: 5000,
    hints: 0,
    rank: 1,
    totalPlayers: 1,
    percentile: null,
    newBest: false,
    stats,
  };
  const guess = (completed: unknown) => ({
    results: ['found'],
    found,
    foundAtMs: [1, 2, 3, 4, 5, 6],
    completed,
  });
  assert.equal(isGuessResponse(guess(completion)), true);
  assert.equal(isGuessResponse(guess({ ...completion, percentile: 99 })), true);
  assert.equal(
    isGuessResponse(guess({ ...completion, percentile: undefined })),
    false
  );
  assert.equal(
    isGuessResponse(guess({ ...completion, newBest: undefined })),
    false
  );
});

const histogram = {
  bucketMs: 10_000,
  startMs: 20_000,
  counts: [1, 3, 2],
  mine: 1,
};

void test('histograms need a positive width, one to ten counts and a valid bucket index', () => {
  assert.equal(isHistogram(histogram), true);
  assert.equal(isHistogram({ ...histogram, mine: null }), true);
  assert.equal(isHistogram({ ...histogram, counts: [4], mine: 0 }), true);
  assert.equal(isHistogram({ ...histogram, mine: 3 }), false);
  assert.equal(isHistogram({ ...histogram, mine: -1 }), false);
  assert.equal(isHistogram({ ...histogram, bucketMs: 0 }), false);
  assert.equal(isHistogram({ ...histogram, startMs: -5 }), false);
  assert.equal(isHistogram({ ...histogram, counts: [] }), false);
  assert.equal(isHistogram({ ...histogram, counts: Array(11).fill(1) }), false);
  assert.equal(isHistogram({ ...histogram, counts: [1, -1, 2] }), false);
  assert.equal(isHistogram({ ...histogram, counts: [1, 1.5, 2] }), false);
  assert.equal(isHistogram({ ...histogram, counts: undefined }), false);
});

void test('standing is a percentile and a histogram, either of which may be null', () => {
  assert.equal(isStanding({ percentile: null, histogram: null }), true);
  assert.equal(isStanding({ percentile: 40, histogram }), true);
  assert.equal(isStanding({ percentile: 101, histogram: null }), false);
  assert.equal(isStanding({ percentile: null, histogram: {} }), false);
  assert.equal(isStanding({ percentile: null }), false);
  assert.equal(isStanding(null), false);
});

void test('a leaderboard needs its standing', () => {
  const board = {
    top: [
      {
        rank: 1,
        username: 'a',
        timeMs: 5000,
        hints: 0,
        isMe: true,
        avatarUrl: null,
        hidden: false,
      },
    ],
    me: {
      rank: 1,
      username: 'a',
      timeMs: 5000,
      hints: 0,
      isMe: true,
      avatarUrl: null,
      hidden: false,
    },
    totalPlayers: 1,
    standing: { percentile: null, histogram: null },
  };
  assert.equal(isLeaderboardResponse(board), true);
  assert.equal(
    isLeaderboardResponse({ ...board, standing: { percentile: 1, histogram } }),
    true
  );
  const { standing: _omitted, ...without } = board;
  assert.equal(isLeaderboardResponse(without), false);
  assert.equal(
    isLeaderboardResponse({
      ...board,
      standing: { percentile: 'x', histogram: null },
    }),
    false
  );
});

void test('join and challenge responses', () => {
  assert.equal(isJoinResponse({ status: 'ok' }), true);
  assert.equal(isJoinResponse({ status: 'nope' }), false);
  assert.equal(isJoinResponse(null), false);
  const challenge = {
    status: 'ok',
    challenges: [
      {
        username: 'bob',
        result: 'pending',
        theirTimeMs: null,
        avatarUrl: null,
      },
    ],
    challengesLeft: 2,
  };
  assert.equal(isChallengeResponse(challenge), true);
  assert.equal(
    isChallengeResponse({ ...challenge, challengesLeft: 'x' }),
    false
  );
  assert.equal(isChallengeResponse({ ...challenge, challenges: [{}] }), false);
  assert.equal(isChallengeResponse({ ...challenge, status: 'error' }), false);
  assert.equal(isChallengeResponse({ status: 'ok' }), false);
});

void test('a collection is a list of puzzles that each say whether they are finished', () => {
  const puzzle = {
    date: '2026-11-20',
    number: 3,
    postId: 't3_abc',
    finished: true,
  };
  assert.equal(isCollectionResponse({ puzzles: [] }), true);
  assert.equal(
    isCollectionResponse({ puzzles: [puzzle, { ...puzzle, postId: null }] }),
    true
  );
  assert.equal(isCollectionResponse({}), false);
  assert.equal(isCollectionResponse({ puzzles: [{}] }), false);
  for (const wrong of [
    { finished: 'yes' },
    { finished: undefined },
    { postId: 7 },
    { number: '3' },
    { date: 20261120 },
  ]) {
    assert.equal(
      isCollectionResponse({ puzzles: [{ ...puzzle, ...wrong }] }),
      false,
      JSON.stringify(wrong)
    );
  }
});

void test('collection results each need a date, a time and the matches with their splits', () => {
  const result = {
    date: '2026-11-20',
    timeMs: 6000,
    hints: 0,
    found,
    foundAtMs: [1, 2, 3, 4, 5, null],
  };
  assert.equal(isCollectionResultsResponse({ results: [] }), true);
  assert.equal(isCollectionResultsResponse({ results: [result] }), true);
  assert.equal(isCollectionResultsResponse({ puzzles: [result] }), false);
  for (const wrong of [
    { date: undefined },
    { timeMs: '6000' },
    { found: 'none' },
    { foundAtMs: undefined },
  ]) {
    assert.equal(
      isCollectionResultsResponse({ results: [{ ...result, ...wrong }] }),
      false,
      JSON.stringify(wrong)
    );
  }
});

void test('avatarUrl is a string or null on every place that carries it, and required', () => {
  const url = 'https://i.redd.it/snoovatar/avatars/a.png';
  const withAvatar = (avatarUrl: unknown) => ({
    ...completedInit,
    challenges: [{ username: 'bob', result: 'won', theirTimeMs: 1, avatarUrl }],
    challengedBy: [{ username: 'quickfox', timeMs: 38_400, avatarUrl }],
    muted: null,
    timerHidden: null,
    admin: false,
  });
  assert.equal(isInitResponse(withAvatar(url)), true);
  assert.equal(isInitResponse(withAvatar(null)), true);
  assert.equal(isInitResponse(withAvatar(undefined)), false);
  assert.equal(isInitResponse(withAvatar(5)), false);

  const board = (avatarUrl: unknown) => ({
    top: [
      {
        rank: 1,
        username: 'a',
        timeMs: 5000,
        hints: 0,
        isMe: true,
        avatarUrl,
        hidden: false,
      },
    ],
    me: null,
    totalPlayers: 1,
    standing: { percentile: null, histogram: null },
  });
  assert.equal(isLeaderboardResponse(board(url)), true);
  assert.equal(isLeaderboardResponse(board(null)), true);
  assert.equal(isLeaderboardResponse(board(undefined)), false);
  assert.equal(isLeaderboardResponse(board({})), false);
});
