import assert from 'node:assert/strict';
import { test } from 'node:test';
import { datesKey, postKey, puzzleKey } from './keys.ts';
import {
  getLatestNumber,
  ensureDailyPost,
  parsePostData,
  postFallbackText,
  postTitle,
  resolvePuzzle,
} from './puzzles.ts';
import type { NewPost, PostCreator } from './puzzles.ts';
import { quietApp } from './fakeReddit.ts';
import { createMemoryStore } from './memoryStore.ts';
import type { MemoryStore } from './memoryStore.ts';
import type { Deps } from './types.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

const day = (date: string): number => Date.parse(`${date}T10:00:00Z`);

const setup = (start: string) => {
  const store = createMemoryStore();
  const clock = { now: day(start) };
  const deps: Deps = {
    app: TERN,
    store,
    now: () => clock.now,
    reddit: quietApp,
  };
  const created: NewPost[] = [];
  const createPost: PostCreator = {
    createPost: (post) => {
      created.push(post);
      return Promise.resolve(`t3_post${created.length}`);
    },
    addPinnedComment: (postId) => Promise.resolve(`t1_sticky_${postId}`),
  };
  return { store, clock, deps, created, createPost };
};

void test("creates today's post once, however often it runs", async () => {
  const env = setup('2026-11-20');
  const first = await ensureDailyPost(env.deps, env.createPost);
  const second = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(first.status, 'created');
  assert.equal(second.status, 'exists');
  assert.equal(env.created.length, 1);
  assert.deepEqual(env.created[0], {
    date: '2026-11-20',
    number: 1,
    title: 'Tern #1 · Friday, November 20, 2026',
    fallbackText: postFallbackText(TERN, 1),
  });
  assert.equal(second.status === 'exists' && second.postId, 't3_post1');
});

void test('runs started at the same moment create one post', async () => {
  const env = setup('2026-11-20');
  const results = await Promise.all([
    ensureDailyPost(env.deps, env.createPost),
    ensureDailyPost(env.deps, env.createPost),
    ensureDailyPost(env.deps, env.createPost),
  ]);
  assert.equal(env.created.length, 1);
  assert.equal(results.filter((r) => r.status === 'created').length, 1);
});

void test('numbers go up by one per day and the latest is tracked', async () => {
  const env = setup('2026-11-20');
  await ensureDailyPost(env.deps, env.createPost);
  env.clock.now = day('2026-11-21');
  await ensureDailyPost(env.deps, env.createPost);
  env.clock.now = day('2026-11-23');
  const third = await ensureDailyPost(env.deps, env.createPost);
  assert.deepEqual(
    env.created.map((p) => p.number),
    [1, 2, 3]
  );
  assert.equal(third.status === 'created' && third.date, '2026-11-23');
  assert.equal(await getLatestNumber(env.store), 3);
});

void test('a failed creation releases the claim and keeps the number', async () => {
  const env = setup('2026-11-20');
  await assert.rejects(
    ensureDailyPost(env.deps, {
      ...env.createPost,
      createPost: () => Promise.reject(new Error('reddit is down')),
    })
  );
  const retry = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(retry.status, 'created');
  assert.equal(retry.status === 'created' && retry.number, 1);
  assert.equal(env.created.length, 1);
});

void test('a recent unfinished claim blocks others; a stale one does not', async () => {
  const env = setup('2026-11-20');
  let release: () => void = () => {};
  const slow: PostCreator = {
    ...env.createPost,
    createPost: async (post) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return env.createPost.createPost(post);
    },
  };
  const running = ensureDailyPost(env.deps, slow);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const blocked = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(blocked.status, 'in_progress');
  release();
  await running;

  const other = setup('2026-11-20');
  await other.store.hSet('tern:puzzle:2026-11-20', {
    number: '1',
    claimedAt: String(other.clock.now - 10 * 60 * 1000),
  });
  const reclaimed = await ensureDailyPost(other.deps, other.createPost);
  assert.equal(reclaimed.status, 'created');
});

void test('postData is validated and the stored record is the fallback', async () => {
  assert.deepEqual(parsePostData({ date: '2026-11-20', number: 4 }), {
    date: '2026-11-20',
    number: 4,
  });
  for (const bad of [
    undefined,
    null,
    {},
    { date: 'x', number: 1 },
    { date: '2026-11-20', number: 0 },
    { date: '2026-11-20', number: '1' },
  ]) {
    assert.equal(parsePostData(bad), null);
  }

  const env = setup('2026-11-20');
  await ensureDailyPost(env.deps, env.createPost);
  assert.deepEqual(await resolvePuzzle(env.store, 't3_post1', undefined), {
    date: '2026-11-20',
    number: 1,
  });
  assert.equal(await resolvePuzzle(env.store, 't3_unknown', undefined), null);
});

