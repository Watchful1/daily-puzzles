// The share, challenge and join routes through the /api app.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { DATE, setupApi } from './apiHarness.ts';
import { TERN } from '../../shared/apps.ts';

const finish = async (
  send: Awaited<ReturnType<typeof setupApi>>['send'],
  clock: { now: number },
  user: string,
  ms: number
) => {
  await send('POST', '/start', { user, body: {} });
  clock.now += ms;
  const response = await send('POST', '/guess', {
    user,
    body: {
      terns: findTerns(generateBoard(TERN, DATE)),
      atMs: [0, 0, 0, 0, 0, 0],
    },
  });
  assert.equal(response.status, 200);
};

void test('share and challenge need a body with a preview', async () => {
  const { send, clock } = await setupApi();
  await finish(send, clock, 'alice', 30_000);
  for (const body of [
    undefined,
    {},
    { message: null },
    { message: 5, preview: 'x' },
    { message: 'x'.repeat(2001), preview: 'x' },
    { message: null, preview: 5 },
  ]) {
    const share = await send('POST', '/share', { user: 'alice', body });
    assert.equal(share.status, 400, JSON.stringify(body));
  }
  for (const body of [
    {},
    { message: null, preview: 'x' },
    { username: 5, message: null, preview: 'x' },
    { username: 'bob', message: null },
  ]) {
    const challenge = await send('POST', '/challenge', {
      user: 'alice',
      body,
    });
    assert.equal(challenge.status, 400, JSON.stringify(body));
  }
});

void test('a share with a stale preview answers 409 with the new text in detail', async () => {
  const { send, clock, user } = await setupApi();
  await finish(send, clock, 'alice', 30_000);
  const stale = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview: 'old' },
  });
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.json, {
    status: 'error',
    code: 'share_changed',
    message:
      'The comment changed since you looked at it. Check it and try again.',
    detail: 'Tern #1 · 0:30.0\n\n🟩🟩🟩🟩🟩🟧',
  });
  assert.deepEqual(user.replies, []);
  const retry = await send('POST', '/share', {
    user: 'alice',
    body: { message: null, preview: 'Tern #1 · 0:30.0\n\n🟩🟩🟩🟩🟩🟧' },
  });
  assert.equal(retry.status, 200);
  assert.equal(user.replies.length, 1);
});

void test('join twice is fine, and logged out is 401', async () => {
  const { send, user } = await setupApi();
  assert.deepEqual(await send('POST', '/join', { user: 'alice', body: {} }), {
    status: 200,
    json: { status: 'ok' },
  });
  assert.deepEqual(await send('POST', '/join', { user: 'alice', body: {} }), {
    status: 200,
    json: { status: 'ok' },
  });
  assert.equal(user.subscribed.count, 1);
  assert.deepEqual(await send('POST', '/join', { body: {} }), {
    status: 401,
    json: {
      status: 'error',
      code: 'unauthorized',
      message: 'Log in to join the subreddit',
    },
  });
  const init = await send('GET', '/init', { user: 'alice' });
  assert.deepEqual(
    init.json !== null && typeof init.json === 'object' && 'joined' in init.json
      ? init.json.joined
      : null,
    true
  );
});

void test('a challenge over the route: unknown user is 400 and a good one is 200', async () => {
  const { send, clock, user, app } = await setupApi();
  await finish(send, clock, 'alice', 30_000);
  app.missingUsers.add('ghost');
  const ghost = await send('POST', '/challenge', {
    user: 'alice',
    body: { username: 'ghost', message: null, preview: '' },
  });
  assert.equal(ghost.status, 400);
  const good = await send('POST', '/challenge', {
    user: 'alice',
    body: {
      username: 'u/bob',
      message: null,
      preview:
        'u/bob, I found all six terns in 0:30.0 on Tern #1. Can you beat it?',
    },
  });
  assert.deepEqual(good, {
    status: 200,
    json: {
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
    },
  });
  assert.equal(user.topLevel[0]?.postId, 't3_test');
});
