import { LEADERBOARD_SIZE, MAX_TIME_MS } from '../../shared/constants.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GuessResponse, TernIds } from '../../shared/api.ts';
import { findTerns, isTern } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import {
  getInit,
  getLeaderboard,
  shareTime,
  startAttempt,
  submitGuess,
} from './game.ts';
import {
  attemptKey,
  datesKey,
  doneKey,
  leaderboardKey,
  metaKey,
  namesKey,
  puzzleKey,
  statsKey,
} from './keys.ts';
import { createFakeApp } from './fakeReddit.ts';
import type { FakeApp } from './fakeReddit.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { MemoryStore } from './memoryStore.ts';
import { leaderboardScore } from './score.ts';
import type { Deps, Player, PuzzleRef, Result } from './types.ts';
import { deleteUserData } from './userData.ts';
import { TERN } from '../../shared/apps.ts';

const alice: Player = { id: 't2_alice', name: 'alice' };
const bob: Player = { id: 't2_bob', name: 'bob' };
const carol: Player = { id: 't2_carol', name: 'carol' };

type Env = {
  deps: Deps;
  store: MemoryStore;
  clock: { now: number };
  app: FakeApp;
};

/** A store with puzzles 1 to `latest` posted on consecutive days from 2026-11-01. */
const setup = (latest = 3): Env => {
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

const puzzleFor = (number: number): PuzzleRef => ({
  date: `2026-11-${String(number).padStart(2, '0')}`,
  number,
});

const ternsOf = (puzzle: PuzzleRef): TernIds[] =>
  findTerns(generateBoard(TERN, puzzle.date));

const ternAt = (puzzle: PuzzleRef, index: number): TernIds => {
  const tern = ternsOf(puzzle)[index];
  assert.ok(tern);
  return tern;
};

/** Three cards from the board that are not a tern. */
const nonTernOn = (puzzle: PuzzleRef): TernIds => {
  const board = generateBoard(TERN, puzzle.date);
  for (const a of board) {
    for (const b of board) {
      for (const c of board) {
        if (a < b && b < c && !isTern(a, b, c)) return [a, b, c];
      }
    }
  }
  throw new Error('Every triple on the board is a tern');
};

/** A real tern with at least one card that is not on the board. */
const ternOffBoard = (puzzle: PuzzleRef): TernIds => {
  const board = generateBoard(TERN, puzzle.date);
  for (let a = 0; a < 81; a += 1) {
    for (let b = a + 1; b < 81; b += 1) {
      for (let c = b + 1; c < 81; c += 1) {
        if (isTern(a, b, c) && ![a, b, c].every((id) => board.includes(id))) {
          return [a, b, c];
        }
      }
    }
  }
  throw new Error('No tern lies outside the board');
};

/** One stopwatch reading of 0 for each tern, for tests that do not look at split times. */
const zeros = (terns: readonly TernIds[]): number[] => terns.map(() => 0);

const guess = (
  env: Env,
  player: Player | null,
  puzzle: PuzzleRef,
  terns: readonly TernIds[],
  atMs: readonly number[] = zeros(terns)
) => submitGuess(env.deps, { player, puzzle, terns, atMs });

const value = <T>(result: Result<T>): T => {
  assert.ok(result.ok, result.ok ? '' : result.message);
  return result.value;
};

/** Starts, then sends all six terns in one batch after `ms` milliseconds. */
const playThrough = async (
  env: Env,
  player: Player,
  puzzle: PuzzleRef,
  ms: number
): Promise<Result<GuessResponse>> => {
  await startAttempt(env.deps, { player, puzzle });
  env.clock.now += ms;
  return guess(env, player, puzzle, ternsOf(puzzle));
};

/** A store whose transactions are passed through and their watched keys recorded. */
const spyOn = (store: MemoryStore) => {
  const watched: string[][] = [];
  const spied: MemoryStore = {
    ...store,
    transact: (watchKeys, build) => {
      watched.push(watchKeys);
      return store.transact(watchKeys, build);
    },
  };
  return { spied, watched };
};

void test('start records the time once and is idempotent', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const first = await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 5000;
  const second = await startAttempt(env.deps, { player: alice, puzzle });
  assert.equal(first.startedAt, 1_000_000);
  assert.equal(second.startedAt, 1_000_000);
  assert.equal(second.serverNow, 1_005_000);
  assert.deepEqual(second.board, generateBoard(TERN, puzzle.date));
  assert.deepEqual(second.found, []);
});

