import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTerns } from '../../shared/cards.ts';
import { isRecord } from '../../shared/guards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { DATE, START, setupApi } from './apiHarness.ts';
import { createApi } from './apiRoutes.ts';
import { createFakeUser, quietApp } from './fakeReddit.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { Deps } from './types.ts';
import { TERN } from '../../shared/apps.ts';

/** The clock fields of init: the harness clock stands at noon UTC, so the next puzzle is at 10:00 the next day. */
const CLOCK_FIELDS = {
  serverNow: START,
  nextPuzzleAt: Date.parse('2026-11-21T10:00:00Z'),
};

void test('a full game: init, start, batched guesses, leaderboard, share', async () => {
  const { clock, user, send } = await setupApi();

  const init = await send('GET', '/init', { user: 'alice' });
  assert.equal(init.status, 200);
  assert.deepEqual(init.json, {
    puzzle: { date: DATE, number: 1, isCurrent: true },
    username: 'alice',
    attempt: { status: 'not_started' },
    stats: { currentStreak: 0, bestStreak: 0, bestTimeMs: null, played: 0 },
    totalPlayers: 0,
    shareAvailable: true,
    ...CLOCK_FIELDS,
    joined: false,
    challenges: [],
    challengesLeft: 3,
    challengedBy: [],
    muted: null,
    timerHidden: null,
    admin: false,
  });

  const start = await send('POST', '/start', { user: 'alice', body: {} });
  assert.equal(start.status, 200);
  clock.now += 42_000;

  const terns = findTerns(generateBoard(TERN, DATE));
  assert.equal(terns.length, 6);
  const first = await send('POST', '/guess', {
    user: 'alice',
    body: { terns: terns.slice(0, 4), atMs: [5000, 9000, 20_000, 30_000] },
  });
  assert.equal(first.status, 200);
  assert.deepEqual(first.json, {
    results: ['found', 'found', 'found', 'found'],
    found: terns.slice(0, 4),
    foundAtMs: [5000, 9000, 20_000, 30_000],
    completed: null,
  });

  const last = await send('POST', '/guess', {
    user: 'alice',
    body: { terns: terns.slice(3), atMs: [31_000, 35_000, 41_000] },
  });
  assert.equal(last.status, 200);
  assert.deepEqual(last.json, {
    results: ['already_found', 'found', 'found'],
    found: terns,
    foundAtMs: [5000, 9000, 20_000, 30_000, 35_000, 42_000],
    completed: {
      timeMs: 42_000,
      hints: 0,
      rank: 1,
      totalPlayers: 1,
      percentile: null,
      newBest: false,
      stats: { currentStreak: 1, bestStreak: 1, bestTimeMs: 42_000, played: 1 },
    },
  });

  const board = await send('GET', '/leaderboard', { user: 'alice' });
  assert.deepEqual(board.json, {
    top: [
      {
        rank: 1,
        username: 'alice',
        timeMs: 42_000,
        hints: 0,
        isMe: true,
        avatarUrl: null,
        hidden: false,
      },
    ],
    me: {
      rank: 1,
      username: 'alice',
      timeMs: 42_000,
      hints: 0,
      isMe: true,
      avatarUrl: null,
      hidden: false,
    },
    totalPlayers: 1,
    standing: { percentile: null, histogram: null },
  });

  const preview = 'Tern #1 · 0:42.0\n\n🟩🟩🟨🟨🟩🟩';
  const share = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview },
  });
  assert.deepEqual(share, { status: 200, json: { status: 'ok' } });
  assert.deepEqual(user.replies, [
    { text: preview, parentCommentId: 't1_sticky' },
  ]);

  const again = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview },
  });
  assert.equal(again.status, 409);
  assert.equal(user.replies.length, 1);
});

