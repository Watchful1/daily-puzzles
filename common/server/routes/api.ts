import { context } from '@devvit/web/server';
import type { Hono } from 'hono';
import { createApi } from '../core/apiRoutes.ts';
import type { Deps } from '../core/types.ts';
import { getPlayer, userActions } from '../reddit.ts';

/** The /api routes, scoped to the Devvit request context. */
export const createApiRoutes = (deps: Deps): Hono =>
  createApi(() => ({
    deps,
    getPlayer,
    postId: context.postId,
    postData: context.postData,
    userActions,
  }));
