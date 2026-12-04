// A player can hide their name on the leaderboards: their row keeps its place and time, and
// everyone else is sent it as "Hidden player" with no avatar.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TERN } from '../../shared/apps.ts';
import { findTerns } from '../../shared/cards.ts';
import { isRecord } from '../../shared/guards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { DATE, setupApi } from './apiHarness.ts';
import { hiddenKey } from './keys.ts';
import { deleteUserData } from './userData.ts';
import { playerNamed } from './testEnv.ts';

type Api = Awaited<ReturnType<typeof setupApi>>;

/** Plays the whole puzzle as `user`, finishing `seconds` after the start. */
const finish = async (api: Api, user: string, seconds: number) => {
  await api.send('POST', '/start', { user, body: {} });
  api.clock.now += seconds * 1000;
  const terns = findTerns(generateBoard(TERN, DATE));
  const done = await api.send('POST', '/guess', {
    user,
    body: { terns, atMs: terns.map((_, index) => (index + 1) * 1000) },
  });
  assert.equal(done.status, 200);
};

/** The rank and name of every row `user` is sent, and their own row. */
const boardFor = async (api: Api, user?: string) => {
  const sent = await api.send(
    'GET',
    '/leaderboard',
    user === undefined ? {} : { user }
  );
  assert.ok(isRecord(sent.json));
  const { top, me, totalPlayers } = sent.json;
  assert.ok(Array.isArray(top));
  const rows = top.map((row: unknown) => {
    assert.ok(isRecord(row));
    return `${String(row['rank'])} ${String(row['username'])}${row['hidden'] === true ? ' hidden' : ''}`;
  });
  return { rows, me, totalPlayers };
};

void test('a hidden player keeps their row but only they are sent their name', async () => {
  const api = await setupApi();
  await finish(api, 'alice', 30);
  await finish(api, 'bob', 40);
  await finish(api, 'carol', 50);
  assert.deepEqual((await boardFor(api, 'carol')).rows, [
    '1 alice',
    '2 bob',
    '3 carol',
  ]);

  const saved = await api.send('POST', '/leaderboard/hidden', {
    user: 'bob',
    body: { hidden: true },
  });
  assert.deepEqual(saved.json, { status: 'ok', hidden: true });

  // The others, logged in or not, no longer see bob's name; carol is still third of three.
  const carol = await boardFor(api, 'carol');
  assert.deepEqual(carol.rows, [
    '1 alice',
    '2 Hidden player hidden',
    '3 carol',
  ]);
  assert.equal(carol.totalPlayers, 3);
  assert.ok(isRecord(carol.me) && carol.me['rank'] === 3);
  assert.deepEqual((await boardFor(api)).rows, [
    '1 alice',
    '2 Hidden player hidden',
    '3 carol',
  ]);
  const sent = await api.send('GET', '/leaderboard', { user: 'carol' });
  assert.ok(!JSON.stringify(sent.json).includes('bob'));

  // Bob still sees his own row, marked as hidden.
  const bob = await boardFor(api, 'bob');
  assert.deepEqual(bob.rows, ['1 alice', '2 bob hidden', '3 carol']);
  assert.ok(isRecord(bob.me) && bob.me['hidden'] === true);
  assert.ok(bob.me['rank'] === 2 && bob.me['timeMs'] === 40_000);

  // Showing himself again puts his name back for everyone.
  await api.send('POST', '/leaderboard/hidden', {
    user: 'bob',
    body: { hidden: false },
  });
  assert.deepEqual((await boardFor(api, 'carol')).rows, [
    '1 alice',
    '2 bob',
    '3 carol',
  ]);
});

void test('hiding needs a login and a yes or no, and goes with the account', async () => {
  const api = await setupApi();
  assert.equal(
    (await api.send('POST', '/leaderboard/hidden', { body: { hidden: true } }))
      .status,
    401
  );
  assert.equal(
    (await api.send('POST', '/leaderboard/hidden', { user: 'bob', body: {} }))
      .status,
    400
  );

  // A player can hide before they have played: their name never appears to others.
  await api.send('POST', '/leaderboard/hidden', {
    user: 'bob',
    body: { hidden: true },
  });
  await finish(api, 'bob', 20);
  assert.deepEqual((await boardFor(api, 'alice')).rows, [
    '1 Hidden player hidden',
  ]);

  const bob = playerNamed('bob');
  assert.ok(bob !== null);
  assert.equal(await api.deps.store.hGet(hiddenKey, bob.id), '1');
  await deleteUserData(api.deps, bob.id);
  assert.equal(await api.deps.store.hGet(hiddenKey, bob.id), undefined);
});
