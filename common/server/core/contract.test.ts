// Runs real /api responses and checks every field named in src/shared/api.ts: each field is
// present with the right type, and no unnamed field appears. The `Shape` type makes the compiler
// require an entry for every field of a type, so a new field in api.ts fails this file's build
// until the check is extended.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ERROR_CODES } from '../../shared/api.ts';
import type {
  Attempt,
  ChallengeInfo,
  ChallengeResponse,
  CollectionResponse,
  Completion,
  ErrorResponse,
  CollectionPuzzle,
  CollectionResult,
  CollectionResultsResponse,
  GuessResponse,
  Hint,
  HintResponse,
  Histogram,
  IncomingChallenge,
  InitResponse,
  JoinResponse,
  Leaderboard,
  LeaderboardEntry,
  PlayerStats,
  PuzzleInfo,
  ShareResponse,
  StartResponse,
  Standing,
} from '../../shared/api.ts';
import { findTerns } from '../../shared/cards.ts';
import { isCardId, isRecord, isTernIds } from '../../shared/guards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { DATE, setupApi } from './apiHarness.ts';
import { TERN } from '../../shared/apps.ts';

type Check = (value: unknown) => boolean;
type Shape<T> = { [K in keyof T]-?: Check };

const isString: Check = (value) => typeof value === 'string';
const isBoolean: Check = (value) => typeof value === 'boolean';
const isNumber: Check = (value) =>
  typeof value === 'number' && Number.isFinite(value);
const isInteger: Check = (value) => Number.isInteger(value);
const literal =
  (expected: string): Check =>
  (value) =>
    value === expected;
const nullable =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const arrayOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every((item) => check(item));
const oneOf =
  (...checks: Check[]): Check =>
  (value) =>
    checks.some((check) => check(value));
const objectWith =
  <T>(shape: Shape<T>): Check =>
  (value) => {
    if (!isRecord(value)) return false;
    const entries: [string, Check][] = Object.entries(shape);
    return (
      Object.keys(value).length === entries.length &&
      entries.every(([key, check]) => key in value && check(value[key]))
    );
  };
const isErrorCode: Check = (value) =>
  ERROR_CODES.some((code) => code === value);