void test('the post is recorded and the pinned comment stored after it', async () => {
  const env = setup('2026-11-20');
  const result = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(result.status, 'created');
  const record = await env.store.hGetAll(puzzleKey('2026-11-20'));
  assert.equal(record['postId'], 't3_post1');
  assert.equal(record['stickyCommentId'], 't1_sticky_t3_post1');
  assert.equal(await env.store.get(postKey('t3_post1')), '2026-11-20');
  assert.equal(await getLatestNumber(env.store), 1);
  assert.deepEqual(await env.store.hGetAll(datesKey), { '1': '2026-11-20' });
});

void test('a pinned comment failure keeps the post and blocks a second one', async () => {
  const env = setup('2026-11-20');
  for (const failure of [
    () => Promise.reject(new Error('no comment')),
    () => Promise.resolve(undefined),
  ]) {
    const store = createMemoryStore();
    const deps: Deps = {
      app: TERN,
      store,
      now: env.deps.now,
      reddit: quietApp,
    };
    const creator: PostCreator = {
      ...env.createPost,
      addPinnedComment: failure,
    };
    const first = await ensureDailyPost(deps, creator);
    assert.equal(first.status, 'created');
    const record = await store.hGetAll(puzzleKey('2026-11-20'));
    assert.equal(record['postId'], first.status === 'created' && first.postId);
    assert.equal(record['stickyCommentId'], undefined);
    assert.equal(await getLatestNumber(store), 1);

    // Even long after the claim went stale, the existing post is reused.
    env.clock.now += 60 * 60 * 1000;
    const again = await ensureDailyPost(deps, creator);
    assert.equal(again.status, 'exists');
    env.clock.now -= 60 * 60 * 1000;
  }
  assert.equal(env.created.length, 2, 'one post per scenario');
});

void test('a stale claim that already has a post is not taken over', async () => {
  const env = setup('2026-11-20');
  await env.store.hSet(puzzleKey('2026-11-20'), {
    number: '1',
    postId: 't3_existing',
    claimedAt: String(env.clock.now - 10 * 60 * 1000),
  });
  const result = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(result.status, 'exists');
  assert.equal(result.status === 'exists' && result.postId, 't3_existing');
  assert.equal(env.created.length, 0);
});

/** A store whose transactions are applied but always reported as not committed. */
const forgetful = (store: MemoryStore): MemoryStore => ({
  ...store,
  transact: async (watchKeys, build) => {
    await store.transact(watchKeys, build);
    return false;
  },
});

void test('a post is created once when the store reports commits as failed that landed', async () => {
  const env = setup('2026-11-20');
  const deps: Deps = {
    app: TERN,
    store: forgetful(env.store),
    now: env.deps.now,
    reddit: quietApp,
  };
  const first = await ensureDailyPost(deps, env.createPost);
  const second = await ensureDailyPost(deps, env.createPost);
  assert.equal(first.status, 'created');
  assert.equal(second.status, 'exists');
  assert.equal(env.created.length, 1);
  const record = await env.store.hGetAll(puzzleKey('2026-11-20'));
  assert.equal(record['postId'], 't3_post1');
  assert.equal(record['stickyCommentId'], 't1_sticky_t3_post1');
  assert.equal(await getLatestNumber(env.store), 1);
  assert.equal(await env.store.get(postKey('t3_post1')), '2026-11-20');
  assert.deepEqual(await env.store.hGetAll(datesKey), { '1': '2026-11-20' });
});

void test('simultaneous runs still create one post when commits are misreported', async () => {
  const env = setup('2026-11-20');
  const deps: Deps = {
    app: TERN,
    store: forgetful(env.store),
    now: env.deps.now,
    reddit: quietApp,
  };
  const results = await Promise.all([
    ensureDailyPost(deps, env.createPost),
    ensureDailyPost(deps, env.createPost),
    ensureDailyPost(deps, env.createPost),
  ]);
  assert.equal(env.created.length, 1);
  assert.equal(results.filter((r) => r.status === 'created').length, 1);
});

