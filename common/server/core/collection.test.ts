import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../shared/api.ts';
import { TERN } from '../../shared/apps.ts';
import {
  COLLECTION_RESULTS_LIMIT,
  MAX_TIME_MS,
} from '../../shared/constants.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { getCollection, getCollectionResults } from './collection.ts';
import { createFakeApp } from './fakeReddit.ts';
import { startAttempt, submitGuess } from './game.ts';
import {
  attemptKey,
  datesKey,
  doneKey,
  metaKey,
  postsKey,
  puzzleKey,
} from './keys.ts';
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
const summary = async (env: Env, player: Player | null) => {
  const { puzzles } = await getCollection(env.deps, { player });
  return puzzles.map((puzzle) => [puzzle.number, puzzle.finished]);
};

void test('the collection lists every posted puzzle, oldest first, and says which are finished', async () => {
  const env = setup(3);
  const puzzle = puzzleFor(2);
  await play(env, alice, puzzle, 30_000);
  assert.deepEqual(await getCollection(env.deps, { player: alice }), {
    puzzles: [
      { ...puzzleFor(1), postId: 't3_post1', finished: false },
      { ...puzzle, postId: 't3_post2', finished: true },
      { ...puzzleFor(3), postId: 't3_post3', finished: false },
    ],
  });
  assert.equal(await env.store.zScore(doneKey(alice.id), puzzle.date), -2);
  // Each player has their own.
  assert.deepEqual(await summary(env, bob), [
    [1, false],
    [2, false],
    [3, false],
  ]);
});

void test('results are given for the dates asked, for finished puzzles only', async () => {
  const env = setup(4);
  await play(env, alice, puzzleFor(2), 30_000);
  await play(env, alice, puzzleFor(4), 20_000);
  await play(env, alice, puzzleFor(3), 30_000, 5);
  const dates = [4, 3, 2, 2, 1].map((number) => puzzleFor(number).date);
  assert.deepEqual(
    await getCollectionResults(env.deps, {
      player: alice,
      dates: [...dates, 'junk', '2020-01-01'],
    }),
    {
      results: [
        {
          date: puzzleFor(4).date,
          timeMs: 20_000,
          hints: 0,
          found: ternsOf(puzzleFor(4)),
          foundAtMs: [1000, 2000, 3000, 4000, 5000, 20_000],
        },
        {
          date: puzzleFor(2).date,
          timeMs: 30_000,
          hints: 0,
          found: ternsOf(puzzleFor(2)),
          foundAtMs: [1000, 2000, 3000, 4000, 5000, 30_000],
        },
      ],
    }
  );
  for (const player of [bob, null]) {
    assert.deepEqual(await getCollectionResults(env.deps, { player, dates }), {
      results: [],
    });
  }
});

void test('a puzzle the index calls finished has no result once its attempt is gone', async () => {
  const env = setup();
  await play(env, alice, puzzleFor(2), 30_000);
  await env.store.del([attemptKey(puzzleFor(2).date, alice.id)]);
  assert.deepEqual(await summary(env, alice), [
    [1, false],
    [2, true],
    [3, false],
    [4, false],
    [5, false],
  ]);
  const { results } = await getCollectionResults(env.deps, {
    player: alice,
    dates: [puzzleFor(2).date],
  });
  assert.deepEqual(results, []);
});

void test('one request gives at most COLLECTION_RESULTS_LIMIT results', async () => {
  const total = COLLECTION_RESULTS_LIMIT + 2;
  const env = setup(total);
  const dates: string[] = [];
  for (let number = 1; number <= total; number += 1) {
    await play(env, alice, puzzleFor(number), 10_000);
    dates.push(puzzleFor(number).date);
  }
  assert.equal((await summary(env, alice)).length, total);
  const { results } = await getCollectionResults(env.deps, {
    player: alice,
    dates,
  });
  assert.deepEqual(
    results.map((result) => result.date),
    dates.slice(0, COLLECTION_RESULTS_LIMIT)
  );
});

void test('an unfinished attempt is a puzzle not finished', async () => {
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

void test('post ids are gathered into one record the first time they are read', async () => {
  const env = setup(3);
  assert.deepEqual(await env.store.hGetAll(postsKey), {});
  await getCollection(env.deps, { player: alice });
  assert.deepEqual(await env.store.hGetAll(postsKey), {
    [puzzleFor(1).date]: 't3_post1',
    [puzzleFor(2).date]: 't3_post2',
    [puzzleFor(3).date]: 't3_post3',
  });
  // From then on the record is what is read.
  await env.store.hSet(postsKey, { [puzzleFor(2).date]: 't3_moved' });
  const { puzzles } = await getCollection(env.deps, { player: alice });
  assert.equal(puzzles[1]?.postId, 't3_moved');
});

void test('a time is capped at an hour', async () => {
  const env = setup(1);
  await play(env, alice, puzzleFor(1), 5 * MAX_TIME_MS);
  const { results } = await getCollectionResults(env.deps, {
    player: alice,
    dates: [puzzleFor(1).date],
  });
  assert.equal(results[0]?.timeMs, MAX_TIME_MS);
  assert.equal(results[0]?.foundAtMs.at(-1), MAX_TIME_MS);
});

void test('a logged-out visitor has an empty collection', async () => {
  const env = setup();
  await play(env, alice, puzzleFor(3), 10_000);
  assert.deepEqual(await getCollection(env.deps, { player: null }), {
    puzzles: [],
  });
});