const playerStats = objectWith<PlayerStats>({
  currentStreak: isInteger,
  bestStreak: isInteger,
  bestTimeMs: nullable(isNumber),
  played: isInteger,
});
const puzzleInfo = objectWith<PuzzleInfo>({
  date: isString,
  number: isInteger,
  isCurrent: isBoolean,
});
const board = arrayOf(isCardId);
const terns = arrayOf(isTernIds);
const splits = arrayOf(nullable(isInteger));
const hint = objectWith<Hint>({ tern: isTernIds, shown: isInteger });
const attempt = oneOf(
  objectWith<Extract<Attempt, { status: 'not_started' }>>({
    status: literal('not_started'),
  }),
  objectWith<Extract<Attempt, { status: 'in_progress' }>>({
    status: literal('in_progress'),
    board,
    found: terns,
    foundAtMs: splits,
    startedAt: isNumber,
    serverNow: isNumber,
    hints: isInteger,
    hint: nullable(hint),
  }),
  objectWith<Extract<Attempt, { status: 'completed' }>>({
    status: literal('completed'),
    board,
    found: terns,
    foundAtMs: splits,
    timeMs: isNumber,
    hints: isInteger,
    rank: isInteger,
    percentile: nullable(isInteger),
    newBest: isBoolean,
    shared: isBoolean,
  })
);
const challengeInfo = objectWith<ChallengeInfo>({
  username: isString,
  result: oneOf(
    literal('pending'),
    literal('won'),
    literal('lost'),
    literal('tied')
  ),
  theirTimeMs: nullable(isNumber),
  avatarUrl: nullable(isString),
});
const incomingChallenge = objectWith<IncomingChallenge>({
  username: isString,
  timeMs: isNumber,
  avatarUrl: nullable(isString),
});
const initResponse = objectWith<InitResponse>({
  puzzle: puzzleInfo,
  username: nullable(isString),
  attempt,
  stats: nullable(playerStats),
  totalPlayers: isInteger,
  shareAvailable: isBoolean,
  serverNow: isNumber,
  nextPuzzleAt: isNumber,
  joined: isBoolean,
  challenges: arrayOf(challengeInfo),
  challengesLeft: isInteger,
  challengedBy: arrayOf(incomingChallenge),
  muted: nullable(isBoolean),
  timerHidden: nullable(isBoolean),
  admin: isBoolean,
});
const startResponse = objectWith<StartResponse>({
  board,
  found: terns,
  foundAtMs: splits,
  startedAt: isNumber,
  serverNow: isNumber,
  hints: isInteger,
  hint: nullable(hint),
});
const hintResponse = objectWith<HintResponse>({
  hints: isInteger,
  hint: nullable(hint),
});
const completion = objectWith<Completion>({
  timeMs: isNumber,
  hints: isInteger,
  rank: isInteger,
  totalPlayers: isInteger,
  percentile: nullable(isInteger),
  newBest: isBoolean,
  stats: playerStats,
});
const guessResponse = objectWith<GuessResponse>({
  results: arrayOf(
    oneOf(literal('found'), literal('already_found'), literal('not_a_tern'))
  ),
  found: terns,
  foundAtMs: splits,
  completed: nullable(completion),
});
const leaderboardEntry = objectWith<LeaderboardEntry>({
  rank: isInteger,
  username: isString,
  timeMs: isNumber,
  hints: isInteger,
  isMe: isBoolean,
  avatarUrl: nullable(isString),
  hidden: isBoolean,
});
const histogram = objectWith<Histogram>({
  bucketMs: isInteger,
  startMs: isInteger,
  counts: arrayOf(isInteger),
  mine: nullable(isInteger),
});
const standing = objectWith<Standing>({
  percentile: nullable(isInteger),
  histogram: nullable(histogram),
});
const leaderboard = objectWith<Leaderboard>({
  top: arrayOf(leaderboardEntry),
  me: nullable(leaderboardEntry),
  totalPlayers: isInteger,
  standing,
});
const collectionPuzzle = objectWith<CollectionPuzzle>({
  date: isString,
  number: isInteger,
  postId: nullable(isString),
  finished: isBoolean,
});
const collectionResponse = objectWith<CollectionResponse>({
  puzzles: arrayOf(collectionPuzzle),
});
const collectionResult = objectWith<CollectionResult>({
  date: isString,
  timeMs: isNumber,
  hints: isInteger,
  found: terns,
  foundAtMs: splits,
});
const collectionResultsResponse = objectWith<CollectionResultsResponse>({
  results: arrayOf(collectionResult),
});
const shareResponse = objectWith<ShareResponse>({ status: literal('ok') });
const joinResponse = objectWith<JoinResponse>({ status: literal('ok') });
const challengeResponse = objectWith<ChallengeResponse>({
  status: literal('ok'),
  challenges: arrayOf(challengeInfo),
  challengesLeft: isInteger,
});
// `detail` appears only on some errors (share_changed), so both shapes are accepted.
const errorResponse = oneOf(
  objectWith<Omit<ErrorResponse, 'detail'>>({
    status: literal('error'),
    code: isErrorCode,
    message: isString,
  }),
  objectWith<ErrorResponse>({
    status: literal('error'),
    code: isErrorCode,
    message: isString,
    detail: isString,
  })
);

const conforms = (label: string, check: Check, json: unknown): void => {
  assert.ok(
    check(json),
    `${label} does not match the contract: ${JSON.stringify(json)}`
  );
};

void test('the shape checks reject a missing, extra or mistyped field', () => {
  assert.equal(shareResponse({ status: 'ok' }), true);
  assert.equal(shareResponse({}), false);
  assert.equal(shareResponse({ status: 'ok', extra: 1 }), false);
  assert.equal(shareResponse({ status: 'okay' }), false);
  assert.equal(
    playerStats({ currentStreak: 1, bestStreak: 1, played: 1 }),
    false
  );
});