void test('the puzzle day turns over at 10:00:00.000 UTC', async () => {
  const env = setup('2026-11-20');
  env.clock.now = Date.parse('2026-11-20T09:59:59.999Z');
  const early = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(early.status, 'created');
  assert.equal(early.date, '2026-11-19');
  assert.equal(early.status === 'created' && early.number, 1);

  // Another click or an install just before 10:00 reuses the previous date's post.
  const again = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(again.status, 'exists');
  assert.equal(again.date, '2026-11-19');
  assert.equal(env.created.length, 1);

  env.clock.now = Date.parse('2026-11-20T10:00:00.000Z');
  const cron = await ensureDailyPost(env.deps, env.createPost);
  assert.equal(cron.status, 'created');
  assert.equal(cron.date, '2026-11-20');
  assert.equal(cron.status === 'created' && cron.number, 2);
  assert.deepEqual(
    env.created.map((post) => post.date),
    ['2026-11-19', '2026-11-20']
  );
});

void test('a missing pinned comment is added once when the post is found again', async () => {
  const env = setup('2026-11-20');
  let pinCalls = 0;
  const flaky: PostCreator = {
    ...env.createPost,
    addPinnedComment: (postId) => {
      pinCalls += 1;
      return Promise.resolve(
        pinCalls === 1 ? undefined : `t1_sticky_${postId}`
      );
    },
  };
  await ensureDailyPost(env.deps, flaky);
  assert.equal(pinCalls, 1);
  const before = await env.store.hGetAll(puzzleKey('2026-11-20'));
  assert.equal(before['stickyCommentId'], undefined);

  const repaired = await ensureDailyPost(env.deps, flaky);
  assert.equal(repaired.status, 'exists');
  assert.equal(pinCalls, 2);
  const after = await env.store.hGetAll(puzzleKey('2026-11-20'));
  assert.equal(after['stickyCommentId'], 't1_sticky_t3_post1');

  await ensureDailyPost(env.deps, flaky);
  assert.equal(pinCalls, 2, 'nothing more to repair');
  assert.equal(env.created.length, 1);
});

void test('a pinned comment that fails again is tried on the next run, not twice at once', async () => {
  const env = setup('2026-11-20');
  let pinCalls = 0;
  const failing: PostCreator = {
    ...env.createPost,
    addPinnedComment: () => {
      pinCalls += 1;
      return Promise.reject(new Error('no comment'));
    },
  };
  await ensureDailyPost(env.deps, failing);
  await ensureDailyPost(env.deps, failing);
  assert.equal(pinCalls, 2, 'one try per run');

  const slowPins: string[] = [];
  const slow: PostCreator = {
    ...env.createPost,
    addPinnedComment: async (postId) => {
      slowPins.push(postId);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return `t1_sticky_${postId}`;
    },
  };
  await Promise.all([
    ensureDailyPost(env.deps, slow),
    ensureDailyPost(env.deps, slow),
    ensureDailyPost(env.deps, slow),
  ]);
  assert.equal(slowPins.length, 1, 'concurrent repairs add one comment');
  const record = await env.store.hGetAll(puzzleKey('2026-11-20'));
  assert.equal(record['stickyCommentId'], 't1_sticky_t3_post1');
});

void test('a pinned comment repair that the store misreports is not repeated', async () => {
  const env = setup('2026-11-20');
  let pinCalls = 0;
  const creator: PostCreator = {
    ...env.createPost,
    addPinnedComment: (postId) => {
      pinCalls += 1;
      return Promise.resolve(
        pinCalls === 1 ? undefined : `t1_sticky_${postId}`
      );
    },
  };
  const deps: Deps = {
    app: TERN,
    store: forgetful(env.store),
    now: env.deps.now,
    reddit: quietApp,
  };
  await ensureDailyPost(deps, creator);
  await ensureDailyPost(deps, creator);
  await ensureDailyPost(deps, creator);
  assert.equal(pinCalls, 2);
});

void test('the fallback text for old Reddit names the puzzle', () => {
  assert.equal(
    postFallbackText(TERN, 12),
    "Tern #12: find all six terns in today's twelve cards. Open this post in the Reddit app or on new Reddit to play."
  );
});

void test('the post title and fallback text use the app\x27s name and word', () => {
  assert.equal(
    postTitle(PATCHWORK, { date: '2026-11-20', number: 12 }).startsWith(
      'Patchwork #12 · '
    ),
    true
  );
  assert.equal(
    postFallbackText(PATCHWORK, 12),
    "Patchwork #12: find all six strips in today's twelve patches. Open this post in the Reddit app or on new Reddit to play."
  );
});
