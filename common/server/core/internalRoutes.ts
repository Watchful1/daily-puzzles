// The /internal routes that devvit.json points at (menu item, scheduler task, install trigger),
// written against an InternalScope so they can be tested without Devvit. This module never
// imports Devvit's server package.
import { Hono } from 'hono';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { isRecord } from '../../shared/guards.ts';
import { sweepAccounts } from './accountSweep.ts';
import { resetAttempt } from './admin.ts';
import { logError, logEvent } from './log.ts';
import { resolvePuzzle } from './puzzles.ts';
import type { DailyPostResult } from './puzzles.ts';
import type { Deps } from './types.ts';

export type InternalScope = {
  /** Creates the current puzzle's post unless it exists. */
  ensureToday: () => Promise<DailyPostResult>;
  subredditName: () => string | undefined;
  deps: Deps;
  /** The invoking user's id, or undefined when the request has none. */
  userId: () => string | undefined;
  /** The post of the request context, used when a menu request does not name its target. */
  contextPostId: () => string | undefined;
};

/** Builds the app to mount at `/internal`. Its paths must match the endpoints in devvit.json. */
export const createInternal = (scope: InternalScope): Hono => {
  const internal = new Hono();

  internal.post('/menu/post-today', async (c) => {
    try {
      const result = await scope.ensureToday();
      if (result.status === 'in_progress') {
        return c.json<UiResponse>(
          {
            showToast: "Today's post is being created. Try again in a minute.",
          },
          200
        );
      }
      logEvent('daily_post', { by: 'menu', ...result });
      const id = result.postId.replace(/^t3_/, '');
      return c.json<UiResponse>(
        {
          navigateTo: `https://reddit.com/r/${scope.subredditName()}/comments/${id}`,
        },
        200
      );
    } catch (error) {
      logError('daily_post', error, { by: 'menu' });
      return c.json<UiResponse>(
        { showToast: 'Failed to create post. Please try again.' },
        200
      );
    }
  });

  internal.post('/scheduler/daily-post', async (c) => {
    try {
      const result = await scope.ensureToday();
      logEvent('daily_post', { by: 'scheduler', ...result });
      return c.json({}, 200);
    } catch (error) {
      logError('daily_post', error, { by: 'scheduler' });
      return c.json({}, 500);
    }
  });

  // Removes the data of players whose Reddit accounts have stayed gone, a few players a run.
  internal.post('/scheduler/account-sweep', async (c) => {
    try {
      const result = await sweepAccounts(scope.deps);
      const fields = {
        checked: result.checked,
        gone: result.gone,
        unknown: result.unknown,
        removed: result.removed.length,
        ids: result.removed.length > 0 ? result.removed.join(',') : undefined,
      };
      // A run in which Reddit mostly cannot answer removes nothing, so it must not pass unseen.
      if (result.unknown * 2 > result.checked) {
        logError('account_sweep', undefined, fields);
      } else {
        logEvent('account_sweep', fields);
      }
      return c.json({}, 200);
    } catch (error) {
      logError('account_sweep', error);
      return c.json({}, 500);
    }
  });

  // Always answers 200: the install itself succeeded even if the post could not be made, and
  // the scheduler or the moderator menu can create it later.
  internal.post('/triggers/on-app-install', async (c) => {
    try {
      const result = await scope.ensureToday();
      logEvent('daily_post', { by: 'install', ...result });
    } catch (error) {
      logError('daily_post', error, { by: 'install' });
    }
    return c.json<TriggerResponse>({}, 200);
  });

  // Moderator tools live under /menu/admin/. Reddit only shows these menu items to moderators
  // (forUserType in devvit.json), so the handlers do not check that themselves. Each one acts
  // only on the invoking user's own data. Every answer is HTTP 200 with a toast.
  internal.post('/menu/admin/reset-my-attempt', async (c) => {
    const toast = (showToast: string) => c.json<UiResponse>({ showToast }, 200);
    const notAppPost = `This is not a ${scope.deps.app.name} post, so there is nothing to reset.`;
    try {
      const body: unknown = await c.req.json().catch(() => null);
      const targetId =
        isRecord(body) && typeof body['targetId'] === 'string'
          ? body['targetId']
          : scope.contextPostId();
      if (!targetId || !targetId.startsWith('t3_')) return toast(notAppPost);
      const userId = scope.userId();
      if (!userId) return toast('Log in to reset your attempt.');
      // postData is not part of a menu request, so the stored post record is used.
      const puzzle = await resolvePuzzle(scope.deps.store, targetId, undefined);
      if (!puzzle) return toast(notAppPost);
      const result = await resetAttempt(scope.deps, puzzle, userId);
      logEvent('reset', {
        user: userId,
        puzzle: puzzle.number,
        post: targetId,
        result: result.status,
      });
      if (result.status === 'nothing_to_reset') {
        return toast(
          `Nothing to reset: you have not started ${scope.deps.app.name} #${puzzle.number}.`
        );
      }
      if (result.status === 'busy') {
        return toast(
          'Could not reset your attempt right now. Please try again.'
        );
      }
      return toast(
        `Your attempt on ${scope.deps.app.name} #${puzzle.number} was reset. Reload the post to play again.`
      );
    } catch (error) {
      logError('reset', error);
      return toast('Failed to reset your attempt. Please try again.');
    }
  });

  return internal;
};
