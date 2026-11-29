// The results-screen features that belong to a finished attempt: sharing, standing, flair, the
// personal best and the next puzzle time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareCommentText } from '../../shared/format.ts';
import { getInit, getLeaderboard, shareTime, submitGuess } from './game.ts';
import { attemptKey, joinedKey } from './keys.ts';
import { joinSubreddit } from './social.ts';
import {
  alice,
  bob,
  carol,
  finishPuzzle,
  playerNamed,
  puzzleFor,
  setupEnv,
  ternsOf,
} from './testEnv.ts';
import { TERN } from '../../shared/apps.ts';

void test('share text is built from the stored attempt and the field', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  // Splits 5 s, 10 s, 15 s, 20 s, 25 s, then the final time 83.456 s.
  await finishPuzzle(
    env,
    alice,
    puzzle,
    83_456,
    [5000, 10_000, 15_000, 20_000, 25_000, 0]
  );
  const text = shareCommentText(TERN, {
    puzzleNumber: 3,
    timeMs: 83_456,
    rank: 1,
    totalPlayers: 1,
    percentile: null,
    splits: [5000, 10_000, 15_000, 20_000, 25_000, 83_456],
    message: null,
  });
  assert.equal(text, 'Tern #3 · 1:23.4\n\n🟩🟩🟩🟩🟩🟥');
  const result = await shareTime(env.deps, {
    player: alice,
    puzzle,
    message: null,
    preview: text,
    postComment: env.user.actions.postComment,
  });
  assert.ok(result.ok);
  assert.deepEqual(env.user.replies, [{ text, parentCommentId: 't1_sticky' }]);
});

void test('a stale preview posts nothing and returns the new text, then the retry posts it', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  await finishPuzzle(env, alice, puzzle, 50_000);
  const shown = 'Tern #3 · 0:50.0\n\n🟩🟩🟩🟩🟩🟥';
  // Bob finishes faster in between: alice is now second of two.
  await finishPuzzle(env, bob, puzzle, 10_000);

  const first = await shareTime(env.deps, {
    player: alice,
    puzzle,
    message: 'Nice',
    preview: `${shown}\n\nNice`,
    postComment: env.user.actions.postComment,
  });
  assert.ok(!first.ok);
  assert.equal(first.status, 409);
  assert.equal(first.code, 'share_changed');
  assert.ok(first.detail !== undefined);
  assert.match(first.detail, /Rank #2 of 2/);
  assert.ok(first.detail.endsWith('\n\nNice'));
  assert.deepEqual(env.user.replies, []);
  // Nothing was claimed, so the player can still share.
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(
    init.attempt.status === 'completed' && init.attempt.shared,
    false
  );

  const second = await shareTime(env.deps, {
    player: alice,
    puzzle,
    message: 'Nice',
    preview: first.detail,
    postComment: env.user.actions.postComment,
  });
  assert.ok(second.ok);
  assert.deepEqual(env.user.replies, [
    { text: first.detail, parentCommentId: 't1_sticky' },
  ]);
});

void test('the message is cleaned before it is compared and posted', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  await finishPuzzle(env, alice, puzzle, 50_000);
  const base = 'Tern #3 · 0:50.0\n\n🟩🟩🟩🟩🟩🟥';
  const result = await shareTime(env.deps, {
    player: alice,
    puzzle,
    message: '# hello\nu/spez',
    preview: `${base}\n\nhello spez`,
    postComment: env.user.actions.postComment,
  });
  assert.ok(result.ok);
  assert.equal(env.user.replies[0]?.text, `${base}\n\nhello spez`);
});

void test('sharing still posts once, needs the sticky comment and releases on failure', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  await finishPuzzle(env, alice, puzzle, 50_000);
  const preview = 'Tern #3 · 0:50.0\n\n🟩🟩🟩🟩🟩🟥';
  const share = () =>
    shareTime(env.deps, {
      player: alice,
      puzzle,
      message: null,
      preview,
      postComment: env.user.actions.postComment,
    });
  env.user.failing.reply = true;
  const failed = await share();
  assert.ok(!failed.ok);
  assert.equal(failed.code, 'share_unavailable');
  env.user.failing.reply = false;
  assert.ok((await share()).ok);
  const twice = await share();
  assert.ok(!twice.ok);
  assert.equal(twice.code, 'already_shared');
  assert.equal(env.user.replies.length, 1);
});

