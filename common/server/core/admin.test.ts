import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../shared/api.ts';
import { findTerns, ternKey } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import {
  addSampleHistory,
  clearSampleHistory,
  removePlayer,
  resetAttempt,
} from './admin.ts';
import { getCollection, getCollectionResults } from './collection.ts';
import { getInit, getLeaderboard, startAttempt, submitGuess } from './game.ts';
import {
  attemptKey,
  datesKey,
  doneKey,
  leaderboardKey,
  metaKey,
  statsKey,
} from './keys.ts';
import { createFakeApp } from './fakeReddit.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { Deps, Player, PuzzleRef } from './types.ts';
import { TERN } from '../../shared/apps.ts';

const alice: Player = { id: 't2_alice', name: 'alice' };
const bob: Player = { id: 't2_bob', name: 'bob' };
const carol: Player = { id: 't2_carol', name: 'carol' };

/** A store with puzzles 1 to `latest` posted on consecutive days from 2026-11-01. */
const setup = (latest = 3) => {
  const store = createMemoryStore();
  const clock = { now: 1_000_000 };
  const app = createFakeApp();
  const deps: Deps = {
    app: TERN,
    store,
    now: () => clock.now,
    reddit: app.actions,
  };
  void store.hSet(metaKey, {
    latestNumber: String(latest),
    counter: String(latest),
  });
  return { deps, store, clock, app };
};
type Env = ReturnType<typeof setup>;

const puzzleFor = (number: number): PuzzleRef => ({
  date: `2026-11-${String(number).padStart(2, '0')}`,
  number,
});

const ternsOf = (puzzle: PuzzleRef): TernIds[] =>
  findTerns(generateBoard(TERN, puzzle.date));

const finish = async (
  env: Env,
  player: Player,
  puzzle: PuzzleRef,
  ms: number
): Promise<void> => {
  await startAttempt(env.deps, { player, puzzle });
  env.clock.now += ms;
  const result = await submitGuess(env.deps, {
    player,
    puzzle,
    terns: ternsOf(puzzle),
    atMs: ternsOf(puzzle).map(() => 0),
  });
  assert.ok(result.ok && result.value.completed);
};

const statsOf = async (env: Env, player: Player) => {
  const init = await getInit(env.deps, { player, puzzle: puzzleFor(3) });
  assert.ok(init.stats);
  return init.stats;
};

const attemptOf = (env: Env, puzzle: PuzzleRef, player: Player) =>
  env.store.hGetAll(attemptKey(puzzle.date, player.id));

void test('reset after completion removes the attempt and ranking, and ranks shift up', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await finish(env, alice, puzzle, 10_000);
  await finish(env, bob, puzzle, 20_000);
  await finish(env, carol, puzzle, 30_000);
  assert.deepEqual(await resetAttempt(env.deps, puzzle, alice.id), {
    status: 'reset',
    wasCompleted: true,
    ternsFound: 6,
  });

  assert.deepEqual(await attemptOf(env, puzzle, alice), {});
  assert.equal(
    await env.store.zScore(leaderboardKey(puzzle.date), alice.id),
    undefined
  );
  const board = await getLeaderboard(env.deps, { player: bob, puzzle });
  assert.deepEqual(
    board.top.map((entry) => [entry.rank, entry.username]),
    [
      [1, 'bob'],
      [2, 'carol'],
    ]
  );
  assert.equal(board.totalPlayers, 2);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.attempt.status, 'not_started');
  assert.equal(init.totalPlayers, 2);

  // The player can play again and is ranked once.
  await finish(env, alice, puzzle, 15_000);
  const again = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.equal(again.totalPlayers, 3);
  assert.equal(again.top.filter((entry) => entry.isMe).length, 1);
  assert.equal(again.me?.rank, 1);
  assert.equal((await statsOf(env, alice)).played, 1);
});

void test('reset mid-attempt removes found terns and leaves stats alone', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  const first = ternsOf(puzzle).slice(0, 2);
  await submitGuess(env.deps, {
    player: alice,
    puzzle,
    terns: first,
    atMs: [0, 0],
  });
  const result = await resetAttempt(env.deps, puzzle, alice.id);
  assert.deepEqual(result, {
    status: 'reset',
    wasCompleted: false,
    ternsFound: 2,
  });
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.attempt.status, 'not_started');
  assert.equal(init.stats?.played, 0);
});

void test('reset when not started is a no-op', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await finish(env, bob, puzzle, 10_000);
  const result = await resetAttempt(env.deps, puzzle, alice.id);
  assert.deepEqual(result, { status: 'nothing_to_reset' });
  assert.equal(await env.store.zCard(leaderboardKey(puzzle.date)), 1);
});

