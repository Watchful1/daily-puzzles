import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TERN } from '../../shared/apps.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { sweepAccounts } from './accountSweep.ts';
import { addSampleHistory } from './admin.ts';
import { SWEEP_GRACE_MS, SWEEP_MAX_DELETIONS } from './constants.ts';
import { createFakeApp } from './fakeReddit.ts';
import { getLeaderboard, startAttempt, submitGuess } from './game.ts';
import {
  attemptKey,
  challengesByKey,
  challengesToKey,
  datesKey,
  doneKey,
  goneKey,
  leaderboardKey,
  metaKey,
  mutedKey,
  namesKey,
  playersKey,
  statsKey,
} from './keys.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { Deps, Player, PuzzleRef } from './types.ts';

const PUZZLE: PuzzleRef = { date: '2026-01-01', number: 1 };

const playerNamed = (name: string): Player => ({ id: `t2_${name}`, name });

/** A store with one puzzle posted. */
const setup = () => {
  const store = createMemoryStore();
  const reddit = createFakeApp();
  const clock = { now: 1_000_000 };
  const deps: Deps = {
    app: TERN,
    store,
    now: () => clock.now,
    reddit: reddit.actions,
  };
  void store.hSet(metaKey, { latestNumber: '1', counter: '1' });
  void store.hSet(datesKey, { '1': PUZZLE.date });
  return { deps, store, reddit, clock };
};
type Env = ReturnType<typeof setup>;

const start = (env: Env, player: Player) =>
  startAttempt(env.deps, { player, puzzle: PUZZLE });

const finish = async (env: Env, player: Player): Promise<void> => {
  await start(env, player);
  const terns = findTerns(generateBoard(TERN, PUZZLE.date));
  const result = await submitGuess(env.deps, {
    player,
    puzzle: PUZZLE,
    terns,
    atMs: terns.map((_, index) => index * 1000),
  });
  assert.ok(result.ok);
};

/** A sweep that notes who is gone, then one after the grace period that removes them. */
const sweepTwice = async (env: Env) => {
  await sweepAccounts(env.deps);
  env.clock.now += SWEEP_GRACE_MS;
  return sweepAccounts(env.deps);
};

void test('an account that is gone is only noted at first, and its data stays', async () => {
  const env = setup();
  const alice = playerNamed('alice');
  await finish(env, alice);
  env.reddit.deletedAccounts.add(alice.id);

  assert.deepEqual(await sweepAccounts(env.deps), {
    checked: 1,
    unknown: 0,
    gone: 1,
    removed: [],
  });
  assert.equal(await env.store.hGet(goneKey, alice.id), '1000000');
  assert.equal(await env.store.hGet(namesKey, alice.id), 'alice');

  // A day short of the grace period is still too soon.
  env.clock.now += SWEEP_GRACE_MS - 1;
  assert.deepEqual((await sweepAccounts(env.deps)).removed, []);
  assert.equal(await env.store.hGet(namesKey, alice.id), 'alice');
});

void test('an account that stays gone for the grace period loses everything stored, and nobody else does', async () => {
  const env = setup();
  const [alice, bob, carol] = ['alice', 'bob', 'carol'].map(playerNamed);
  assert.ok(alice && bob && carol);
  await finish(env, alice);
  await finish(env, bob);
  // Carol only started, so she is known through the list of players alone.
  await start(env, carol);
  assert.equal(await env.store.hGet(namesKey, carol.id), undefined);
  env.reddit.deletedAccounts.add(alice.id);
  env.reddit.deletedAccounts.add(carol.id);

  assert.deepEqual(await sweepTwice(env), {
    checked: 3,
    unknown: 0,
    gone: 2,
    removed: [alice.id, carol.id],
  });
  for (const gone of [alice, carol]) {
    assert.deepEqual(
      await env.store.hGetAll(attemptKey(PUZZLE.date, gone.id)),
      {}
    );
    assert.equal(await env.store.hGet(playersKey, gone.id), undefined);
    assert.equal(await env.store.hGet(namesKey, gone.id), undefined);
    assert.equal(await env.store.hGet(goneKey, gone.id), undefined);
    assert.deepEqual(await env.store.hGetAll(statsKey(gone.id)), {});
    assert.equal(await env.store.zCard(doneKey(gone.id)), 0);
    assert.equal(
      await env.store.zScore(leaderboardKey(PUZZLE.date), gone.id),
      undefined
    );
  }
  assert.equal(await env.store.hGet(namesKey, bob.id), 'bob');
  assert.equal(await env.store.hGet(playersKey, bob.id), '1');
  assert.equal(await env.store.zCard(doneKey(bob.id)), 1);
});

void test('a removed player stays on the leaderboard as [deleted], so the others keep their places', async () => {
  const env = setup();
  const alice = playerNamed('alice');
  const bob = playerNamed('bob');
  await finish(env, alice);
  await finish(env, bob);
  const before = await getLeaderboard(env.deps, {
    player: bob,
    puzzle: PUZZLE,
  });
  env.reddit.deletedAccounts.add(alice.id);
  await sweepTwice(env);

  const after = await getLeaderboard(env.deps, { player: bob, puzzle: PUZZLE });
  assert.equal(after.totalPlayers, 2);
  assert.deepEqual(after.me, before.me);
  assert.deepEqual(
    after.top.map((entry) => [entry.rank, entry.username, entry.timeMs]),
    before.top.map((entry) => [
      entry.rank,
      entry.username === 'alice' ? '[deleted]' : entry.username,
      entry.timeMs,
    ])
  );
  const members = (
    await env.store.zLowest(leaderboardKey(PUZZLE.date), 10)
  ).map((entry) => entry.member);
  assert.ok(!members.some((member) => member.includes('alice')));
});

