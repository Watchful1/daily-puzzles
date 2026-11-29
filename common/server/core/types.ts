import type { ErrorCode } from '../../shared/api.ts';
import type { AppInfo } from '../../shared/apps.ts';
import type { AppActions } from './redditActions.ts';
import type { Store } from './store.ts';

export type Deps = {
  /** The app this server runs: its name and words in the text it writes, and its daily boards. */
  app: AppInfo;
  store: Store;
  now: () => number;
  /** What the game asks Reddit to do as the app. */
  reddit: AppActions;
};

/** A signed-in Reddit user. `id` keys their data; `name` is shown on leaderboards. */
export type Player = { id: string; name: string };

/** Which puzzle a post is for. */
export type PuzzleRef = { date: string; number: number };

export type Failure = {
  ok: false;
  status: 400 | 401 | 404 | 409 | 503;
  code: ErrorCode;
  message: string;
  /** Extra data for the response (see ErrorResponse.detail). */
  detail?: string;
};
export type Result<T> = { ok: true; value: T } | Failure;

export const succeed = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (
  status: Failure['status'],
  code: ErrorCode,
  message: string,
  detail?: string
): Failure =>
  detail === undefined
    ? { ok: false, status, code, message }
    : { ok: false, status, code, message, detail };