void test('standing is null below five finishers and appears at five', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  const names = ['p1', 'p2', 'p3', 'p4', 'p5'].map(playerNamed);
  for (const [index, player] of names.entries()) {
    await finishPuzzle(env, player, puzzle, 20_000 + index * 10_000);
    const board = await getLeaderboard(env.deps, { player, puzzle });
    const finishers = index + 1;
    if (finishers < 5) {
      assert.deepEqual(board.standing, { percentile: null, histogram: null });
    } else {
      assert.ok(board.standing.histogram);
    }
  }
  const fastest = names[0];
  const slowest = names[4];
  assert.ok(fastest && slowest);
  const top = await getLeaderboard(env.deps, { player: fastest, puzzle });
  assert.equal(top.standing.percentile, 100);
  assert.equal(top.standing.histogram?.mine, 0);
  const bottom = await getLeaderboard(env.deps, { player: slowest, puzzle });
  assert.equal(bottom.standing.percentile, 0);
  // A viewer who has not finished (and a logged-out one) sees the histogram without a mark.
  for (const viewer of [carol, null]) {
    const board = await getLeaderboard(env.deps, { player: viewer, puzzle });
    assert.equal(board.standing.percentile, null);
    assert.equal(board.standing.histogram?.mine, null);
    assert.equal(
      board.standing.histogram?.counts.reduce((sum, n) => sum + n, 0),
      5
    );
  }
});

void test('the percentile is also on the completion and on init, as of now', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  for (const [index, name] of ['p1', 'p2', 'p3', 'p4'].entries()) {
    await finishPuzzle(env, playerNamed(name), puzzle, 40_000 + index * 5000);
  }
  // alice finishes fifth and fastest: she beat all four others.
  const completion = await finishPuzzle(env, alice, puzzle, 10_000);
  assert.equal(completion.percentile, 100);
  assert.equal(completion.rank, 1);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(init.attempt.status === 'completed');
  assert.equal(init.attempt.percentile, 100);

  // A sixth, faster finisher lowers alice's percentile to 4 of 5 beaten.
  await finishPuzzle(env, bob, puzzle, 5000);
  const later = await getInit(env.deps, { player: alice, puzzle });
  assert.ok(later.attempt.status === 'completed');
  assert.equal(later.attempt.percentile, 80);
  assert.equal(later.attempt.rank, 2);
});

void test('percentile is null with four finishers on the completion', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  for (const name of ['p1', 'p2', 'p3']) {
    await finishPuzzle(env, playerNamed(name), puzzle, 30_000);
  }
  const completion = await finishPuzzle(env, alice, puzzle, 10_000);
  assert.equal(completion.percentile, null);
});

void test('ties do not count as beaten in the percentile', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  for (const name of ['p1', 'p2', 'p3', 'p4']) {
    await finishPuzzle(env, playerNamed(name), puzzle, 30_000);
  }
  const completion = await finishPuzzle(env, alice, puzzle, 30_000);
  assert.equal(completion.percentile, 0);
  assert.equal(completion.rank, 5);
});

void test('the played flair is set to the games-played count after each completion', async () => {
  const env = await setupEnv();
  await finishPuzzle(env, alice, puzzleFor(3), 10_000);
  await finishPuzzle(env, alice, puzzleFor(2), 10_000);
  await finishPuzzle(env, bob, puzzleFor(3), 10_000);
  assert.deepEqual(env.app.flairs, [
    { username: 'alice', played: 1 },
    { username: 'alice', played: 2 },
    { username: 'bob', played: 1 },
  ]);
});

void test('a failing flair call never fails the completion', async () => {
  const env = await setupEnv();
  env.app.failing.flair = true;
  const completion = await finishPuzzle(env, alice, puzzleFor(3), 10_000);
  assert.equal(completion.stats.played, 1);
  const init = await getInit(env.deps, { player: alice, puzzle: puzzleFor(3) });
  assert.equal(init.attempt.status, 'completed');
});

void test('flair is not set while the attempt is unfinished', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  const [first] = ternsOf(puzzle);
  assert.ok(first);
  await finishPuzzle(env, bob, puzzle, 1000);
  env.app.flairs.length = 0;
  const { startAttempt } = await import('./game.ts');
  await startAttempt(env.deps, { player: alice, puzzle });
  await submitGuess(env.deps, {
    player: alice,
    puzzle,
    terns: [first],
    atMs: [0],
  });
  assert.deepEqual(env.app.flairs, []);
});