void test('init hides the board until the player starts', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const before = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(before.attempt, { status: 'not_started' });
  assert.equal(before.username, 'alice');
  assert.equal(before.puzzle.isCurrent, true);
  await startAttempt(env.deps, { player: alice, puzzle });
  const after = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(after.attempt.status, 'in_progress');
});

void test('init reports whether sharing is possible on this post', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const without = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(without.shareAvailable, false);

  await env.store.hSet(puzzleKey(puzzle.date), {
    stickyCommentId: 't1_sticky',
  });
  const withSticky = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(withSticky.shareAvailable, true);

  const loggedOut = await getInit(env.deps, { player: null, puzzle });
  assert.equal(loggedOut.shareAvailable, false);
});

void test('guess outcomes: found, already_found, not_a_tern', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  const first = ternAt(puzzle, 0);

  const found = value(await guess(env, alice, puzzle, [first]));
  assert.deepEqual(found.results, ['found']);
  assert.equal(found.found.length, 1);

  const [a, b, c] = first;
  const reversed: TernIds = [c, b, a];
  const again = value(await guess(env, alice, puzzle, [reversed]));
  assert.deepEqual(again.results, ['already_found']);
  assert.equal(again.found.length, 1);

  const bad = value(await guess(env, alice, puzzle, [nonTernOn(puzzle)]));
  assert.deepEqual(bad.results, ['not_a_tern']);

  // A real tern that is not on this board is not a tern here.
  const offBoard = ternOffBoard(puzzle);
  assert.equal(isTern(...offBoard), true);
  const off = value(await guess(env, alice, puzzle, [offBoard]));
  assert.deepEqual(off.results, ['not_a_tern']);
  assert.equal(off.found.length, 1);
});

void test('a malformed batch is a 400 and changes nothing', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  const tern = ternAt(puzzle, 0);
  const duplicated: TernIds = [1, 1, 2];
  for (const terns of [[], [...ternsOf(puzzle), tern], [duplicated]]) {
    const result = await guess(env, alice, puzzle, terns);
    assert.ok(!result.ok);
    assert.equal(result.status, 400);
    assert.equal(result.code, 'bad_request');
  }
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(
    init.attempt.status === 'in_progress' && init.attempt.found.length,
    0
  );
});

void test('a batch is answered tern by tern and recorded in order', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  const [t0, t1, t2] = ternsOf(puzzle);
  assert.ok(t0 && t1 && t2);
  const wrong = nonTernOn(puzzle);

  const first = value(await guess(env, alice, puzzle, [t1, wrong, t0, t1]));
  assert.deepEqual(first.results, [
    'found',
    'not_a_tern',
    'found',
    'already_found',
  ]);
  assert.deepEqual(first.found, [t1, t0]);
  assert.equal(first.completed, null);

  const second = value(await guess(env, alice, puzzle, [t0, t2]));
  assert.deepEqual(second.results, ['already_found', 'found']);
  assert.deepEqual(second.found, [t1, t0, t2]);

  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(
    init.attempt.status === 'in_progress' && init.attempt.found,
    [t1, t0, t2]
  );
});