void test('a malformed guess body is a 400 with a code', async () => {
  const { send } = await setupApi();
  await send('POST', '/start', { user: 'alice', body: {} });
  const tern = findTerns(generateBoard(TERN, DATE))[0];
  assert.ok(tern);
  const seven = [tern, tern, tern, tern, tern, tern, tern];
  for (const options of [
    { raw: 'not json' },
    { body: {} },
    { body: { cards: tern } },
    { body: { terns: [], atMs: [] } },
    { body: { terns: tern, atMs: [0, 0, 0] } },
    { body: { terns: [[1, 2]], atMs: [0] } },
    { body: { terns: [[1, 2, 'x']], atMs: [0] } },
    { body: { terns: [[1, 1, 2]], atMs: [0] } },
    { body: { terns: [[1, 2, 81]], atMs: [0] } },
    { body: { terns: [[-1, 2, 3]], atMs: [0] } },
    { body: { terns: [[1.5, 2, 3]], atMs: [0] } },
    { body: { terns: seven, atMs: [0, 0, 0, 0, 0, 0, 0] } },
    { body: { terns: [tern] } },
    { body: { terns: [tern], atMs: [] } },
    { body: { terns: [tern], atMs: [1, 2] } },
    { body: { terns: [tern], atMs: 5 } },
    { body: { terns: [tern], atMs: ['5'] } },
    { body: { terns: [tern], atMs: [null] } },
  ]) {
    const response = await send('POST', '/guess', {
      user: 'alice',
      ...options,
    });
    assert.equal(response.status, 400, JSON.stringify(options));
    assert.deepEqual(response.json, {
      status: 'error',
      code: 'bad_request',
      message:
        'Send one to six terns as { "terns": [[a, b, c], ...], "atMs": [ms, ...] }, each of three different card ids from 0 to 80 and with one time in ms for each',
    });
  }
});

void test('a logged-out guess is 401, and logged-out init has no player', async () => {
  const { send } = await setupApi();
  const guess = await send('POST', '/guess', {
    body: { terns: [[1, 2, 3]], atMs: [0] },
  });
  assert.equal(guess.status, 401);
  assert.deepEqual(guess.json, {
    status: 'error',
    code: 'unauthorized',
    message: 'Log in to play',
  });

  const init = await send('GET', '/init');
  assert.equal(init.status, 200);
  assert.deepEqual(init.json, {
    puzzle: { date: DATE, number: 1, isCurrent: true },
    username: null,
    attempt: { status: 'not_started' },
    stats: null,
    totalPlayers: 0,
    shareAvailable: false,
    ...CLOCK_FIELDS,
    joined: false,
    challenges: [],
    challengesLeft: 0,
    challengedBy: [],
    muted: null,
    timerHidden: null,
    admin: false,
  });
});

void test('a post without a pinned comment cannot be shared on', async () => {
  const { send, user } = await setupApi({ pinnedComment: false });
  const init = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(init.json));
  assert.equal(init.json['shareAvailable'], false);
  await send('POST', '/start', { user: 'alice', body: {} });
  await send('POST', '/guess', {
    user: 'alice',
    body: {
      terns: findTerns(generateBoard(TERN, DATE)),
      atMs: [0, 0, 0, 0, 0, 0],
    },
  });
  const share = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview: 'Tern #1 · 0:00.0\n\n🟩🟩🟩🟩🟩🟩' },
  });
  assert.equal(share.status, 409);
  assert.deepEqual(share.json, {
    status: 'error',
    code: 'share_unavailable',
    message: 'Sharing is not available for this puzzle',
  });
  assert.equal(user.replies.length, 0);
});

void test('a request without a post id is a 400', async () => {
  const deps: Deps = {
    app: TERN,
    store: createMemoryStore(),
    now: () => START,
    reddit: quietApp,
  };
  const app = createApi(() => ({
    deps,
    getPlayer: () => Promise.resolve(null),
    postId: undefined,
    postData: undefined,
    userActions: createFakeUser().actions,
  }));
  const response = await app.request('/init');
  assert.equal(response.status, 400);
});

void test('the collection lists the puzzles, with the result of one the player has finished', async () => {
  const { clock, send } = await setupApi();
  const empty = await send('GET', '/collection', { user: 'alice' });
  assert.equal(empty.status, 200);
  const unfinished = {
    date: DATE,
    number: 1,
    postId: 't3_test',
    finished: false,
  };
  assert.deepEqual(empty.json, { puzzles: [unfinished] });

  await send('POST', '/start', { user: 'alice', body: {} });
  clock.now += 42_000;
  const terns = findTerns(generateBoard(TERN, DATE));
  const atMs = [5000, 9000, 20_000, 30_000, 35_000, 41_000];
  const finish = await send('POST', '/guess', {
    user: 'alice',
    body: { terns, atMs },
  });
  assert.equal(finish.status, 200);

  const collection = await send('GET', '/collection', { user: 'alice' });
  assert.equal(collection.status, 200);
  assert.deepEqual(collection.json, {
    puzzles: [{ ...unfinished, finished: true }],
  });
  // The result is asked for by date; other dates and junk have none.
  const path = `/collection/results?dates=${DATE},2020-01-01,junk`;
  const results = await send('GET', path, { user: 'alice' });
  assert.equal(results.status, 200);
  assert.deepEqual(results.json, {
    results: [
      {
        date: DATE,
        timeMs: 42_000,
        hints: 0,
        found: terns,
        foundAtMs: [5000, 9000, 20_000, 30_000, 35_000, 42_000],
      },
    ],
  });
  assert.deepEqual((await send('GET', path, { user: 'bob' })).json, {
    results: [],
  });
  assert.deepEqual((await send('GET', path)).json, { results: [] });
  assert.deepEqual(
    (await send('GET', '/collection/results', { user: 'alice' })).json,
    { results: [] }
  );

  // Another player has no result on it, and a logged-out visitor has no collection.
  assert.deepEqual((await send('GET', '/collection', { user: 'bob' })).json, {
    puzzles: [unfinished],
  });
  const loggedOut = await send('GET', '/collection');
  assert.equal(loggedOut.status, 200);
  assert.deepEqual(loggedOut.json, { puzzles: [] });
});