void test('a hint and the responses that carry it match src/shared/api.ts', async () => {
  const { clock, send } = await setupApi();
  const all = findTerns(generateBoard(TERN, DATE));
  await send('POST', '/start', { user: 'alice', body: {} });
  const taken = await send('POST', '/hint', {
    user: 'alice',
    body: { found: [], have: 0 },
  });
  assert.equal(taken.status, 200);
  conforms('hint', hintResponse, taken.json);
  assert.deepEqual(taken.json, { hints: 1, hint: { tern: all[0], shown: 1 } });
  conforms(
    'init (in progress, with a hint)',
    initResponse,
    (await send('GET', '/init', { user: 'alice' })).json
  );
  conforms(
    'start (again, with a hint)',
    startResponse,
    (await send('POST', '/start', { user: 'alice', body: {} })).json
  );
  clock.now += 10_000;
  const finish = await send('POST', '/guess', {
    user: 'alice',
    body: { terns: all, atMs: [0, 0, 0, 0, 0, 0] },
  });
  conforms('guess (completing, with a hint)', guessResponse, finish.json);
  assert.ok(isRecord(finish.json) && isRecord(finish.json['completed']));
  assert.equal(finish.json['completed']['timeMs'], 40_000);
  assert.equal(finish.json['completed']['hints'], 1);
  conforms(
    'leaderboard (with a hint)',
    leaderboard,
    (await send('GET', '/leaderboard', { user: 'alice' })).json
  );
  conforms(
    'hint (refused)',
    errorResponse,
    (
      await send('POST', '/hint', {
        user: 'alice',
        body: { found: [], have: 1 },
      })
    ).json
  );
  conforms(
    'hint (malformed)',
    errorResponse,
    (await send('POST', '/hint', { user: 'alice', body: {} })).json
  );
});