void test('a batch that records the sixth tern completes the attempt once', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 12_000;
  const [t0, t1, t2, t3, t4, t5] = ternsOf(puzzle);
  assert.ok(t0 && t1 && t2 && t3 && t4 && t5);

  value(await guess(env, alice, puzzle, [t0, t1]));
  // Entries after the sixth recorded tern record and complete nothing more.
  const response = value(
    await guess(env, alice, puzzle, [t2, t3, t4, t5, t5, nonTernOn(puzzle)])
  );
  assert.deepEqual(response.results, [
    'found',
    'found',
    'found',
    'found',
    'already_found',
    'not_a_tern',
  ]);
  assert.deepEqual(response.found, [t0, t1, t2, t3, t4, t5]);
  assert.equal(response.completed?.timeMs, 12_000);
  assert.equal(response.completed?.rank, 1);

  assert.equal(await env.store.zCard(leaderboardKey(puzzle.date)), 1);
  const stats = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(stats['played'], '1');
});

void test('guessing before start or after completion changes nothing', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const early = await guess(env, alice, puzzle, [ternAt(puzzle, 0)]);
  assert.ok(!early.ok);
  assert.equal(early.status, 409);
  assert.equal(early.code, 'not_started');
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.attempt.status, 'not_started');

  await playThrough(env, alice, puzzle, 1000);
  const late = await guess(env, alice, puzzle, [ternAt(puzzle, 0)]);
  assert.ok(!late.ok);
  assert.equal(late.status, 409);
  assert.equal(late.code, 'already_completed');
  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.equal(board.totalPlayers, 1);
});

void test('completion records time, rank and the leaderboard once', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const result = await playThrough(env, alice, puzzle, 83_456);
  const response = value(result);
  const done = response.completed;
  assert.ok(done);
  assert.equal(done.timeMs, 83_456);
  assert.equal(done.rank, 1);
  assert.equal(done.totalPlayers, 1);
  assert.equal(response.found.length, 6);

  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.attempt.status, 'completed');
  if (init.attempt.status === 'completed') {
    assert.equal(init.attempt.timeMs, 83_456);
    assert.equal(init.attempt.shared, false);
    assert.equal(init.attempt.found.length, 6);
  }

  // Starting again returns the finished attempt without changing it.
  await startAttempt(env.deps, { player: alice, puzzle });
  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.equal(board.totalPlayers, 1);
  assert.equal(board.me?.timeMs, 83_456);
  assert.equal(
    (await getInit(env.deps, { player: alice, puzzle })).stats?.played,
    1
  );
});

void test('a batch that does not complete watches only the attempt key', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const { spied, watched } = spyOn(env.store);
  const deps: Deps = {
    app: TERN,
    store: spied,
    now: env.deps.now,
    reddit: env.deps.reddit,
  };
  await startAttempt(deps, { player: alice, puzzle });
  const terns = ternsOf(puzzle);

  value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: terns.slice(0, 2),
      atMs: zeros(terns.slice(0, 2)),
    })
  );
  assert.deepEqual(watched, [[attemptKey(puzzle.date, alice.id)]]);

  value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: terns.slice(2),
      atMs: zeros(terns.slice(2)),
    })
  );
  assert.equal(watched.length, 2);
  assert.deepEqual(
    watched[1]?.toSorted(),
    [
      attemptKey(puzzle.date, alice.id),
      leaderboardKey(puzzle.date),
      statsKey(alice.id),
    ].toSorted()
  );
});

void test('a stats write does not disturb a guess that does not complete', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const { spied, watched } = spyOn(env.store);
  const deps: Deps = {
    app: TERN,
    store: spied,
    now: env.deps.now,
    reddit: env.deps.reddit,
  };
  await startAttempt(deps, { player: alice, puzzle });
  env.store.onBeforeCommit(async () => {
    await env.store.hSet(statsKey(alice.id), { noise: '1' });
    await env.store.zAdd(leaderboardKey(puzzle.date), 't2_someone', 1);
  });
  const response = value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: [ternAt(puzzle, 0)],
      atMs: [0],
    })
  );
  assert.deepEqual(response.results, ['found']);
  assert.equal(watched.length, 1, 'recorded on the first try');
});

