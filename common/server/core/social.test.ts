// Challenge a friend: every rule, the stored records and the app's replies.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Failure, Result } from './types.ts';
import { challengeCommentText } from '../../shared/format.ts';
import { resetAttempt } from './admin.ts';
import { settleIncoming } from './challenges.ts';
import { getInit, startAttempt } from './game.ts';
import { sendChallenge } from './social.ts';
import type { ChallengeResponse } from '../../shared/api.ts';
import type { Player, PuzzleRef } from './types.ts';
import {
  alice,
  bob,
  carol,
  finishPuzzle,
  playerNamed,
  puzzleFor,
  setupEnv,
} from './testEnv.ts';
import type { TestEnv } from './testEnv.ts';
import { TERN } from '../../shared/apps.ts';

const puzzle = puzzleFor(3);

const textFor = (
  friend: string,
  timeMs: number,
  message: string | null = null
): string =>
  challengeCommentText(TERN, { friend, puzzleNumber: 3, timeMs, message });

/** Sends a challenge with the text the server will build, unless a preview is given. */
const challenge = (
  env: TestEnv,
  player: Player | null,
  username: string,
  options: {
    timeMs?: number;
    message?: string | null;
    preview?: string;
    on?: PuzzleRef;
    /** False to send the challenge without having been warned; the default is true. */
    confirmed?: boolean;
  } = {}
): Promise<Result<ChallengeResponse>> => {
  const friend = username.replace(/^\/?u\//i, '');
  return sendChallenge(env.deps, {
    player,
    puzzle: options.on ?? puzzle,
    postId: 't3_post',
    username,
    message: options.message ?? null,
    preview:
      options.preview ??
      challengeCommentText(TERN, {
        friend,
        puzzleNumber: (options.on ?? puzzle).number,
        timeMs: options.timeMs ?? 30_000,
        message: options.message ?? null,
      }),
    confirmed: options.confirmed ?? true,
    postTopLevelComment: env.user.actions.postTopLevelComment,
  });
};

const failure = (result: Result<unknown>): Failure => {
  assert.ok(!result.ok, 'expected a failure');
  return result;
};

const ok = (result: Result<ChallengeResponse>): ChallengeResponse => {
  assert.ok(result.ok, result.ok ? '' : `${result.code}: ${result.message}`);
  return result.value;
};

/** alice finishes in 30 s, ready to challenge. */
const withAlice = async (): Promise<TestEnv> => {
  const env = await setupEnv();
  await finishPuzzle(env, alice, puzzle, 30_000);
  return env;
};

void test('a challenge posts a top-level comment as the player and is stored', async () => {
  const env = await withAlice();
  const result = ok(await challenge(env, alice, 'bob'));
  assert.deepEqual(result, {
    status: 'ok',
    challenges: [
      {
        username: 'bob',
        result: 'pending',
        theirTimeMs: null,
        avatarUrl: null,
      },
    ],
    challengesLeft: 2,
  });
  assert.deepEqual(env.user.topLevel, [
    {
      postId: 't3_post',
      text: 'u/bob, I found all six terns in 0:30.0 on Tern #3. Can you beat it?',
      id: 't1_top1',
    },
  ]);
  assert.deepEqual(env.user.replies, []);

  const mine = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(mine.challenges, [
    { username: 'bob', result: 'pending', theirTimeMs: null, avatarUrl: null },
  ]);
  assert.equal(mine.challengesLeft, 2);
  assert.deepEqual(mine.challengedBy, []);
});

void test('the challenged player sees who called them out, whatever the case', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'u/Bob'));
  const init = await getInit(env.deps, { player: bob, puzzle });
  assert.deepEqual(init.challengedBy, [
    { username: 'alice', timeMs: 30_000, avatarUrl: null },
  ]);
  // Challenges are per puzzle.
  const other = await getInit(env.deps, { player: bob, puzzle: puzzleFor(2) });
  assert.deepEqual(other.challengedBy, []);
  const stranger = await getInit(env.deps, { player: carol, puzzle });
  assert.deepEqual(stranger.challengedBy, []);
  const loggedOut = await getInit(env.deps, { player: null, puzzle });
  assert.deepEqual(loggedOut.challengedBy, []);
  assert.deepEqual(loggedOut.challenges, []);
  assert.equal(loggedOut.challengesLeft, 0);
});

void test('a leading u/ or /u/ is accepted and stripped', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, '/u/bob'));
  assert.ok(env.user.topLevel[0]?.text.startsWith('u/bob,'));
  const again = failure(await challenge(env, alice, 'u/BOB'));
  assert.equal(again.code, 'already_challenged');
});

void test('the message is cleaned and added as its own line', async () => {
  const env = await withAlice();
  ok(
    await challenge(env, alice, 'bob', {
      message: '# bet you  cannot\nu/carol',
      preview: `${textFor('bob', 30_000)}\n\nbet you cannot carol`,
    })
  );
  assert.equal(
    env.user.topLevel[0]?.text,
    'u/bob, I found all six terns in 0:30.0 on Tern #3. Can you beat it?\n\nbet you cannot carol'
  );
});

