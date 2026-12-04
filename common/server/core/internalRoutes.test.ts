import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Hono } from 'hono';
import { isRecord } from '../../shared/guards.ts';
import { startAttempt, submitGuess } from './game.ts';
import { createInternal } from './internalRoutes.ts';
import { quietApp } from './fakeReddit.ts';
import { createMemoryStore } from './memoryStore.ts';
import { ensureDailyPost } from './puzzles.ts';
import type { DailyPostResult } from './puzzles.ts';
import { attemptKey } from './keys.ts';
import { findTerns } from '../../shared/cards.ts';
import { generateBoard } from '../../shared/puzzle.ts';
import type { Deps, PuzzleRef } from './types.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

const APPS_DIR = path.resolve(import.meta.dirname, '..', '..', '..', 'apps');

/** Every app's devvit.json, by app folder name. All apps share these internal routes. */
const devvitConfigs: [string, unknown][] = readdirSync(APPS_DIR).map(
  (app): [string, unknown] => [
    app,
    JSON.parse(readFileSync(path.join(APPS_DIR, app, 'devvit.json'), 'utf8')),
  ]
);

/** The endpoint paths a devvit.json points at: menu items, scheduler tasks and triggers. */
const configuredEndpoints = (devvitConfig: unknown): string[] => {
  assert.ok(isRecord(devvitConfig));
  const endpoints: string[] = [];
  const { menu, scheduler, triggers } = devvitConfig;
  assert.ok(isRecord(menu) && Array.isArray(menu['items']));
  for (const item of menu['items']) {
    assert.ok(isRecord(item) && typeof item['endpoint'] === 'string');
    endpoints.push(item['endpoint']);
  }
  assert.ok(isRecord(scheduler) && isRecord(scheduler['tasks']));
  for (const task of Object.values(scheduler['tasks'])) {
    assert.ok(isRecord(task) && typeof task['endpoint'] === 'string');
    endpoints.push(task['endpoint']);
  }
  assert.ok(isRecord(triggers));
  for (const endpoint of Object.values(triggers)) {
    assert.ok(typeof endpoint === 'string');
    endpoints.push(endpoint);
  }
  return endpoints;
};

/** The endpoints that make sure today's post exists; no other one may. */
const POST_CREATING = [
  '/internal/menu/post-today',
  '/internal/scheduler/daily-post',
  '/internal/triggers/on-app-install',
];

const created: DailyPostResult = {
  status: 'created',
  postId: 't3_abc',
  date: '2026-11-20',
  number: 1,
};

const mount = (
  ensureToday: () => Promise<DailyPostResult>,
  options: { deps?: Deps; userId?: string; contextPostId?: string } = {}
) => {
  const app = new Hono();
  app.route(
    '/internal',
    createInternal({
      ensureToday,
      subredditName: () => 'DailyTern',
      deps: options.deps ?? {
        app: TERN,
        store: createMemoryStore(),
        now: () => 0,
        reddit: quietApp,
      },
      userId: () => options.userId,
      contextPostId: () => options.contextPostId,
    })
  );
  return app;
};

void test('every endpoint named in an app\x27s devvit.json is served by the internal routes', async () => {
  assert.ok(devvitConfigs.length > 0);
  for (const [name, devvitConfig] of devvitConfigs) {
    const endpoints = configuredEndpoints(devvitConfig);
    assert.equal(endpoints.length, 5, name);
    const creatingPosts = endpoints.filter((endpoint) =>
      POST_CREATING.includes(endpoint)
    );
    assert.equal(creatingPosts.length, POST_CREATING.length, name);
    let calls = 0;
    const app = mount(() => {
      calls += 1;
      return Promise.resolve(created);
    });
    for (const endpoint of endpoints) {
      assert.ok(endpoint.startsWith('/internal/'), endpoint);
      const response = await app.request(endpoint, { method: 'POST' });
      assert.equal(response.status, 200, `${name} ${endpoint}`);
    }
    assert.equal(calls, POST_CREATING.length, name);
  }
});

/** Runs `run` with console.error and console.log captured, and gives back what each was sent. */
const withConsole = async (run: () => Promise<void>) => {
  const errors: string[] = [];
  const logs: string[] = [];
  const original = { error: console.error, log: console.log };
  console.error = (...args: unknown[]) => void errors.push(args.join(' '));
  console.log = (...args: unknown[]) => void logs.push(args.join(' '));
  try {
    await run();
  } finally {
    console.error = original.error;
    console.log = original.log;
  }
  return { errors, logs };
};