void test('a batch that turns out to complete widens its watch and retries', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 3000;
  const { spied, watched } = spyOn(env.store);
  const deps: Deps = {
    app: TERN,
    store: spied,
    now: env.deps.now,
    reddit: env.deps.reddit,
  };

  // Three terns are stored, so a batch of two is expected to leave the attempt incomplete.
  // While that transaction is being built another request records a fourth tern, so the batch
  // now completes the attempt and has to watch the stats and leaderboard too.
  await submitGuess(deps, {
    player: alice,
    puzzle,
    terns: terns.slice(0, 3),
    atMs: zeros(terns.slice(0, 3)),
  });
  watched.length = 0;
  const hook = async (): Promise<void> => {
    await env.store.hSet(attemptKey(puzzle.date, alice.id), {
      found: JSON.stringify(terns.slice(0, 4)),
    });
  };
  env.store.onBeforeCommit(hook);
  const response = value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: terns.slice(4),
      atMs: zeros(terns.slice(4)),
    })
  );
  assert.equal(response.completed?.timeMs, 3000);
  assert.ok(watched.length >= 2, 'a retry happened');
  assert.equal(watched[0]?.length, 1);
  assert.equal(watched.at(-1)?.length, 3);
  assert.equal(await env.store.zCard(leaderboardKey(puzzle.date)), 1);
});

void test('leaderboard orders players by time and reports the viewer', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await playThrough(env, alice, puzzle, 30_000);
  await playThrough(env, bob, puzzle, 20_000);
  const last = await playThrough(env, carol, puzzle, 25_000);
  assert.equal(value(last).completed?.rank, 2);

  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.deepEqual(
    board.top.map((e) => [e.rank, e.username, e.timeMs, e.isMe]),
    [
      [1, 'bob', 20_000, false],
      [2, 'carol', 25_000, false],
      [3, 'alice', 30_000, true],
    ]
  );
  assert.equal(board.me?.rank, 3);
  assert.equal(board.totalPlayers, 3);

  const anonymous = await getLeaderboard(env.deps, { player: null, puzzle });
  assert.equal(anonymous.me, null);
  assert.equal(
    anonymous.top.every((e) => !e.isMe),
    true
  );
});

void test('leaderboard shows the fastest players plus the viewer outside them', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const count = LEADERBOARD_SIZE + 2;
  for (let i = 0; i < count; i += 1) {
    const player = { id: `t2_p${i}`, name: `p${String(i).padStart(2, '0')}` };
    await playThrough(env, player, puzzle, 10_000 + i * 1000);
  }
  const board = await getLeaderboard(env.deps, {
    player: { id: `t2_p${count - 1}`, name: `p${count - 1}` },
    puzzle,
  });
  assert.equal(board.top.length, LEADERBOARD_SIZE);
  assert.equal(board.me?.rank, count);
  assert.equal(board.totalPlayers, count);
});

void test('streak extends on consecutive current puzzles and resets after a gap', async () => {
  const env = setup(1);
  await playThrough(env, alice, puzzleFor(1), 1000);
  let stats = (await getInit(env.deps, { player: alice, puzzle: puzzleFor(1) }))
    .stats;
  assert.equal(stats?.currentStreak, 1);

  await env.store.hSet(metaKey, { latestNumber: '2' });
  const second = value(await playThrough(env, alice, puzzleFor(2), 2000));
  assert.equal(second.completed?.stats.currentStreak, 2);
  assert.equal(second.completed?.stats.bestStreak, 2);

  // Puzzle 3 is skipped; puzzle 4 starts a new streak of 1.
  await env.store.hSet(metaKey, { latestNumber: '4' });
  stats = (await getInit(env.deps, { player: alice, puzzle: puzzleFor(4) }))
    .stats;
  assert.equal(stats?.currentStreak, 0);
  const fourth = value(await playThrough(env, alice, puzzleFor(4), 3000));
  assert.equal(fourth.completed?.stats.currentStreak, 1);
  assert.equal(fourth.completed?.stats.bestStreak, 2);
});