void test('rules: logged out, not finished, bad name, yourself', async () => {
  const env = await setupEnv();
  assert.equal(failure(await challenge(env, null, 'bob')).code, 'unauthorized');
  assert.equal(failure(await challenge(env, null, 'bob')).status, 401);

  const notYet = failure(await challenge(env, alice, 'bob'));
  assert.equal(notYet.status, 409);
  assert.equal(notYet.code, 'not_started');
  await startAttempt(env.deps, { player: alice, puzzle });
  assert.equal(failure(await challenge(env, alice, 'bob')).code, 'not_started');

  await finishPuzzle(env, carol, puzzle, 20_000);
  for (const bad of ['', 'ab', 'has space', 'a'.repeat(21), 'r/bob', 'bo.b']) {
    const result = failure(await challenge(env, carol, bad, { preview: '' }));
    assert.equal(result.status, 400, bad);
    assert.equal(result.code, 'bad_request', bad);
  }
  for (const self of ['carol', 'Carol', 'u/CAROL', '/u/carol']) {
    const result = failure(await challenge(env, carol, self, { preview: '' }));
    assert.equal(result.status, 400, self);
    assert.equal(result.code, 'bad_request', self);
  }
  assert.deepEqual(env.user.topLevel, []);
});

void test('an unknown user is a 400 unknown_user and posts nothing', async () => {
  const env = await withAlice();
  env.app.missingUsers.add('ghost');
  const result = failure(await challenge(env, alice, 'Ghost'));
  assert.equal(result.status, 400);
  assert.equal(result.code, 'unknown_user');
  assert.deepEqual(env.user.topLevel, []);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challengesLeft, 3);
});

void test('a failing user lookup is a retryable 503 and changes nothing', async () => {
  const env = await withAlice();
  env.app.failing.userExists = true;
  const result = failure(await challenge(env, alice, 'bob'));
  assert.equal(result.status, 503);
  assert.equal(result.code, 'retry');
  assert.deepEqual(env.user.topLevel, []);
  env.app.failing.userExists = false;
  ok(await challenge(env, alice, 'bob'));
});

void test('a stale preview posts nothing and returns the new text', async () => {
  const env = await withAlice();
  const result = failure(
    await challenge(env, alice, 'bob', { preview: 'u/bob, old text' })
  );
  assert.equal(result.status, 409);
  assert.equal(result.code, 'share_changed');
  assert.equal(result.detail, textFor('bob', 30_000));
  assert.deepEqual(env.user.topLevel, []);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(init.challenges, []);
  assert.equal(init.challengesLeft, 3);
  // The retry with the new text goes through.
  ok(await challenge(env, alice, 'bob', { preview: result.detail }));
  assert.equal(env.user.topLevel.length, 1);
});

void test('at most three challenges per player per puzzle', async () => {
  const env = await withAlice();
  for (const name of ['bob', 'carol', 'dave'])
    ok(await challenge(env, alice, name));
  const fourth = failure(await challenge(env, alice, 'erin'));
  assert.equal(fourth.status, 409);
  assert.equal(fourth.code, 'challenge_limit');
  assert.equal(env.user.topLevel.length, 3);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challengesLeft, 0);
  assert.equal(init.challenges.length, 3);

  // The limit is per puzzle: alice's other puzzle has its own three.
  await finishPuzzle(env, alice, puzzleFor(2), 30_000);
  ok(await challenge(env, alice, 'erin', { on: puzzleFor(2) }));
});

void test('the same user cannot be challenged twice on one puzzle', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  const again = failure(await challenge(env, alice, 'Bob'));
  assert.equal(again.status, 409);
  assert.equal(again.code, 'already_challenged');
  assert.equal(env.user.topLevel.length, 1);
  // But another player may challenge the same user.
  await finishPuzzle(env, carol, puzzle, 25_000);
  ok(await challenge(env, carol, 'bob', { timeMs: 25_000 }));
});

void test('a comment Reddit refuses is a 409 share_unavailable and releases the challenge', async () => {
  const env = await withAlice();
  env.user.failing.topLevel = true;
  const failed = failure(await challenge(env, alice, 'bob'));
  assert.equal(failed.status, 409);
  assert.equal(failed.code, 'share_unavailable');
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(init.challenges, []);
  assert.equal(init.challengesLeft, 3);
  env.user.failing.topLevel = false;
  ok(await challenge(env, alice, 'bob'));
});

void test('the challenged player finishing faster: the app replies and the challenger lost', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  env.app.flairs.length = 0;
  await finishPuzzle(env, bob, puzzle, 20_000);

  assert.deepEqual(env.app.replies, [
    {
      parentCommentId: 't1_top1',
      text: "u/bob finished in 0:20.0 and beat u/alice's 0:30.0.",
    },
  ]);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(init.challenges, [
    { username: 'bob', result: 'lost', theirTimeMs: 20_000, avatarUrl: null },
  ]);
  // The incoming list stays after the result.
  const theirs = await getInit(env.deps, { player: bob, puzzle });
  assert.deepEqual(theirs.challengedBy, [
    { username: 'alice', timeMs: 30_000, avatarUrl: null },
  ]);
  // The flair is still set alongside.
  assert.deepEqual(env.app.flairs, [{ username: 'bob', played: 1 }]);
});