void test('newBest: the first completion counts, later ones only when faster', async () => {
  const env = await setupEnv(5);
  const first = await finishPuzzle(env, alice, puzzleFor(5), 60_000);
  assert.equal(first.newBest, true);
  const slower = await finishPuzzle(env, alice, puzzleFor(4), 70_000);
  assert.equal(slower.newBest, false);
  const equal = await finishPuzzle(env, alice, puzzleFor(3), 60_000);
  assert.equal(equal.newBest, false);
  const faster = await finishPuzzle(env, alice, puzzleFor(2), 50_000);
  assert.equal(faster.newBest, true);
});

void test('newBest is stored with the attempt and stays the same on a revisit', async () => {
  const env = await setupEnv(5);
  await finishPuzzle(env, alice, puzzleFor(5), 60_000);
  await finishPuzzle(env, alice, puzzleFor(4), 40_000);
  await finishPuzzle(env, alice, puzzleFor(3), 90_000);
  const flags: boolean[] = [];
  for (const number of [5, 4, 3]) {
    const init = await getInit(env.deps, {
      player: alice,
      puzzle: puzzleFor(number),
    });
    assert.ok(init.attempt.status === 'completed');
    flags.push(init.attempt.newBest);
  }
  // Puzzle 5 was the first ever (a best at the time), 4 beat it, 3 did not.
  assert.deepEqual(flags, [true, true, false]);
  assert.equal(
    await env.store.hGet(attemptKey(puzzleFor(5).date, alice.id), 'newBest'),
    '1'
  );
  // An attempt stored before the flag existed reads as false.
  await env.store.hDel(attemptKey(puzzleFor(5).date, alice.id), ['newBest']);
  const old = await getInit(env.deps, { player: alice, puzzle: puzzleFor(5) });
  assert.ok(old.attempt.status === 'completed');
  assert.equal(old.attempt.newBest, false);
});

void test('init carries the server time and the next 10:00 UTC rollover', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  env.clock.now = Date.UTC(2026, 10, 20, 9, 59, 59, 999);
  const before = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(before.serverNow, env.clock.now);
  assert.equal(before.nextPuzzleAt, Date.UTC(2026, 10, 20, 10));
  env.clock.now = Date.UTC(2026, 10, 20, 10);
  const at = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(at.nextPuzzleAt, Date.UTC(2026, 10, 21, 10));
  const loggedOut = await getInit(env.deps, { player: null, puzzle });
  assert.equal(loggedOut.serverNow, env.clock.now);
  assert.equal(loggedOut.nextPuzzleAt, Date.UTC(2026, 10, 21, 10));
});

void test('join subscribes once, remembers it and is idempotent', async () => {
  const env = await setupEnv();
  const puzzle = puzzleFor(3);
  assert.equal(
    (await getInit(env.deps, { player: alice, puzzle })).joined,
    false
  );
  const first = await joinSubreddit(env.deps, {
    player: alice,
    subscribe: env.user.actions.subscribe,
  });
  assert.ok(first.ok);
  assert.equal(
    (await getInit(env.deps, { player: alice, puzzle })).joined,
    true
  );
  const second = await joinSubreddit(env.deps, {
    player: alice,
    subscribe: env.user.actions.subscribe,
  });
  assert.ok(second.ok);
  assert.equal(env.user.subscribed.count, 1);
  assert.equal(await env.store.hGet(joinedKey, alice.id), '1');
  assert.equal(
    (await getInit(env.deps, { player: bob, puzzle })).joined,
    false
  );
});

void test('join is refused when logged out and does nothing when Reddit fails', async () => {
  const env = await setupEnv();
  const loggedOut = await joinSubreddit(env.deps, {
    player: null,
    subscribe: env.user.actions.subscribe,
  });
  assert.ok(!loggedOut.ok);
  assert.equal(loggedOut.status, 401);
  assert.equal(loggedOut.code, 'unauthorized');
  assert.equal(
    (await getInit(env.deps, { player: null, puzzle: puzzleFor(3) })).joined,
    false
  );

  env.user.failing.subscribe = true;
  const failed = await joinSubreddit(env.deps, {
    player: alice,
    subscribe: env.user.actions.subscribe,
  });
  assert.ok(!failed.ok);
  assert.equal(failed.status, 503);
  assert.equal(failed.code, 'retry');
  assert.equal(await env.store.hGet(joinedKey, alice.id), undefined);
});
