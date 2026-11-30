import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../shared/api.ts';
import { TERN } from '../../shared/apps.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { getCollection } from './collection.ts';
import { COLLECTION_LIMIT } from './constants.ts';
import { createFakeApp } from './fakeReddit.ts';
import { startAttempt, submitGuess } from './game.ts';
import { attemptKey, doneKey, metaKey } from './keys.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { Deps, Player, PuzzleRef } from './types.ts';

const alice: Player = { id: 't2_alice', name: 'alice' };
const bob: Player = { id: 't2_bob', name: 'bob' };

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
  return { deps, store, clock };
};
type Env = ReturnType<typeof setup>;

/** Puzzle `number`, on consecutive days from 2026-01-01. */
const puzzleFor = (number: number): PuzzleRef => ({
  date: new Date(Date.UTC(2026, 0, number)).toISOString().slice(0, 10),
  number,
});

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

void test('completing a puzzle adds it to the collection with its result', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  assert.deepEqual(await getCollection(env.deps, { player: alice }), {
    puzzles: [],
  });

  await play(env, alice, puzzle, 30_000);
  assert.deepEqual(await getCollection(env.deps, { player: alice }), {
    puzzles: [
      {
        date: puzzle.date,
        number: 3,
        timeMs: 30_000,
        found: ternsOf(puzzle),
        foundAtMs: [1000, 2000, 3000, 4000, 5000, 30_000],
      },
    ],
  });
  assert.equal(await env.store.zScore(doneKey(alice.id), puzzle.date), -3);
  // Each player has their own collection.
  assert.deepEqual(await getCollection(env.deps, { player: bob }), {
    puzzles: [],
  });
});

void test('an unfinished attempt is not in the collection', async () => {
  const env = setup();
  await play(env, alice, puzzleFor(3), 30_000, 5);
  assert.equal(await env.store.zCard(doneKey(alice.id)), 0);
  assert.deepEqual(await getCollection(env.deps, { player: alice }), {
    puzzles: [],
  });
});

void test('the collection is newest first, whatever order the puzzles were finished in', async () => {
  const env = setup();
  for (const number of [2, 5, 1, 4]) {
    await play(env, alice, puzzleFor(number), 10_000);
  }
  const { puzzles } = await getCollection(env.deps, { player: alice });
  assert.deepEqual(
    puzzles.map((puzzle) => puzzle.number),
    [5, 4, 2, 1]
  );
  assert.deepEqual(
    puzzles.map((puzzle) => puzzle.date),
    [5, 4, 2, 1].map((number) => puzzleFor(number).date)
  );
});

void test('the collection stops at the limit asked for, and at COLLECTION_LIMIT', async () => {
  const total = COLLECTION_LIMIT + 2;
  const env = setup(total);
  for (let number = 1; number <= total; number += 1) {
    await play(env, alice, puzzleFor(number), 10_000);
  }
  const few = await getCollection(env.deps, { player: alice, limit: 2 });
  assert.deepEqual(
    few.puzzles.map((puzzle) => puzzle.number),
    [total, total - 1]
  );
  assert.deepEqual(await getCollection(env.deps, { player: alice, limit: 0 }), {
    puzzles: [],
  });

  for (const limit of [undefined, total + 100]) {
    const { puzzles } = await getCollection(env.deps, {
      player: alice,
      ...(limit === undefined ? {} : { limit }),
    });
    assert.equal(puzzles.length, COLLECTION_LIMIT);
    assert.equal(puzzles[0]?.number, total);
    assert.equal(puzzles.at(-1)?.number, 3);
  }
});

void test('an index entry without a finished attempt is skipped', async () => {
  const env = setup();
  await play(env, alice, puzzleFor(1), 10_000);
  await play(env, alice, puzzleFor(2), 10_000);
  await play(env, alice, puzzleFor(3), 10_000);
  // Puzzle 2's attempt is gone and puzzle 4's is unfinished, but both are in the index.
  await env.store.del([attemptKey(puzzleFor(2).date, alice.id)]);
  await play(env, alice, puzzleFor(4), 10_000, 3);
  await env.store.zAdd(doneKey(alice.id), puzzleFor(4).date, -4);

  const { puzzles } = await getCollection(env.deps, { player: alice });
  assert.deepEqual(
    puzzles.map((puzzle) => puzzle.number),
    [3, 1]
  );
});

void test('a logged-out visitor has an empty collection', async () => {
  const env = setup();
  await play(env, alice, puzzleFor(3), 10_000);
  assert.deepEqual(await getCollection(env.deps, { player: null }), {
    puzzles: [],
  });
});
