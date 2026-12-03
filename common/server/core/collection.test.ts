import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../shared/api.ts';
import { TERN } from '../../shared/apps.ts';
import { MAX_TIME_MS } from '../../shared/constants.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { getCollection } from './collection.ts';
import { COLLECTION_LIMIT } from './constants.ts';
import { createFakeApp } from './fakeReddit.ts';
import { startAttempt, submitGuess } from './game.ts';
import { attemptKey, datesKey, doneKey, metaKey, puzzleKey } from './keys.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { Deps, Player, PuzzleRef } from './types.ts';

const alice: Player = { id: 't2_alice', name: 'alice' };
const bob: Player = { id: 't2_bob', name: 'bob' };

/** Puzzle `number`, on consecutive days from 2026-01-01. */
const puzzleFor = (number: number): PuzzleRef => ({
  date: new Date(Date.UTC(2026, 0, number)).toISOString().slice(0, 10),
  number,
});

/** A store with puzzles 1 to `latest` posted. */
const setup = (latest = 5) => {
  const store = createMemoryStore();
  const clock = { now: 1_000_000 };
  const deps: Deps = {
    app: TERN,
    store,
    now: () => clock.now,
    reddit: createFakeApp().actions,
  };
  void store.hSet(metaKey, {
    latestNumber: String(latest),
    counter: String(latest),
  });
  for (let number = 1; number <= latest; number += 1) {
    const { date } = puzzleFor(number);
    void store.hSet(datesKey, { [String(number)]: date });
    void store.hSet(puzzleKey(date), {
      number: String(number),
      postId: `t3_post${number}`,
    });
  }
  return { deps, store, clock };
};
type Env = ReturnType<typeof setup>;

const ternsOf = (puzzle: PuzzleRef): TernIds[] =>
  findTerns(generateBoard(TERN, puzzle.date));

/** Starts, then finds `count` terns after `ms` milliseconds, with splits of 1 s, 2 s and so on. */
const play = async (
  env: Env,
  player: Player,
  puzzle: PuzzleRef,
  ms: number,
  count = 6
): Promise<void> => {
  await startAttempt(env.deps, { player, puzzle });
  env.clock.now += ms;
  const terns = ternsOf(puzzle).slice(0, count);
  const result = await submitGuess(env.deps, {
    player,
    puzzle,
    terns,
    atMs: terns.map((_, index) => (index + 1) * 1000),
  });
  assert.ok(result.ok);
};

/** The collection as numbers, with `true` for a finished puzzle. */
const summary = async (env: Env, player: Player | null, limit?: number) => {
  const { puzzles } = await getCollection(env.deps, {
    player,
    ...(limit === undefined ? {} : { limit }),
  });
  return puzzles.map((puzzle) => [puzzle.number, puzzle.result !== null]);
};

void test('the collection lists every posted puzzle, oldest first, with the result of a finished one', async () => {
  const env = setup(3);
  const puzzle = puzzleFor(2);
  await play(env, alice, puzzle, 30_000);
  assert.deepEqual(await getCollection(env.deps, { player: alice }), {
    puzzles: [
      { ...puzzleFor(1), postId: 't3_post1', result: null },
      {
        ...puzzle,
        postId: 't3_post2',
        result: {
          timeMs: 30_000,
          found: ternsOf(puzzle),
          foundAtMs: [1000, 2000, 3000, 4000, 5000, 30_000],
        },
      },
      { ...puzzleFor(3), postId: 't3_post3', result: null },
    ],
  });
  assert.equal(await env.store.zScore(doneKey(alice.id), puzzle.date), -2);
  // Each player has their own results.
  assert.deepEqual(await summary(env, bob), [
    [1, false],
    [2, false],
    [3, false],
  ]);
});

void test('an unfinished attempt is a puzzle without a result', async () => {
  const env = setup(2);
  await play(env, alice, puzzleFor(2), 30_000, 5);
  assert.equal(await env.store.zCard(doneKey(alice.id)), 0);
  assert.deepEqual(await summary(env, alice), [
    [1, false],
    [2, false],
  ]);
});

void test('the collection is oldest first, whatever order the puzzles were finished in', async () => {
  const env = setup();
  for (const number of [2, 5, 1, 4]) {
    await play(env, alice, puzzleFor(number), 10_000);
  }
  assert.deepEqual(await summary(env, alice), [
    [1, true],
    [2, true],
    [3, false],
    [4, true],
    [5, true],
  ]);
});

void test('the collection gives the newest puzzles, up to the limit asked for and COLLECTION_LIMIT', async () => {
  const total = COLLECTION_LIMIT + 2;
  const env = setup(total);
  await play(env, alice, puzzleFor(total), 10_000);
  assert.deepEqual(await summary(env, alice, 2), [
    [total - 1, false],
    [total, true],
  ]);
  assert.deepEqual(await summary(env, alice, 0), []);
  for (const limit of [undefined, total + 100]) {
    const puzzles = await summary(env, alice, limit);
    assert.equal(puzzles.length, COLLECTION_LIMIT);
    assert.deepEqual(puzzles[0], [3, false]);
    assert.deepEqual(puzzles.at(-1), [total, true]);
  }
});

void test('a puzzle without a post is left out unless the player finished it', async () => {
  const env = setup(2);
  // Puzzle 3 was claimed but never posted; puzzle 0 is in the index with a result and no post.
  await env.store.hSet(datesKey, { '3': puzzleFor(3).date });
  await play(env, alice, puzzleFor(0), 10_000);
  const { puzzles } = await getCollection(env.deps, { player: alice });
  assert.deepEqual(
    puzzles.map((puzzle) => [puzzle.number, puzzle.postId]),
    [
      [0, null],
      [1, 't3_post1'],
      [2, 't3_post2'],
    ]
  );
});

void test('an index entry without a finished attempt has no result', async () => {
  const env = setup(4);
  await play(env, alice, puzzleFor(1), 10_000);
  await play(env, alice, puzzleFor(2), 10_000);
  // Puzzle 2's attempt is gone and puzzle 4's is unfinished, but both are in the index.
  await env.store.del([attemptKey(puzzleFor(2).date, alice.id)]);
  await play(env, alice, puzzleFor(4), 10_000, 3);
  await env.store.zAdd(doneKey(alice.id), puzzleFor(4).date, -4);
  assert.deepEqual(await summary(env, alice), [
    [1, true],
    [2, false],
    [3, false],
    [4, false],
  ]);
});

void test('a time is capped at an hour', async () => {
  const env = setup(1);
  await play(env, alice, puzzleFor(1), 5 * MAX_TIME_MS);
  const { puzzles } = await getCollection(env.deps, { player: alice });
  assert.equal(puzzles[0]?.result?.timeMs, MAX_TIME_MS);
  assert.equal(puzzles[0]?.result?.foundAtMs.at(-1), MAX_TIME_MS);
});

void test('a logged-out visitor has an empty collection', async () => {
  const env = setup();
  await play(env, alice, puzzleFor(3), 10_000);
  assert.deepEqual(await getCollection(env.deps, { player: null }), {
    puzzles: [],
  });
});