void test('an account that comes back is forgotten, and must stay gone the whole time again', async () => {
  const env = setup();
  const alice = playerNamed('alice');
  await finish(env, alice);
  env.reddit.deletedAccounts.add(alice.id);
  await sweepAccounts(env.deps);

  // A suspension that ends: the account answers again.
  env.reddit.deletedAccounts.clear();
  env.clock.now += SWEEP_GRACE_MS;
  assert.deepEqual((await sweepAccounts(env.deps)).removed, []);
  assert.equal(await env.store.hGet(goneKey, alice.id), undefined);

  env.reddit.deletedAccounts.add(alice.id);
  env.clock.now += 1000;
  assert.deepEqual((await sweepAccounts(env.deps)).removed, []);
  assert.equal(await env.store.hGet(namesKey, alice.id), 'alice');
});

void test('a player known only by a sound choice is swept too', async () => {
  const env = setup();
  await env.store.hSet(mutedKey, { t2_quiet: '1' });
  env.reddit.deletedAccounts.add('t2_quiet');
  assert.deepEqual((await sweepTwice(env)).removed, ['t2_quiet']);
  assert.deepEqual(await env.store.hGetAll(mutedKey), {});
});

void test('a player Reddit cannot answer for is left as they are, and the sweep moves on', async () => {
  const env = setup();
  const alice = playerNamed('alice');
  await finish(env, alice);
  env.reddit.deletedAccounts.add(alice.id);
  await sweepAccounts(env.deps);
  env.reddit.unknownAccounts.add(alice.id);
  env.clock.now += SWEEP_GRACE_MS;
  assert.deepEqual(await sweepAccounts(env.deps), {
    checked: 1,
    unknown: 1,
    gone: 0,
    removed: [],
  });
  assert.equal(await env.store.hGet(namesKey, alice.id), 'alice');
  assert.equal(await env.store.hGet(goneKey, alice.id), '1000000');
  assert.equal(await env.store.hGet(metaKey, 'sweepCursor'), alice.id);
});

void test('a run removes only so many players, and later runs get to the rest and to everyone else', async () => {
  const env = setup();
  const count = SWEEP_MAX_DELETIONS + 2;
  const players = Array.from({ length: count }, (_, i) => playerNamed(`p${i}`));
  for (const player of players) {
    await start(env, player);
    env.reddit.deletedAccounts.add(player.id);
  }
  await start(env, playerNamed('zed'));

  const first = await sweepAccounts(env.deps, count);
  assert.equal(first.gone, count);
  assert.deepEqual(first.removed, []);
  // The run after it reaches the player beyond the batch: nothing holds the sweep in place.
  assert.equal((await sweepAccounts(env.deps, count)).checked, count);
  assert.equal(await env.store.hGet(metaKey, 'sweepCursor'), 't2_p5');

  env.clock.now += SWEEP_GRACE_MS;
  const removed: string[] = [];
  for (let run = 0; run < 6; run += 1) {
    removed.push(...(await sweepAccounts(env.deps, count)).removed);
  }
  assert.deepEqual(
    removed.toSorted(),
    players.map((player) => player.id)
  );
  assert.deepEqual(await env.store.hGetAll(playersKey), { t2_zed: '1' });
  assert.deepEqual(await env.store.hGetAll(goneKey), {});
});

void test('removal clears sample history and both copies of every challenge', async () => {
  const env = setup();
  const alice = playerNamed('alice');
  const bob = playerNamed('bob');
  await finish(env, alice);
  await finish(env, bob);
  await addSampleHistory(env.deps, PUZZLE, alice.id, 3);
  const samples = (await env.store.zLowest(doneKey(alice.id), 10))
    .map((entry) => entry.member)
    .filter((date) => date !== PUZZLE.date);
  assert.equal(samples.length, 3);
  // Alice challenged Bob, and Bob challenged Alice.
  await env.store.hSet(challengesByKey(PUZZLE.date, alice.id), { bob: 'a' });
  await env.store.hSet(challengesToKey(PUZZLE.date, 'bob'), {
    [alice.id]: 'a',
  });
  await env.store.hSet(challengesByKey(PUZZLE.date, bob.id), { alice: 'b' });
  await env.store.hSet(challengesToKey(PUZZLE.date, 'alice'), {
    [bob.id]: 'b',
  });
  env.reddit.deletedAccounts.add(alice.id);
  await sweepTwice(env);

  for (const date of samples) {
    assert.deepEqual(await env.store.hGetAll(attemptKey(date, alice.id)), {});
  }
  for (const key of [
    challengesByKey(PUZZLE.date, alice.id),
    challengesToKey(PUZZLE.date, 'bob'),
    challengesByKey(PUZZLE.date, bob.id),
    challengesToKey(PUZZLE.date, 'alice'),
  ]) {
    assert.deepEqual(await env.store.hGetAll(key), {}, key);
  }
});

void test('runs carry on from where the last one stopped and start again after the last player', async () => {
  const env = setup();
  const asked: string[] = [];
  env.deps.reddit = {
    ...env.reddit.actions,
    accountExists: (userId) => {
      asked.push(userId);
      return Promise.resolve(true);
    },
  };
  for (const name of ['a', 'b', 'c', 'd', 'e']) {
    await start(env, playerNamed(name));
  }
  for (let run = 0; run < 4; run += 1) await sweepAccounts(env.deps, 2);
  assert.deepEqual(asked, [
    't2_a',
    't2_b',
    't2_c',
    't2_d',
    't2_e',
    't2_a',
    't2_b',
    't2_c',
  ]);
});

void test('with no players the sweep does nothing', async () => {
  const env = setup();
  assert.deepEqual(await sweepAccounts(env.deps), {
    checked: 0,
    unknown: 0,
    gone: 0,
    removed: [],
  });
});
