import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../shared/api.ts';
import { TERN } from '../../shared/apps.ts';
import { findTerns } from '../../shared/cards.ts';
import { challengeCommentText } from '../../shared/format.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { resetAttempt } from './admin.ts';
import { getCollectionResults } from './collection.ts';
import { createFakeApp, createFakeUser } from './fakeReddit.ts';
import {
  currentShareText,
  getInit,
  getLeaderboard,
  startAttempt,
  submitGuess,
  takeHint,
} from './game.ts';
import { datesKey, hintsKey, metaKey } from './keys.ts';
import { createMemoryStore } from './memoryStore.ts';
import { sendChallenge } from './social.ts';
import type { Deps, Player, PuzzleRef } from './types.ts';
import { deleteUserData } from './userData.ts';

const alice: Player = { id: 't2_alice', name: 'alice' };
const bob: Player = { id: 't2_bob', name: 'bob' };
const puzzle: PuzzleRef = { date: '2026-11-03', number: 3 };
const terns: TernIds[] = findTerns(generateBoard(TERN, puzzle.date));
const [first, second] = terns;
if (first === undefined || second === undefined) throw new Error('No terns');

const setup = () => {
  const store = createMemoryStore();
  const clock = { now: 1_000_000 };
  const app = createFakeApp();
  const deps: Deps = {
    app: TERN,
    store,
    now: () => clock.now,
    reddit: app.actions,
  };
  void store.hSet(metaKey, { latestNumber: '3', counter: '3' });
  void store.hSet(datesKey, { '3': puzzle.date });
  return { deps, store, clock, app };
};
type Env = ReturnType<typeof setup>;

const hint = async (
  env: Env,
  player: Player,
  have: number,
  found: TernIds[] = []
) => {
  const result = await takeHint(env.deps, { player, puzzle, found, have });
  assert.ok(result.ok);
  return result.value;
};

const guess = async (env: Env, player: Player, found: TernIds[]) => {
  const result = await submitGuess(env.deps, {
    player,
    puzzle,
    terns: found,
    atMs: found.map(() => 0),
  });
  assert.ok(result.ok);
  return result.value;
};

void test('a hint marks one item, a second another of the same tern, and a third is not given', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  assert.deepEqual(await hint(env, alice, 0), {
    hints: 1,
    hint: { tern: first, shown: 1 },
  });
  assert.deepEqual(await hint(env, alice, 1), {
    hints: 2,
    hint: { tern: first, shown: 2 },
  });
  assert.deepEqual(await hint(env, alice, 2), {
    hints: 2,
    hint: { tern: first, shown: 2 },
  });
});

void test('each hint adds thirty seconds to the ranked time, the last split and the best time', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  await hint(env, alice, 0);
  await hint(env, alice, 1);
  env.clock.now += 20_000;
  const done = await guess(env, alice, terns);
  assert.equal(done.completed?.timeMs, 80_000);
  assert.equal(done.completed?.hints, 2);
  assert.equal(done.completed?.stats.bestTimeMs, 80_000);
  assert.equal(done.foundAtMs.at(-1), 80_000);

  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(init.attempt.status === 'completed');
  assert.equal(init.attempt.timeMs, 80_000);
  assert.equal(init.attempt.hints, 2);
});

void test('a hinted time ranks by its total, and the leaderboard says who took hints', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  await startAttempt(env.deps, { player: bob, puzzle });
  await hint(env, alice, 0);
  env.clock.now += 10_000;
  await guess(env, alice, terns);
  env.clock.now += 20_000;
  await guess(env, bob, terns);

  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.deepEqual(
    board.top.map((entry) => [entry.username, entry.timeMs, entry.hints]),
    [
      ['bob', 30_000, 0],
      ['alice', 40_000, 1],
    ]
  );
  assert.equal(board.me?.hints, 1);
  const results = await getCollectionResults(env.deps, {
    player: alice,
    dates: [puzzle.date],
  });
  assert.equal(results.results[0]?.hints, 1);
});

void test('a repeated request takes no second hint', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  const once = await hint(env, alice, 0);
  // The answer was lost, so the client asks again still knowing of none.
  assert.deepEqual(await hint(env, alice, 0), once);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(init.attempt.status === 'in_progress');
  assert.equal(init.attempt.hints, 1);
});