void test('completing an older puzzle does not touch the streak', async () => {
  const env = setup(3);
  await playThrough(env, alice, puzzleFor(3), 5000);
  const old = value(await playThrough(env, alice, puzzleFor(2), 4000));
  const stats = old.completed?.stats;
  assert.equal(stats?.currentStreak, 1);
  assert.equal(stats?.played, 2);
  assert.equal(stats?.bestTimeMs, 4000);
});

void test('a streak still reads as live until a whole puzzle is missed', async () => {
  const env = setup(1);
  await playThrough(env, alice, puzzleFor(1), 1000);
  await env.store.hSet(metaKey, { latestNumber: '2' });
  const next = await getInit(env.deps, { player: alice, puzzle: puzzleFor(2) });
  assert.equal(next.stats?.currentStreak, 1);
  await env.store.hSet(metaKey, { latestNumber: '3' });
  const later = await getInit(env.deps, {
    player: alice,
    puzzle: puzzleFor(3),
  });
  assert.equal(later.stats?.currentStreak, 0);
});

void test('logged-out visitors can play but nothing is stored', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const init = await getInit(env.deps, { player: null, puzzle });
  assert.equal(init.username, null);
  assert.equal(init.stats, null);
  assert.deepEqual(init.attempt, { status: 'not_started' });

  const start = await startAttempt(env.deps, { player: null, puzzle });
  assert.deepEqual(start.found, []);
  assert.deepEqual(start.board, generateBoard(TERN, puzzle.date));

  const refused = await guess(env, null, puzzle, [ternAt(puzzle, 0)]);
  assert.ok(!refused.ok);
  assert.equal(refused.status, 401);
  assert.equal(refused.code, 'unauthorized');
  assert.equal(
    (await getLeaderboard(env.deps, { player: null, puzzle })).totalPlayers,
    0
  );

  const share = await shareTime(env.deps, {
    player: null,
    puzzle,
    message: null,
    preview: '',
    postComment: () => Promise.resolve(),
  });
  assert.ok(!share.ok);
  assert.equal(share.status, 401);
  assert.equal(share.code, 'unauthorized');
});

void test('two simultaneous final guesses complete the attempt once', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 9000;
  value(await guess(env, alice, puzzle, terns.slice(0, 5)));

  const last = ternAt(puzzle, 5);
  const [one, two] = await Promise.all([
    guess(env, alice, puzzle, [last]),
    guess(env, alice, puzzle, [last]),
  ]);
  const first = value(one);
  const second = value(two);
  // Whichever request lost the race is answered from the stored result.
  assert.equal(first.completed?.timeMs, 9000);
  assert.equal(second.completed?.timeMs, 9000);
  assert.equal(first.completed?.rank, 1);
  assert.equal(second.completed?.rank, 1);

  const entries = await env.store.zLowest(leaderboardKey(puzzle.date), 10);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.member, alice.id);
  assert.equal(await env.store.zCard(leaderboardKey(puzzle.date)), 1);
  const stats = await env.store.hGetAll(statsKey(alice.id));
  assert.equal(stats['played'], '1');
  assert.equal(stats['streak'], '1');
  assert.equal(stats['bestTimeMs'], '9000');
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.stats?.played, 1);
});

void test('a write to the attempt between read and commit forces a retry', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  const { spied, watched } = spyOn(env.store);
  const deps: Deps = {
    app: TERN,
    store: spied,
    now: env.deps.now,
    reddit: env.deps.reddit,
  };
  // An unrelated write to the attempt invalidates the first transaction without recording the
  // tern, so the guess has to run again.
  env.store.onBeforeCommit(async () => {
    await env.store.hSet(attemptKey(puzzle.date, alice.id), { noise: '1' });
  });
  const result = value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: [ternAt(puzzle, 0)],
      atMs: [0],
    })
  );
  assert.deepEqual(result.results, ['found']);
  assert.equal(result.found.length, 1);
  assert.equal(watched.length, 2, 'the transaction ran twice');
});