void test('the challenged player finishing slower: the challenger won', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  await finishPuzzle(env, bob, puzzle, 100_000);
  assert.deepEqual(env.app.replies, [
    {
      parentCommentId: 't1_top1',
      text: "u/bob finished in 1:40.0. u/alice's 0:30.0 stands.",
    },
  ]);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(init.challenges, [
    { username: 'bob', result: 'won', theirTimeMs: 100_000, avatarUrl: null },
  ]);
});

void test('equal times tie', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  await finishPuzzle(env, bob, puzzle, 30_000);
  assert.deepEqual(env.app.replies, [
    {
      parentCommentId: 't1_top1',
      text: "u/bob finished in 0:30.0, tying u/alice's 0:30.0.",
    },
  ]);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challenges[0]?.result, 'tied');
});

void test('a challenge to someone who already finished is settled and answered at once', async () => {
  const env = await withAlice();
  await finishPuzzle(env, bob, puzzle, 20_000);
  env.app.replies.length = 0;
  const result = ok(await challenge(env, alice, 'BOB'));
  assert.deepEqual(result.challenges, [
    { username: 'BOB', result: 'lost', theirTimeMs: 20_000, avatarUrl: null },
  ]);
  assert.deepEqual(env.app.replies, [
    {
      parentCommentId: 't1_top1',
      text: "u/bob finished in 0:20.0 and beat u/alice's 0:30.0.",
    },
  ]);
});

void test('a challenge to someone who already finished is posted only once confirmed', async () => {
  const env = await withAlice();
  await finishPuzzle(env, bob, puzzle, 20_000);
  const warned = failure(
    await challenge(env, alice, 'Bob', { confirmed: false })
  );
  assert.equal(warned.status, 409);
  assert.equal(warned.code, 'already_finished');
  assert.equal(warned.detail, '20000');
  assert.match(warned.message, /u\/Bob already finished/);
  assert.deepEqual(env.user.topLevel, []);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(init.challenges, []);
  // Someone who has not finished needs no confirmation.
  ok(await challenge(env, alice, 'carol', { confirmed: false }));
});

void test('a challenge to a user who never plays stays pending', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'nobody_here'));
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challenges[0]?.result, 'pending');
  assert.deepEqual(env.app.replies, []);
});

void test('several challengers to one user each get a reply', async () => {
  const env = await withAlice();
  await finishPuzzle(env, carol, puzzle, 50_000);
  ok(await challenge(env, alice, 'bob'));
  ok(await challenge(env, carol, 'bob', { timeMs: 50_000 }));
  const init = await getInit(env.deps, { player: bob, puzzle });
  assert.deepEqual(
    init.challengedBy.map((incoming) => incoming.username),
    ['alice', 'carol']
  );
  await finishPuzzle(env, bob, puzzle, 40_000);
  assert.deepEqual(
    env.app.replies.map((reply) => reply.text),
    [
      "u/bob finished in 0:40.0. u/alice's 0:30.0 stands.",
      "u/bob finished in 0:40.0 and beat u/carol's 0:50.0.",
    ]
  );
});

void test('a challenge is settled once, however often the follow-up runs', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  await finishPuzzle(env, bob, puzzle, 20_000);
  await settleIncoming(env.deps, puzzle, bob, 20_000, 0);
  await settleIncoming(env.deps, puzzle, bob, 10_000, 0);
  assert.equal(env.app.replies.length, 1);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challenges[0]?.theirTimeMs, 20_000);
});

void test('a failing reply never fails the completion and the result is still recorded', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  env.app.failing.reply = true;
  const completion = await finishPuzzle(env, bob, puzzle, 20_000);
  assert.equal(completion.rank, 1);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challenges[0]?.result, 'lost');
});

void test('the reset tool leaves challenges and their records alone', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'bob'));
  await resetAttempt(env.deps, puzzle, alice.id);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.attempt.status, 'not_started');
  assert.equal(init.challenges.length, 1);
  assert.equal(init.challengesLeft, 2);
  const theirs = await getInit(env.deps, { player: bob, puzzle });
  assert.equal(theirs.challengedBy.length, 1);
});

void test('names are matched case-insensitively when the challenged player finishes', async () => {
  const env = await withAlice();
  ok(await challenge(env, alice, 'MiXeD_Case'));
  await finishPuzzle(env, playerNamed('mixed_CASE'), puzzle, 20_000);
  const init = await getInit(env.deps, { player: alice, puzzle });
  assert.equal(init.challenges[0]?.result, 'lost');
  assert.equal(
    env.app.replies[0]?.text,
    "u/mixed_CASE finished in 0:20.0 and beat u/alice's 0:30.0."
  );
});
