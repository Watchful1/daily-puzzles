// Shared setup for the tests that drive the /api routes over the in-memory store.
import assert from 'node:assert/strict';
import { createFakeApp, createFakeUser } from './fakeReddit.ts';
import { createApi } from './apiRoutes.ts';
import { createMemoryStore } from './memoryStore.ts';
import { ensureDailyPost } from './puzzles.ts';
import type { Deps, Player } from './types.ts';
import { TERN } from '../../shared/apps.ts';

export const DATE = '2026-11-20';
export const START = Date.parse(`${DATE}T12:00:00Z`);

/** Any `x-user` name is a player; no header means logged out. */
const playerNamed = (name: string): Player | null =>
  name === '' ? null : { id: `t2_${name}`, name };

export type Sent = { status: number; json: unknown };

/**
 * An /api app over the in-memory store with today's post created. The player comes from the
 * `x-user` header. `pinnedComment: false` leaves the post without a pinned comment; `admins`
 * are the usernames that get the admin tools.
 */
export const setupApi = async (
  options: { pinnedComment?: boolean; admins?: readonly string[] } = {}
) => {
  const clock = { now: START };
  const app = createFakeApp();
  const user = createFakeUser();
  const deps: Deps = {
    app: TERN,
    store: createMemoryStore(),
    now: () => clock.now,
    reddit: app.actions,
    admins: options.admins ?? [],
  };
  const created = await ensureDailyPost(deps, {
    createPost: () => Promise.resolve('t3_test'),
    addPinnedComment: () =>
      Promise.resolve(
        options.pinnedComment === false ? undefined : 't1_sticky'
      ),
  });
  assert.equal(created.status, 'created');
  const api = createApi((c) => ({
    deps,
    getPlayer: () => Promise.resolve(playerNamed(c.req.header('x-user') ?? '')),
    postId: 't3_test',
    postData: { date: DATE, number: 1 },
    userActions: user.actions,
  }));
  const send = async (
    method: string,
    path: string,
    request: { user?: string; body?: unknown; raw?: string } = {}
  ): Promise<Sent> => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (request.user) headers['x-user'] = request.user;
    const body =
      request.raw ??
      (request.body === undefined ? undefined : JSON.stringify(request.body));
    const response = await api.request(path, { method, headers, body });
    const json: unknown = await response.json();
    return { status: response.status, json };
  };
  return { clock, send, deps, app, user };
};