void test('the same tern recorded by another request in between is answered from stored state', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const first = ternAt(puzzle, 0);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.store.onBeforeCommit(async () => {
    await guess(env, alice, puzzle, [first]);
  });
  const result = value(await guess(env, alice, puzzle, [first]));
  assert.deepEqual(result.results, ['found']);
  assert.equal(result.found.length, 1);
});

void test('players with the same time rank by who finished first', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  // Ordering by user id would put alice first; finishing order must win.
  await playThrough(env, carol, puzzle, 20_000);
  await playThrough(env, bob, puzzle, 20_000);
  const last = value(await playThrough(env, alice, puzzle, 20_000));
  assert.equal(last.completed?.rank, 3);
  assert.equal(last.completed?.timeMs, 20_000);

  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.deepEqual(
    board.top.map((e) => [e.rank, e.username, e.timeMs]),
    [
      [1, 'carol', 20_000],
      [2, 'bob', 20_000],
      [3, 'alice', 20_000],
    ]
  );
  assert.equal(board.me?.rank, 3);
  assert.equal(board.me?.timeMs, 20_000);
});

void test('the tie-break holds for the longest time behind many earlier finishers', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const longMs = MAX_TIME_MS;
  const earlier = 300;
  for (let i = 0; i < earlier; i += 1) {
    await env.store.zAdd(
      leaderboardKey(puzzle.date),
      `t2_fill${i}`,
      leaderboardScore(longMs, i)
    );
    await env.store.hSet(namesKey, { [`t2_fill${i}`]: `fill${i}` });
  }
  const first = value(await playThrough(env, carol, puzzle, longMs));
  const second = value(await playThrough(env, bob, puzzle, longMs));
  assert.equal(first.completed?.timeMs, longMs);
  assert.equal(first.completed?.rank, earlier + 1);
  assert.equal(second.completed?.timeMs, longMs);
  assert.equal(second.completed?.rank, earlier + 2);

  const board = await getLeaderboard(env.deps, { player: bob, puzzle });
  assert.equal(board.me?.rank, earlier + 2);
  assert.equal(board.me?.timeMs, longMs);
  assert.equal(board.top.length, LEADERBOARD_SIZE);
  assert.equal(
    board.top.every((entry) => entry.timeMs === longMs),
    true
  );
  assert.equal(board.top[0]?.username, 'fill0');
});

void test('leaderboard shows [deleted] for an id with no stored name', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await playThrough(env, alice, puzzle, 1000);
  await playThrough(env, bob, puzzle, 2000);
  await env.store.hDel(namesKey, [bob.id]);
  const board = await getLeaderboard(env.deps, { player: null, puzzle });
  assert.deepEqual(
    board.top.map((e) => e.username),
    ['alice', '[deleted]']
  );
});

void test('a commit reported as failed that landed is answered from stored state', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  const store: MemoryStore = {
    ...env.store,
    transact: async (watchKeys, build) => {
      await env.store.transact(watchKeys, build);
      return false;
    },
  };
  const deps: Deps = {
    app: TERN,
    store,
    now: env.deps.now,
    reddit: env.deps.reddit,
  };
  await startAttempt(deps, { player: alice, puzzle });
  env.clock.now += 4000;

  const early = value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: terns.slice(0, 2),
      atMs: zeros(terns.slice(0, 2)),
    })
  );
  assert.deepEqual(early.results, ['found', 'found']);
  assert.equal(early.found.length, 2);
  assert.equal(early.completed, null);

  const last = value(
    await submitGuess(deps, {
      player: alice,
      puzzle,
      terns: terns.slice(2),
      atMs: zeros(terns.slice(2)),
    })
  );
  assert.deepEqual(last.results, ['found', 'found', 'found', 'found']);
  assert.equal(last.found.length, 6);
  assert.equal(last.completed?.timeMs, 4000);
  assert.equal(last.completed?.rank, 1);
  const board = await getLeaderboard(deps, { player: alice, puzzle });
  assert.equal(board.totalPlayers, 1);
  const init = await getInit(deps, { player: alice, puzzle });
  assert.equal(init.stats?.played, 1);
});