void test('the admin tools are for admins only', async () => {
  const { send } = await setupApi({ admins: ['alice'] });
  for (const path of ['/admin/reset', '/admin/remove-player']) {
    const body = { username: 'alice' };
    assert.equal((await send('POST', path, { user: 'bob', body })).status, 401);
    assert.equal((await send('POST', path, { body })).status, 401);
  }
  const init = await send('GET', '/init', { user: 'Alice' });
  assert.ok(isRecord(init.json) && init.json['admin'] === true);
  const other = await send('GET', '/init', { user: 'bob' });
  assert.ok(isRecord(other.json) && other.json['admin'] === false);

  // Reset puts the caller's started attempt back to not started.
  await send('POST', '/start', { user: 'alice', body: {} });
  await send('POST', '/admin/reset', { user: 'alice' });
  const after = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(after.json));
  assert.deepEqual(after.json['attempt'], { status: 'not_started' });
});

void test('an admin removes a named player’s data', async () => {
  const { send } = await setupApi({ admins: ['alice'] });
  const remove = (username: unknown) =>
    send('POST', '/admin/remove-player', { user: 'alice', body: { username } });
  await send('POST', '/start', { user: 'bob', body: {} });
  const started = await send('GET', '/init', { user: 'bob' });
  assert.ok(isRecord(started.json) && isRecord(started.json['attempt']));
  assert.notEqual(started.json['attempt']['status'], 'not_started');

  assert.equal((await remove(undefined)).status, 400);
  assert.equal((await remove('no')).status, 400);

  // The name is matched whatever its case, with or without `u/`.
  assert.deepEqual((await remove('u/BOB')).json, { status: 'ok' });
  const gone = await send('GET', '/init', { user: 'bob' });
  assert.ok(isRecord(gone.json));
  assert.deepEqual(gone.json['attempt'], { status: 'not_started' });
});

void test('the hidden-timer choice is kept for the player and needs a login', async () => {
  const { send } = await setupApi();
  const before = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(before.json) && before.json['timerHidden'] === null);
  assert.equal(
    (await send('POST', '/timer', { body: { hidden: true } })).status,
    401
  );
  assert.equal(
    (await send('POST', '/timer', { user: 'alice', body: {} })).status,
    400
  );
  const saved = await send('POST', '/timer', {
    user: 'alice',
    body: { hidden: true },
  });
  assert.deepEqual(saved.json, { status: 'ok' });
  const after = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(after.json) && after.json['timerHidden'] === true);
  await send('POST', '/timer', { user: 'alice', body: { hidden: false } });
  const again = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(again.json) && again.json['timerHidden'] === false);
  const other = await send('GET', '/init', { user: 'bob' });
  assert.ok(isRecord(other.json) && other.json['timerHidden'] === null);
});

void test('the sound choice is kept for the player and needs a login', async () => {
  const { send } = await setupApi();
  const before = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(before.json) && before.json['muted'] === null);

  assert.equal(
    (await send('POST', '/sound', { body: { muted: true } })).status,
    401
  );
  assert.equal(
    (await send('POST', '/sound', { user: 'alice', body: {} })).status,
    400
  );
  const saved = await send('POST', '/sound', {
    user: 'alice',
    body: { muted: true },
  });
  assert.deepEqual(saved.json, { status: 'ok' });

  const after = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(after.json) && after.json['muted'] === true);
  await send('POST', '/sound', { user: 'alice', body: { muted: false } });
  const again = await send('GET', '/init', { user: 'alice' });
  assert.ok(isRecord(again.json) && again.json['muted'] === false);
  const other = await send('GET', '/init', { user: 'bob' });
  assert.ok(isRecord(other.json) && other.json['muted'] === null);
});
