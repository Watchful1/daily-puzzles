// Snoovatar URLs: saved when a player finishes, shown on the leaderboard and in the challenge
// payloads, and removed with the rest of the player's data.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { challengeCommentText } from '../../shared/format.ts';
import { getInit, getLeaderboard } from './game.ts';
import { avatarsKey, datesKey } from './keys.ts';
import { sendChallenge } from './social.ts';
import {
  alice,
  bob,
  carol,
  finishPuzzle,
  puzzleFor,
  setupEnv,
} from './testEnv.ts';
import type { TestEnv } from './testEnv.ts';
import type { Player } from './types.ts';
import { deleteUserData } from './userData.ts';
import { TERN } from '../../shared/apps.ts';

const puzzle = puzzleFor(3);
const urlFor = (name: string): string => `https://i.redd.it/${name}.png`;

const challenge = (env: TestEnv, player: Player, friend: string) =>
  sendChallenge(env.deps, {
    player,
    puzzle,
    postId: 't3_post',
    username: friend,
    message: null,
    preview: challengeCommentText(TERN, {
      friend,
      puzzleNumber: 3,
      timeMs: 30_000,
      message: null,
    }),
    confirmed: true,
    postTopLevelComment: env.user.actions.postTopLevelComment,
  });

void test('the avatar is stored when a player finishes, and is null if they have none', async () => {
  const env = await setupEnv();
  env.app.avatars.set('alice', urlFor('alice'));
  await finishPuzzle(env, alice, puzzle, 30_000);
  await finishPuzzle(env, bob, puzzle, 40_000);

  assert.equal(await env.store.hGet(avatarsKey, alice.id), urlFor('alice'));
  assert.equal(await env.store.hGet(avatarsKey, bob.id), undefined);

  const board = await getLeaderboard(env.deps, { player: null, puzzle });
  assert.deepEqual(
    board.top.map((entry) => entry.avatarUrl),
    [urlFor('alice'), null]
  );
});

void test('the avatar is refreshed on each completion and forgotten when it goes', async () => {
  const env = await setupEnv();
  env.app.avatars.set('alice', urlFor('old'));
  await finishPuzzle(env, alice, puzzleFor(2), 30_000);
  assert.equal(await env.store.hGet(avatarsKey, alice.id), urlFor('old'));

  env.app.avatars.set('alice', urlFor('new'));
  await finishPuzzle(env, alice, puzzle, 30_000);
  assert.equal(await env.store.hGet(avatarsKey, alice.id), urlFor('new'));

  env.app.avatars.delete('alice');
  await finishPuzzle(env, alice, puzzleFor(1), 30_000);
  assert.equal(await env.store.hGet(avatarsKey, alice.id), undefined);
});

void test('a failing avatar lookup does not fail or undo the completion', async () => {
  const env = await setupEnv();
  env.app.failing.avatar = true;
  const completion = await finishPuzzle(env, alice, puzzle, 30_000);
  assert.equal(completion.rank, 1);
  assert.equal(await env.store.hGet(avatarsKey, alice.id), undefined);
  const board = await getLeaderboard(env.deps, { player: alice, puzzle });
  assert.equal(board.me?.avatarUrl, null);
  assert.equal(board.top.length, 1);
});

void test('an over-long avatar URL is not stored', async () => {
  const env = await setupEnv();
  env.app.avatars.set('alice', `https://i.redd.it/${'a'.repeat(600)}.png`);
  await finishPuzzle(env, alice, puzzle, 30_000);
  assert.equal(await env.store.hGet(avatarsKey, alice.id), undefined);
});

void test('the leaderboard carries the viewer own avatar on `me` and in `top`', async () => {
  const env = await setupEnv();
  env.app.avatars.set('alice', urlFor('alice'));
  env.app.avatars.set('bob', urlFor('bob'));
  await finishPuzzle(env, alice, puzzle, 30_000);
  await finishPuzzle(env, bob, puzzle, 40_000);
  const board = await getLeaderboard(env.deps, { player: bob, puzzle });
  assert.equal(board.me?.avatarUrl, urlFor('bob'));
  assert.equal(board.top[0]?.avatarUrl, urlFor('alice'));
});

void test('challenge payloads carry the other player avatar where known, else null', async () => {
  const env = await setupEnv();
  env.app.avatars.set('alice', urlFor('alice'));
  env.app.avatars.set('bob', urlFor('bob'));
  await finishPuzzle(env, alice, puzzle, 30_000);
  await finishPuzzle(env, bob, puzzle, 40_000);

  // Bob has finished, so his avatar is known; carol has never played, so hers is not.
  const toBob = await challenge(env, alice, 'bob');
  assert.ok(toBob.ok);
  assert.equal(toBob.value.challenges[0]?.avatarUrl, urlFor('bob'));
  const toCarol = await challenge(env, alice, 'carol');
  assert.ok(toCarol.ok);
  assert.equal(toCarol.value.challenges[1]?.avatarUrl, null);

  const aliceInit = await getInit(env.deps, { player: alice, puzzle });
  assert.deepEqual(
    aliceInit.challenges.map((c) => [c.username, c.avatarUrl]),
    [
      ['bob', urlFor('bob')],
      ['carol', null],
    ]
  );

  // Carol was challenged by alice, whose avatar is stored.
  const carolInit = await getInit(env.deps, { player: carol, puzzle });
  assert.deepEqual(
    carolInit.challengedBy.map((c) => [c.username, c.avatarUrl]),
    [['alice', urlFor('alice')]]
  );
});

void test('deleteUserData removes the avatar and leaves other players', async () => {
  const env = await setupEnv();
  await env.store.hSet(datesKey, { '3': puzzle.date });
  env.app.avatars.set('alice', urlFor('alice'));
  env.app.avatars.set('bob', urlFor('bob'));
  await finishPuzzle(env, alice, puzzle, 30_000);
  await finishPuzzle(env, bob, puzzle, 40_000);

  await deleteUserData(env.deps, alice.id);
  assert.equal(await env.store.hGet(avatarsKey, alice.id), undefined);
  assert.equal(await env.store.hGet(avatarsKey, bob.id), urlFor('bob'));
});
