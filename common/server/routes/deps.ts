import type { AppInfo } from '../../shared/apps.ts';
import { createAppActions } from '../reddit.ts';
import { ADMIN_USERNAMES } from '../core/constants.ts';
import { redisStore } from '../core/redisStore.ts';
import type { Deps } from '../core/types.ts';

/** The app's game dependencies in Devvit, built once and shared by its routes. */
export const createDeps = (app: AppInfo): Deps => ({
  app,
  store: redisStore,
  now: () => Date.now(),
  reddit: createAppActions(app),
  admins: ADMIN_USERNAMES,
});