void test('stats: resetting the last streak-counted puzzle steps the streak back', async () => {
  const env = setup();
  // Only the latest puzzle (3) counts towards the streak, so finish 3 after setting a streak.
  await env.store.hSet(statsKey(alice.id), {
    played: '5',
    bestTimeMs: '900',
    streak: '4',
    bestStreak: '6',
    lastStreakNumber: '2',
  });
  await finish(env, alice, puzzleFor(3), 1000);
  const before = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(before['streak'], '5');
  assert.equal(before['lastStreakNumber'], '3');

  await resetAttempt(env.deps, puzzleFor(3), alice.id);
  const after = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(after['played'], '5');
  assert.equal(after['streak'], '4');
  assert.equal(after['lastStreakNumber'], '2');
  // Best values are not recomputed.
  assert.equal(after['bestStreak'], '6');
  assert.equal(after['bestTimeMs'], '900');
});

void test('stats: a streak of 1 goes to 0 and clears the last streak number', async () => {
  const env = setup();
  await finish(env, alice, puzzleFor(3), 1000);
  const before = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(before['streak'], '1');
  await resetAttempt(env.deps, puzzleFor(3), alice.id);
  const after = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(after['played'], '0');
  assert.equal(after['streak'], '0');
  assert.equal(after['lastStreakNumber'], '0');
  assert.equal(after['bestStreak'], '1');
});

void test('stats: resetting an older puzzle that never touched the streak leaves the streak', async () => {
  const env = setup();
  await finish(env, alice, puzzleFor(1), 1000);
  await finish(env, alice, puzzleFor(3), 1000);
  const before = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(before['lastStreakNumber'], '3');
  await resetAttempt(env.deps, puzzleFor(1), alice.id);
  const after = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(after['played'], '1');
  assert.equal(after['streak'], before['streak']);
  assert.equal(after['lastStreakNumber'], '3');
});

void test('stats: played never goes below 0', async () => {
  const env = setup();
  await finish(env, alice, puzzleFor(3), 1000);
  await env.store.hSet(statsKey(alice.id), { played: '0' });
  await resetAttempt(env.deps, puzzleFor(3), alice.id);
  assert.equal((await env.store.hGetAll(statsKey(alice.id)))['played'], '0');
});

void test('resetting one puzzle leaves the same user on another puzzle alone', async () => {
  const env = setup();
  await finish(env, alice, puzzleFor(2), 1000);
  await finish(env, alice, puzzleFor(3), 1000);
  await resetAttempt(env.deps, puzzleFor(3), alice.id);
  const other = await getInit(env.deps, {
    player: alice,
    puzzle: puzzleFor(2),
  });
  assert.equal(other.attempt.status, 'completed');
  assert.equal(await env.store.zCard(leaderboardKey(puzzleFor(2).date)), 1);
});

void test('a concurrent change makes the reset retry rather than half apply', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await finish(env, alice, puzzle, 1000);
  let fired = false;
  env.store.onBeforeCommit(async () => {
    fired = true;
    await env.store.hSet(statsKey(alice.id), { bestTimeMs: '5' });
  });
  const result = await resetAttempt(env.deps, puzzle, alice.id);
  assert.ok(fired);
  assert.equal(result.status, 'reset');
  assert.deepEqual(await attemptOf(env, puzzle, alice), {});
  assert.equal(
    await env.store.zScore(leaderboardKey(puzzle.date), alice.id),
    undefined
  );
  assert.equal((await env.store.hGetAll(statsKey(alice.id)))['played'], '0');
});

void test('reset clears the split times with the rest of the attempt', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 9_000;
  const terns = ternsOf(puzzle).slice(0, 2);
  await submitGuess(env.deps, {
    player: alice,
    puzzle,
    terns,
    atMs: [3_000, 6_000],
  });
  const key = attemptKey(puzzle.date, alice.id);
  assert.ok((await env.store.hGetAll(key))['foundAtMs']);

  await resetAttempt(env.deps, puzzle, alice.id);
  assert.deepEqual(await env.store.hGetAll(key), {});

  await startAttempt(env.deps, { player: alice, puzzle });
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(init.attempt.status === 'in_progress');
  assert.deepEqual(init.attempt.foundAtMs, []);
});

void test('reset sets the flair to the new count and clears it at zero', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await finish(env, alice, puzzle, 10_000);
  await finish(env, alice, puzzleFor(2), 10_000);
  env.app.flairs.length = 0;

  await resetAttempt(env.deps, puzzle, alice.id);
  assert.deepEqual(env.app.flairs, [{ username: 'alice', played: 1 }]);
  await resetAttempt(env.deps, puzzleFor(2), alice.id);
  assert.deepEqual(env.app.flairs.at(-1), { username: 'alice', played: 0 });
});