void test('a guess that keeps conflicting returns a retry error and changes nothing', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  // Every attempt is invalidated by a write to the watched attempt key.
  const interfere = (): void => {
    env.store.onBeforeCommit(async () => {
      await env.store.hSet(attemptKey(puzzle.date, alice.id), { noise: '1' });
      interfere();
    });
  };
  interfere();
  const result = await guess(env, alice, puzzle, [ternAt(puzzle, 0)]);
  assert.ok(!result.ok);
  assert.equal(result.status, 503);
  assert.equal(result.code, 'retry');
  env.store.onBeforeCommit(null);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(
    init.attempt.status === 'in_progress' && init.attempt.found.length,
    0
  );
});

void test('deleteUserData removes one user everywhere and leaves others', async () => {
  const env = setup();
  await env.store.hSet(datesKey, {
    '2': puzzleFor(2).date,
    '3': puzzleFor(3).date,
  });
  await playThrough(env, alice, puzzleFor(2), 1000);
  await playThrough(env, alice, puzzleFor(3), 1000);
  await playThrough(env, bob, puzzleFor(3), 2000);

  await deleteUserData(env.deps, alice.id);

  for (const number of [2, 3]) {
    const { date } = puzzleFor(number);
    assert.equal(
      await env.store.zScore(leaderboardKey(date), alice.id),
      undefined
    );
    assert.deepEqual(await env.store.hGetAll(attemptKey(date, alice.id)), {});
  }
  assert.deepEqual(await env.store.hGetAll(statsKey(alice.id)), {});
  assert.equal(await env.store.hGet(namesKey, alice.id), undefined);
  assert.equal(await env.store.zCard(doneKey(alice.id)), 0);
  assert.equal(await env.store.zCard(doneKey(bob.id)), 1);

  const board = await getLeaderboard(env.deps, {
    player: null,
    puzzle: puzzleFor(3),
  });
  assert.deepEqual(
    board.top.map((e) => e.username),
    ['[deleted]', 'bob']
  );
  const bobInit = await getInit(env.deps, {
    player: bob,
    puzzle: puzzleFor(3),
  });
  assert.equal(bobInit.stats?.played, 1);
});

/** The split times of the player's in-progress attempt, from init. */
const splitsOf = async (
  env: Env,
  player: Player,
  puzzle: PuzzleRef
): Promise<(number | null)[]> => {
  const { attempt } = await getInit(env.deps, { player, puzzle });
  assert.ok(attempt.status !== 'not_started');
  return attempt.foundAtMs;
};

void test('a split is the client reading, rounded, between the previous split and the server elapsed time', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 20_000;

  const first = value(
    await guess(env, alice, puzzle, terns.slice(0, 2), [4_200.6, 9_000])
  );
  assert.deepEqual(first.foundAtMs, [4_201, 9_000]);
  assert.deepEqual(await splitsOf(env, alice, puzzle), [4_201, 9_000]);
});

void test('a reading below the previous split is raised to it', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 20_000;

  value(await guess(env, alice, puzzle, terns.slice(0, 1), [8_000]));
  const response = value(
    await guess(env, alice, puzzle, terns.slice(1, 3), [3_000, 10_000])
  );
  assert.deepEqual(response.foundAtMs, [8_000, 8_000, 10_000]);
});

void test('a reading above the server elapsed time is lowered to it', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 5_000;

  const response = value(
    await guess(env, alice, puzzle, terns.slice(0, 2), [60_000, 1e12])
  );
  assert.deepEqual(response.foundAtMs, [5_000, 5_000]);
});

void test('non-integer and negative readings are rounded and clamped', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 10_000;

  const negative = value(
    await guess(env, alice, puzzle, terns.slice(0, 2), [-500, 2_500.5])
  );
  assert.deepEqual(negative.foundAtMs, [0, 2_501]);
  const fractional = value(
    await guess(env, alice, puzzle, terns.slice(2, 3), [2_999.4])
  );
  assert.deepEqual(fractional.foundAtMs, [0, 2_501, 2_999]);
});