void test('real /api responses match src/shared/api.ts', async () => {
  const { clock, send, app } = await setupApi();
  const finishers = ['p1', 'p2', 'p3', 'p4'];
  const all = findTerns(generateBoard(TERN, DATE));

  conforms(
    'init (not started)',
    initResponse,
    (await send('GET', '/init', { user: 'alice' })).json
  );
  conforms(
    'init (logged out)',
    initResponse,
    (await send('GET', '/init')).json
  );

  const start = await send('POST', '/start', { user: 'alice', body: {} });
  assert.equal(start.status, 200);
  conforms('start', startResponse, start.json);
  conforms(
    'start (logged out)',
    startResponse,
    (await send('POST', '/start', { body: {} })).json
  );

  clock.now += 10_000;
  const partial = await send('POST', '/guess', {
    user: 'alice',
    body: { terns: all.slice(0, 2), atMs: [1000, 2000] },
  });
  assert.equal(partial.status, 200);
  conforms('guess (partial)', guessResponse, partial.json);
  conforms(
    'init (in progress)',
    initResponse,
    (await send('GET', '/init', { user: 'alice' })).json
  );

  clock.now += 20_000;
  const finish = await send('POST', '/guess', {
    user: 'alice',
    body: { terns: all.slice(2), atMs: [3000, 4000, 5000, 6000] },
  });
  assert.equal(finish.status, 200);
  conforms('guess (completing)', guessResponse, finish.json);
  assert.ok(isRecord(finish.json) && isRecord(finish.json['completed']));
  // Every response carries one split per found tern, and the last split is the ranked time.
  assert.deepEqual(
    finish.json['foundAtMs'],
    [1000, 2000, 3000, 4000, 5000, 30_000]
  );
  assert.equal(finish.json['completed']['timeMs'], 30_000);
  assert.equal(finish.json['completed']['newBest'], false);

  // Four more finishers, so the field is big enough for the standing to be shown.
  for (const name of finishers) {
    await send('POST', '/start', { user: name, body: {} });
  }
  clock.now += 20_000;
  for (const name of finishers) {
    await send('POST', '/guess', {
      user: name,
      body: { terns: all, atMs: [0, 0, 0, 0, 0, 0] },
    });
    clock.now += 1000;
  }

  conforms(
    'init (completed)',
    initResponse,
    (await send('GET', '/init', { user: 'alice' })).json
  );
  conforms(
    'leaderboard',
    leaderboard,
    (await send('GET', '/leaderboard', { user: 'alice' })).json
  );
  conforms(
    'leaderboard (logged out)',
    leaderboard,
    (await send('GET', '/leaderboard')).json
  );

  const collection = await send('GET', '/collection', { user: 'alice' });
  assert.equal(collection.status, 200);
  conforms('collection', collectionResponse, collection.json);
  assert.ok(isRecord(collection.json));
  assert.ok(Array.isArray(collection.json['puzzles']));
  assert.equal(collection.json['puzzles'].length, 1);
  const results = await send('GET', `/collection/results?dates=${DATE}`, {
    user: 'alice',
  });
  assert.equal(results.status, 200);
  conforms('collection results', collectionResultsResponse, results.json);
  assert.ok(isRecord(results.json) && Array.isArray(results.json['results']));
  assert.equal(results.json['results'].length, 1);
  conforms(
    'collection results (logged out)',
    collectionResultsResponse,
    (await send('GET', `/collection/results?dates=${DATE}`)).json
  );
  conforms(
    'collection (nothing finished)',
    collectionResponse,
    (await send('GET', '/collection', { user: 'bob' })).json
  );
  conforms(
    'collection (logged out)',
    collectionResponse,
    (await send('GET', '/collection')).json
  );

  const stale = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview: 'stale' },
  });
  assert.equal(stale.status, 409);
  conforms('share (changed)', errorResponse, stale.json);
  assert.ok(isRecord(stale.json));
  assert.equal(stale.json['code'], 'share_changed');
  const fresh = stale.json['detail'];
  assert.equal(typeof fresh, 'string');
  const share = await send('POST', '/share', {
    user: 'alice',
    body: { message: 'good one', preview: fresh },
  });
  assert.equal(share.status, 409, 'the message changes the text');
  const withMessage = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview: fresh },
  });
  assert.equal(withMessage.status, 200);
  conforms('share', shareResponse, withMessage.json);

  const join = await send('POST', '/join', { user: 'alice', body: {} });
  assert.equal(join.status, 200);
  conforms('join', joinResponse, join.json);
  const joinOut = await send('POST', '/join', { body: {} });
  assert.equal(joinOut.status, 401);
  conforms('join (logged out)', errorResponse, joinOut.json);

  const challengeText =
    'u/dave, I found all six terns in 0:30.0 on Tern #1. Can you beat it?';
  const challenge = await send('POST', '/challenge', {
    user: 'alice',
    body: { username: 'u/dave', message: null, preview: challengeText },
  });
  assert.equal(challenge.status, 200);
  conforms('challenge', challengeResponse, challenge.json);
  app.missingUsers.add('ghost');
  const ghost = await send('POST', '/challenge', {
    user: 'alice',
    body: { username: 'ghost', message: null, preview: '' },
  });
  assert.equal(ghost.status, 400);
  conforms('challenge (unknown)', errorResponse, ghost.json);
  conforms(
    'init (with a challenge)',
    initResponse,
    (await send('GET', '/init', { user: 'alice' })).json
  );
  conforms(
    'init (challenged)',
    initResponse,
    (await send('GET', '/init', { user: 'dave' })).json
  );

  const errors = [
    await send('POST', '/share', {
      user: 'alice',
      body: { message: null, preview: '' },
    }),
    await send('POST', '/guess', {
      user: 'alice',
      body: { terns: [], atMs: [] },
    }),
    await send('POST', '/guess', {
      body: { terns: all.slice(0, 1), atMs: [0] },
    }),
    await send('POST', '/guess', {
      user: 'bob',
      body: { terns: all.slice(0, 1), atMs: [0] },
    }),
  ];
  assert.deepEqual(
    errors.map((error) => error.status),
    [409, 400, 401, 409]
  );
  assert.deepEqual(
    errors.map((error) => (isRecord(error.json) ? error.json['code'] : null)),
    ['already_shared', 'bad_request', 'unauthorized', 'not_started']
  );
  for (const error of errors) conforms('error', errorResponse, error.json);
});
