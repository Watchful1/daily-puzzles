// Shared setup for the core tests of the results-screen features: an in-memory store with a few
// puzzles posted, a controllable clock and recording fakes for the Reddit actions.
import assert from 'node:assert/strict';
import type { TernIds } from '../../shared/api.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import { createFakeApp, createFakeUser } from './fakeReddit.ts';
import { startAttempt, submitGuess } from './game.ts';
import { metaKey, puzzleKey } from './keys.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { Deps, Player, PuzzleRef } from './types.ts';
import { TERN } from '../../shared/apps.ts';

export const playerNamed = (name: string): Player => ({
  id: `t2_${name}`,
  name,
});

export const alice = playerNamed('alice');
export const bob = playerNamed('bob');
export const carol = playerNamed('carol');

/** Puzzles 1 to `latest` posted on consecutive days from 2026-11-01; puzzle `latest` is current. */
export const setupEnv = async (latest = 3) => {
  const store = createMemoryStore();
  const clock = { now: 1_000_000 };
  const app = createFakeApp();
  const user = createFakeUser();
  const deps: Deps = {
    app: TERN,
    store,
    now: () => clock.now,
    reddit: app.actions,
  };
  await store.hSet(metaKey, {
    latestNumber: String(latest),
    counter: String(latest),
  });
  for (let number = 1; number <= latest; number += 1) {
    await store.hSet(puzzleKey(puzzleFor(number).date), {
      stickyCommentId: 't1_sticky',
    });
  }
  return { deps, store, clock, app, user };
};
export type TestEnv = Awaited<ReturnType<typeof setupEnv>>;

export const puzzleFor = (number: number): PuzzleRef => ({
  date: `2026-11-${String(number).padStart(2, '0')}`,
  number,
});

export const ternsOf = (puzzle: PuzzleRef): TernIds[] =>
  findTerns(generateBoard(TERN, puzzle.date));

/**
 * Starts, waits `ms`, then sends all six terns with the given stopwatch readings (zeros by
 * default, which makes the first five splits 0 and the sixth the final time), and returns the
 * completion.
 */
export const finishPuzzle = async (
  env: TestEnv,
  player: Player,
  puzzle: PuzzleRef,
  ms: number,
  atMs: number[] = [0, 0, 0, 0, 0, 0]
) => {
  await startAttempt(env.deps, { player, puzzle });
  env.clock.now += ms;
  const result = await submitGuess(env.deps, {
    player,
    puzzle,
    terns: ternsOf(puzzle),
    atMs,
  });
  assert.ok(result.ok, result.ok ? '' : result.message);
  assert.ok(result.value.completed);
  return result.value.completed;
};