void test('mismatched terns and readings are a 400 and change nothing', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  for (const atMs of [[], [1], [1, 2, 3]]) {
    const result = await guess(env, alice, puzzle, terns.slice(0, 2), atMs);
    assert.ok(!result.ok);
    assert.equal(result.status, 400);
    assert.equal(result.code, 'bad_request');
  }
  assert.deepEqual(await splitsOf(env, alice, puzzle), []);
});

void test('the last split is exactly the ranked time, whatever the client says', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 12_345;

  value(await guess(env, alice, puzzle, terns.slice(0, 5), [1, 2, 3, 4, 5]));
  const response = value(await guess(env, alice, puzzle, terns.slice(5), [99]));
  assert.equal(response.completed?.timeMs, 12_345);
  assert.deepEqual(response.foundAtMs, [1, 2, 3, 4, 5, 12_345]);

  const { attempt } = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(attempt.status === 'completed');
  assert.deepEqual(attempt.foundAtMs, [1, 2, 3, 4, 5, 12_345]);
  assert.equal(attempt.foundAtMs.at(-1), attempt.timeMs);
});

void test('a whole board in one batch gets sanitised splits ending at the time', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 30_000;
  const response = value(
    await guess(
      env,
      alice,
      puzzle,
      ternsOf(puzzle),
      [9_000, 5_000, 12_000, 50_000, 20_000, 25_000]
    )
  );
  assert.deepEqual(
    response.foundAtMs,
    [9_000, 9_000, 12_000, 30_000, 30_000, 30_000]
  );
});

void test('an attempt stored without splits reads back as nulls of the right length', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await env.store.hSet(attemptKey(puzzle.date, alice.id), {
    startedAt: String(env.clock.now - 5_000),
    found: JSON.stringify(terns.slice(0, 2)),
  });
  assert.deepEqual(await splitsOf(env, alice, puzzle), [null, null]);
  const start = await startAttempt(env.deps, { player: alice, puzzle });
  assert.deepEqual(start.foundAtMs, [null, null]);

  // A new tern gets a split even though the earlier ones have none.
  const response = value(
    await guess(env, alice, puzzle, terns.slice(2, 3), [4_000])
  );
  assert.deepEqual(response.foundAtMs, [null, null, 4_000]);

  // Damaged or short stored splits are padded with nulls.
  await env.store.hSet(attemptKey(puzzle.date, alice.id), {
    foundAtMs: '[1000,"x"]',
  });
  assert.deepEqual(await splitsOf(env, alice, puzzle), [1000, null, null]);
  await env.store.hSet(attemptKey(puzzle.date, alice.id), {
    foundAtMs: 'not json',
  });
  assert.deepEqual(await splitsOf(env, alice, puzzle), [null, null, null]);
});

void test('a resent tern keeps its first split', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const terns = ternsOf(puzzle);
  await startAttempt(env.deps, { player: alice, puzzle });
  env.clock.now += 30_000;

  value(await guess(env, alice, puzzle, terns.slice(0, 1), [7_000]));
  const again = value(
    await guess(env, alice, puzzle, terns.slice(0, 2), [20_000, 22_000])
  );
  assert.deepEqual(again.results, ['already_found', 'found']);
  assert.deepEqual(again.foundAtMs, [7_000, 22_000]);
  const same = value(
    await guess(env, alice, puzzle, terns.slice(0, 2), [1, 2])
  );
  assert.deepEqual(same.foundAtMs, [7_000, 22_000]);
});

void test('a logged-out start carries no splits and a logged-out guess stores nothing', async () => {
  const env = setup();
  const puzzle = puzzleFor(3);
  const start = await startAttempt(env.deps, { player: null, puzzle });
  assert.deepEqual(start.foundAtMs, []);
  const result = await guess(
    env,
    null,
    puzzle,
    ternsOf(puzzle).slice(0, 1),
    [5]
  );
  assert.ok(!result.ok);
  assert.equal(result.status, 401);
});