void test('a hint is never for a tern the player has found, confirmed or not', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  // Found in the browser, not yet sent. Junk and terns from elsewhere are ignored.
  const claimed: TernIds[] = [first, [0, 1, 80]];
  assert.deepEqual(await hint(env, alice, 0, claimed), {
    hints: 1,
    hint: { tern: second, shown: 1 },
  });
  // Once the hinted tern is recorded the hint is gone and the next is for another tern.
  await guess(env, alice, [first, second]);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(init.attempt.status === 'in_progress');
  assert.equal(init.attempt.hint, null);
  assert.equal(init.attempt.hints, 1);
  const next = await hint(env, alice, 1);
  assert.deepEqual(next, { hints: 2, hint: { tern: terns[2], shown: 1 } });
});

void test('a resumed attempt gets its hints back from start', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  await hint(env, alice, 0);
  const again = await startAttempt(env.deps, { player: alice, puzzle });
  assert.equal(again.hints, 1);
  assert.deepEqual(again.hint, { tern: first, shown: 1 });
});

void test('hints are refused when logged out, before the start and after the finish', async () => {
  const env = setup();
  const refused = async (player: Player | null) => {
    const result = await takeHint(env.deps, {
      player,
      puzzle,
      found: [],
      have: 0,
    });
    return result.ok ? null : result.code;
  };
  assert.equal(await refused(null), 'unauthorized');
  assert.equal(await refused(alice), 'not_started');
  await startAttempt(env.deps, { player: alice, puzzle });
  await guess(env, alice, terns);
  assert.equal(await refused(alice), 'already_completed');
});

void test('a time capped at an hour stays capped with hints', async () => {
  const env = setup();
  await startAttempt(env.deps, { player: alice, puzzle });
  await hint(env, alice, 0);
  env.clock.now += 3_590_000;
  const done = await guess(env, alice, terns);
  assert.equal(done.completed?.timeMs, 3_600_000);
});

void test('the share and challenge comments say how many hints the time includes', async () => {
  const env = setup();
  const user = createFakeUser();
  await startAttempt(env.deps, { player: alice, puzzle });
  await hint(env, alice, 0);
  env.clock.now += 10_000;
  await guess(env, alice, terns);
  const share = await currentShareText(env.deps, puzzle, alice, null);
  assert.ok(share?.startsWith('Tern #3 · 0:40.0 (1 hint)'));

  const preview = challengeCommentText(TERN, {
    friend: 'bob',
    puzzleNumber: 3,
    timeMs: 40_000,
    hints: 1,
    message: null,
  });
  const sent = await sendChallenge(env.deps, {
    player: alice,
    puzzle,
    postId: 't3_post',
    username: 'bob',
    message: null,
    preview,
    confirmed: false,
    postTopLevelComment: user.actions.postTopLevelComment,
  });
  assert.ok(sent.ok);

  // Bob takes two hints, which make him the slower; the reply names both players' hints.
  await startAttempt(env.deps, { player: bob, puzzle });
  await hint(env, bob, 0);
  await hint(env, bob, 1);
  await guess(env, bob, terns);
  assert.deepEqual(
    env.app.replies.map((reply) => reply.text),
    ["u/bob finished in 1:00.0 (2 hints). u/alice's 0:40.0 (1 hint) stands."]
  );
});

void test('resetting an attempt removes its hints, and removing a player keeps the mark on their time', async () => {
  const env = setup();
  for (const player of [alice, bob]) {
    await startAttempt(env.deps, { player, puzzle });
    await hint(env, player, 0);
    await guess(env, player, terns);
  }
  await resetAttempt(env.deps, puzzle, alice.id);
  assert.deepEqual(await env.store.hGetAll(hintsKey(puzzle.date)), {
    [bob.id]: '1',
  });
  await startAttempt(env.deps, { player: alice, puzzle });
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(init.attempt.status === 'in_progress');
  assert.equal(init.attempt.hints, 0);

  await deleteUserData(env.deps, bob.id);
  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.deepEqual(
    board.top.map((entry) => [entry.username, entry.hints]),
    [['[deleted]', 1]]
  );
  assert.equal(
    (await env.store.hKeys(hintsKey(puzzle.date))).includes(bob.id),
    false
  );
});