const sweepDeps = (
  accountExists: (userId: string) => Promise<boolean>
): Deps => {
  const store = createMemoryStore();
  void store.hSet('tern:players', { t2_a: '1', t2_b: '1', t2_c: '1' });
  return {
    app: TERN,
    store,
    now: () => 0,
    reddit: { ...quietApp, accountExists },
  };
};

void test('the account sweep logs what it did', async () => {
  const app = mount(() => Promise.resolve(created), {
    deps: sweepDeps((userId) => Promise.resolve(userId !== 't2_a')),
  });
  const { errors, logs } = await withConsole(async () => {
    const response = await app.request('/internal/scheduler/account-sweep', {
      method: 'POST',
    });
    assert.equal(response.status, 200);
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(logs, [
    'Account sweep: asked Reddit about 3 accounts, 1 are gone, removed the data of 0, Reddit could not answer for 0',
  ]);
});

void test('the account sweep logs an error when Reddit mostly cannot answer', async () => {
  const app = mount(() => Promise.resolve(created), {
    deps: sweepDeps((userId) =>
      userId === 't2_a'
        ? Promise.resolve(true)
        : Promise.reject(new Error('rate limited'))
    ),
  });
  const { errors, logs } = await withConsole(async () => {
    const response = await app.request('/internal/scheduler/account-sweep', {
      method: 'POST',
    });
    assert.equal(response.status, 200);
  });
  assert.deepEqual(logs, []);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? '', /could not answer for 2$/);
});

void test('the account sweep answers 500 when the store fails', async () => {
  const deps = sweepDeps(() => Promise.resolve(true));
  deps.store = {
    ...deps.store,
    hKeys: () => Promise.reject(new Error('redis is down')),
  };
  const app = mount(() => Promise.resolve(created), { deps });
  const { errors } = await withConsole(async () => {
    const response = await app.request('/internal/scheduler/account-sweep', {
      method: 'POST',
    });
    assert.equal(response.status, 500);
  });
  assert.equal(errors.length, 1);
});

void test('a path that devvit.json does not name is not served', async () => {
  const app = mount(() => Promise.resolve(created));
  const response = await app.request('/internal/menu/not-configured', {
    method: 'POST',
  });
  assert.equal(response.status, 404);
});

void test('the menu item goes to the post, or says it is being created', async () => {
  const menuEndpoint = configuredEndpoints(devvitConfigs[0]?.[1]).find((e) =>
    e.startsWith('/internal/menu/post-today')
  );
  assert.ok(menuEndpoint);
  const done = await mount(() => Promise.resolve(created)).request(
    menuEndpoint,
    { method: 'POST' }
  );
  assert.deepEqual(await done.json(), {
    navigateTo: 'https://reddit.com/r/DailyTern/comments/abc',
  });

  const busy = await mount(() =>
    Promise.resolve<DailyPostResult>({
      status: 'in_progress',
      date: '2026-11-20',
    })
  ).request(menuEndpoint, { method: 'POST' });
  assert.ok(isRecord(await busy.json()));
});

void test('the scheduler reports a failure and the install trigger does not', async () => {
  const endpoints = configuredEndpoints(devvitConfigs[0]?.[1]);
  const scheduled = endpoints.find((e) => e.includes('/scheduler/'));
  const install = endpoints.find((e) => e.includes('/triggers/'));
  assert.ok(scheduled && install);
  const failing = mount(() => Promise.reject(new Error('reddit is down')));
  assert.equal(
    (await failing.request(scheduled, { method: 'POST' })).status,
    500
  );
  assert.equal(
    (await failing.request(install, { method: 'POST' })).status,
    200
  );
});

const RESET_PATH = '/internal/menu/admin/reset-my-attempt';
const DATE = '2026-11-20';
const puzzle: PuzzleRef = { date: DATE, number: 1 };

const withPost = async () => {
  const clock = { now: Date.parse(`${DATE}T12:00:00Z`) };
  const deps: Deps = {
    app: TERN,
    store: createMemoryStore(),
    now: () => clock.now,
    reddit: quietApp,
  };
  await ensureDailyPost(deps, {
    createPost: () => Promise.resolve('t3_test'),
    addPinnedComment: () => Promise.resolve('t1_sticky'),
  });
  return { deps, clock };
};

const resetRequest = async (app: Hono, body: unknown): Promise<Response> =>
  await app.request(RESET_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const toastOf = async (response: Response): Promise<string> => {
  assert.equal(response.status, 200);
  const json: unknown = await response.json();
  assert.ok(isRecord(json) && typeof json['showToast'] === 'string');
  return json['showToast'];
};

void test('the reset menu item is configured for moderators on posts', () => {
  for (const [name, devvitConfig] of devvitConfigs) {
    assert.ok(isRecord(devvitConfig));
    const { menu } = devvitConfig;
    assert.ok(isRecord(menu) && Array.isArray(menu['items']));
    const item: unknown = menu['items'].find(
      (entry: unknown) => isRecord(entry) && entry['endpoint'] === RESET_PATH
    );
    assert.ok(isRecord(item), name);
    assert.equal(item['location'], 'post');
    assert.equal(item['forUserType'], 'moderator');
  }
});

void test('reset-my-attempt clears a finished attempt and says so', async () => {
  const { deps, clock } = await withPost();
  const player = { id: 't2_mod', name: 'mod' };
  await startAttempt(deps, { player, puzzle });
  clock.now += 5000;
  await submitGuess(deps, {
    player,
    puzzle,
    terns: findTerns(generateBoard(TERN, DATE)),
    atMs: [0, 0, 0, 0, 0, 0],
  });
  const app = mount(() => Promise.resolve(created), {
    deps,
    userId: 't2_mod',
  });
  const text = await toastOf(await resetRequest(app, { targetId: 't3_test' }));
  assert.equal(
    text,
    'Your attempt on Tern #1 was reset. Reload the post to play again.'
  );
  assert.deepEqual(await deps.store.hGetAll(attemptKey(DATE, 't2_mod')), {});
});

void test('reset-my-attempt falls back to the context post when the body has no target', async () => {
  const { deps } = await withPost();
  await startAttempt(deps, { player: { id: 't2_mod', name: 'mod' }, puzzle });
  const app = mount(() => Promise.resolve(created), {
    deps,
    userId: 't2_mod',
    contextPostId: 't3_test',
  });
  const text = await toastOf(await resetRequest(app, {}));
  assert.match(text, /was reset/);
});

void test('reset-my-attempt says when there is nothing to reset', async () => {
  const { deps } = await withPost();
  const app = mount(() => Promise.resolve(created), {
    deps,
    userId: 't2_mod',
  });
  const text = await toastOf(await resetRequest(app, { targetId: 't3_test' }));
  assert.match(text, /^Nothing to reset/);
});

void test('reset-my-attempt answers 200 for an unknown post, a comment target and no user', async () => {
  const { deps } = await withPost();
  const app = mount(() => Promise.resolve(created), {
    deps,
    userId: 't2_mod',
  });
  assert.match(
    await toastOf(await resetRequest(app, { targetId: 't3_other' })),
    /not a Tern post/
  );
  assert.match(
    await toastOf(await resetRequest(app, { targetId: 't1_comment' })),
    /not a Tern post/
  );
  const loggedOut = mount(() => Promise.resolve(created), { deps });
  assert.match(
    await toastOf(await resetRequest(loggedOut, { targetId: 't3_test' })),
    /Log in/
  );
});

void test('reset-my-attempt answers 200 with a failure toast when something throws', async () => {
  const { deps } = await withPost();
  const broken: Deps = {
    ...deps,
    store: {
      ...deps.store,
      transact: () => Promise.reject(new Error('redis is down')),
    },
  };
  const app = mount(() => Promise.resolve(created), {
    deps: broken,
    userId: 't2_mod',
  });
  await startAttempt(deps, { player: { id: 't2_mod', name: 'mod' }, puzzle });
  const text = await toastOf(await resetRequest(app, { targetId: 't3_test' }));
  assert.match(text, /^Failed to reset/);
});

void test('the reset toasts use the app\x27s name', async () => {
  const { deps } = await withPost();
  const app = mount(() => Promise.resolve(created), {
    deps: { ...deps, app: PATCHWORK },
    userId: 't2_mod',
  });
  assert.equal(
    await toastOf(await resetRequest(app, { targetId: 't3_test' })),
    `Nothing to reset: you have not started Patchwork #${puzzle.number}.`
  );
});
