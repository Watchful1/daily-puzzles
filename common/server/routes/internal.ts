import { context } from '@devvit/web/server';
import type { Hono } from 'hono';
import { createInternal } from '../core/internalRoutes.ts';
import { ensureDailyPost } from '../core/puzzles.ts';
import type { Deps } from '../core/types.ts';
import { redditPostCreator } from '../reddit.ts';

/** The /internal routes (moderator menu, scheduler, install trigger), scoped to Devvit. */
export const createInternalRoutes = (deps: Deps): Hono =>
  createInternal({
    ensureToday: () => ensureDailyPost(deps, redditPostCreator),
    subredditName: () => context.subredditName,
    deps,
    userId: () => context.userId,
    contextPostId: () => context.postId,
  });