void test('reset leaves the flair alone for an unfinished attempt and survives a flair failure', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  await resetAttempt(env.deps, puzzle, alice.id);
  assert.deepEqual(env.app.flairs, []);

  await finish(env, bob, puzzle, 10_000);
  env.app.failing.flair = true;
  const result = await resetAttempt(env.deps, puzzle, bob.id);
  assert.equal(result.status, 'reset');
  assert.equal((await statsOf(env, bob)).played, 0);
});

void test('reset removes the puzzle from the collection and leaves the others', async () => {
  const env = setup();
  await finish(env, alice, puzzleFor(2), 10_000);
  await finish(env, alice, puzzleFor(3), 10_000);
  await finish(env, bob, puzzleFor(3), 10_000);

  await resetAttempt(env.deps, puzzleFor(3), alice.id);
  assert.equal(
    await env.store.zScore(doneKey(alice.id), puzzleFor(3).date),
    undefined
  );
  const numbers = async (player: Player): Promise<number[]> =>
    (await getCollection(env.deps, { player })).puzzles.map(
      (puzzle) => puzzle.number
    );
  assert.deepEqual(await numbers(alice), [2]);
  assert.deepEqual(await numbers(bob), [3]);

  // Finishing it again puts it back.
  await finish(env, alice, puzzleFor(3), 10_000);
  assert.deepEqual(await numbers(alice), [2, 3]);
});

void test('sample history fills the days before the first puzzle and nothing else', async () => {
  const env = setup(3);
  await finish(env, alice, puzzleFor(3), 40_000);
  const statsBefore = await env.store.hGetAll(statsKey(alice.id));

  assert.equal(await addSampleHistory(env.deps, puzzleFor(3), alice.id, 5), 5);
  // Asking again adds nothing.
  assert.equal(await addSampleHistory(env.deps, puzzleFor(3), alice.id, 5), 0);

  const { puzzles } = await getCollection(env.deps, { player: alice });
  assert.deepEqual(
    puzzles.map((puzzle) => [puzzle.number, puzzle.date]),
    [
      [-4, '2026-10-27'],
      [-3, '2026-10-28'],
      [-2, '2026-10-29'],
      [-1, '2026-10-30'],
      [0, '2026-10-31'],
      [3, '2026-11-03'],
    ]
  );
  const { results } = await getCollectionResults(env.deps, {
    player: alice,
    dates: puzzles.map((puzzle) => puzzle.date),
  });
  assert.equal(results.length, puzzles.length);
  for (const puzzle of puzzles.slice(0, -1)) {
    const terns = findTerns(generateBoard(TERN, puzzle.date));
    const result = results.find((entry) => entry.date === puzzle.date);
    assert.ok(result);
    assert.equal(puzzle.postId, null);
    assert.equal(puzzle.finished, true);
    assert.deepEqual(
      result.found.map(ternKey).sort(),
      terns.map(ternKey).sort()
    );
    assert.equal(result.foundAtMs.at(-1), result.timeMs);
    assert.equal(await env.store.zCard(leaderboardKey(puzzle.date)), 0);
  }
  assert.deepEqual(await env.store.hGetAll(statsKey(alice.id)), statsBefore);

  assert.equal(await clearSampleHistory(env.deps, alice.id), 5);
  const left = await getCollection(env.deps, { player: alice });
  assert.deepEqual(
    left.puzzles.map((puzzle) => puzzle.number),
    [3]
  );
});

void test('removing a player by name clears their data and keeps their time', async () => {
  const env = setup(3);
  await finish(env, alice, puzzleFor(3), 40_000);
  await finish(env, bob, puzzleFor(3), 50_000);
  await env.store.hSet(datesKey, { '3': puzzleFor(3).date });
  // Carol has started and not finished, so no name is stored for her.
  await startAttempt(env.deps, { player: carol, puzzle: puzzleFor(3) });

  env.app.missingUsers.add('nobody_here');
  assert.equal(await removePlayer(env.deps, 'nobody_here'), false);

  assert.equal(await removePlayer(env.deps, 'ALICE'), true);
  assert.deepEqual(
    await env.store.hGetAll(attemptKey(puzzleFor(3).date, alice.id)),
    {}
  );
  assert.deepEqual(await env.store.hGetAll(statsKey(alice.id)), {});
  const board = await getLeaderboard(env.deps, {
    player: bob,
    puzzle: puzzleFor(3),
  });
  assert.deepEqual(
    board.top.map((entry) => [entry.username, entry.timeMs]),
    [
      ['[deleted]', 40_000],
      ['bob', 50_000],
    ]
  );

  assert.equal(await removePlayer(env.deps, 'carol'), true);
  assert.deepEqual(
    await env.store.hGetAll(attemptKey(puzzleFor(3).date, carol.id)),
    {}
  );
});
