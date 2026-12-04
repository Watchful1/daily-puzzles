// The /api routes, written against a RequestScope so they run both inside Devvit and in the
// local development server. This module never imports Devvit.
import { Hono } from 'hono';
import type { Context } from 'hono';
import type {
  AdminResponse,
  ErrorCode,
  ChallengeResponse,
  CollectionResponse,
  CollectionResultsResponse,
  ErrorResponse,
  GuessResponse,
  InitResponse,
  JoinResponse,
  LeaderboardResponse,
  ShareResponse,
  SoundResponse,
  StartResponse,
} from '../../shared/api.ts';
import { addSampleHistory, clearSampleHistory, resetAttempt } from './admin.ts';
import { getCollection, getCollectionResults } from './collection.ts';
import {
  getInit,
  getLeaderboard,
  shareTime,
  startAttempt,
  submitGuess,
} from './game.ts';
import { MAX_RAW_MESSAGE_LENGTH } from './constants.ts';
import { parseChallengeBody, parseGuessBody, parseShareBody } from './parse.ts';
import { resolvePuzzle } from './puzzles.ts';
import type { UserActions } from './redditActions.ts';
import { joinSubreddit, saveSoundChoice, sendChallenge } from './social.ts';
import { isRecord } from '../../shared/guards.ts';
import { fail, isAdmin } from './types.ts';
import type { Deps, Failure, Player, PuzzleRef } from './types.ts';

/** Everything a request needs from its environment. */
export type RequestScope = {
  deps: Deps;
  /** The signed-in player, or null when logged out. Only called once the post is known. */
  getPlayer: () => Promise<Player | null>;
  postId: string | undefined;
  postData: unknown;
  /** What the app does as the player. Each is only called from its own explicit route. */
  userActions: UserActions;
};

type PostRequest = {
  puzzle: PuzzleRef;
  player: Player | null;
  postId: string;
};

const errorBody = (
  code: ErrorCode,
  message: string,
  detail: string | undefined
): ErrorResponse =>
  detail === undefined
    ? { status: 'error', code, message }
    : { status: 'error', code, message, detail };

const isFailure = (value: PostRequest | Failure): value is Failure =>
  'ok' in value;

const failed = (c: Context, failure: Failure) =>
  c.json<ErrorResponse>(
    errorBody(failure.code, failure.message, failure.detail),
    failure.status
  );

/** Logs an exception and turns it into a 500 response. */
const serverError = (c: Context, what: string, error: unknown) => {
  console.error(`${what}: ${error}`);
  return c.json<ErrorResponse>(
    errorBody('internal', `${what} failed`, undefined),
    500
  );
};

/** Builds the /api app. `resolve` supplies the scope for each request. */
export const createApi = (
  resolve: (c: Context) => Promise<RequestScope> | RequestScope
): Hono => {
  const api = new Hono();

  /** Works out which post, puzzle and player a request is for. */
  const readRequest = async (
    scope: RequestScope
  ): Promise<PostRequest | Failure> => {
    const { postId, postData, deps } = scope;
    if (!postId) {
      return fail(400, 'bad_request', 'postId is required');
    }
    const puzzle = await resolvePuzzle(deps.store, postId, postData);
    if (!puzzle) {
      return fail(404, 'not_found', 'This post has no puzzle');
    }
    return { puzzle, player: await scope.getPlayer(), postId };
  };

  api.get('/init', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      return c.json<InitResponse>(await getInit(scope.deps, request));
    } catch (error) {
      return serverError(c, 'Init', error);
    }
  });

  api.post('/start', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      return c.json<StartResponse>(await startAttempt(scope.deps, request));
    } catch (error) {
      return serverError(c, 'Start', error);
    }
  });

  api.post('/guess', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      const body: unknown = await c.req.json().catch(() => null);
      const guess = parseGuessBody(body);
      if (!guess) {
        return failed(
          c,
          fail(
            400,
            'bad_request',
            'Send one to six terns as { "terns": [[a, b, c], ...], "atMs": [ms, ...] }, each of three different card ids from 0 to 80 and with one time in ms for each'
          )
        );
      }
      const result = await submitGuess(scope.deps, { ...request, ...guess });
      if (!result.ok) return failed(c, result);
      return c.json<GuessResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Guess', error);
    }
  });

  api.get('/leaderboard', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      return c.json<LeaderboardResponse>(
        await getLeaderboard(scope.deps, request)
      );
    } catch (error) {
      return serverError(c, 'Leaderboard', error);
    }
  });

  api.get('/collection', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      return c.json<CollectionResponse>(
        await getCollection(scope.deps, { player: request.player })
      );
    } catch (error) {
      return serverError(c, 'Collection', error);
    }
  });

  api.get('/collection/results', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      const dates = (c.req.query('dates') ?? '')
        .slice(0, MAX_RAW_MESSAGE_LENGTH)
        .split(',');
      return c.json<CollectionResultsResponse>(
        await getCollectionResults(scope.deps, {
          player: request.player,
          dates,
        })
      );
    } catch (error) {
      return serverError(c, 'Collection results', error);
    }
  });

  // The places the app acts as the user, each only on an explicit tap: share, challenge, join.
  api.post('/share', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      const body = parseShareBody(await c.req.json().catch(() => null));
      if (!body) {
        return failed(
          c,
          fail(
            400,
            'bad_request',
            'Send { "message": string or null, "preview": string }'
          )
        );
      }
      const result = await shareTime(scope.deps, {
        ...request,
        ...body,
        postComment: scope.userActions.postComment,
      });
      if (!result.ok) return failed(c, result);
      return c.json<ShareResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Share', error);
    }
  });

  api.post('/challenge', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      const body = parseChallengeBody(await c.req.json().catch(() => null));
      if (!body) {
        return failed(
          c,
          fail(
            400,
            'bad_request',
            'Send { "username": string, "message": string or null, "preview": string, "confirmed"?: boolean }'
          )
        );
      }
      const result = await sendChallenge(scope.deps, {
        ...request,
        ...body,
        postTopLevelComment: scope.userActions.postTopLevelComment,
      });
      if (!result.ok) return failed(c, result);
      return c.json<ChallengeResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Challenge', error);
    }
  });

  api.post('/join', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      const result = await joinSubreddit(scope.deps, {
        player: request.player,
        subscribe: scope.userActions.subscribe,
      });
      if (!result.ok) return failed(c, result);
      return c.json<JoinResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Join', error);
    }
  });

  api.post('/sound', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(scope);
      if (isFailure(request)) return failed(c, request);
      const body: unknown = await c.req.json().catch(() => null);
      if (!isRecord(body) || typeof body['muted'] !== 'boolean') {
        return failed(c, fail(400, 'bad_request', 'Send { "muted": boolean }'));
      }
      const result = await saveSoundChoice(scope.deps, {
        player: request.player,
        muted: body['muted'],
      });
      if (!result.ok) return failed(c, result);
      return c.json<SoundResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Sound', error);
    }
  });

  // The in-app admin tools: each acts on the caller's own data, for admins only.
  const adminRoute = (
    path: string,
    what: string,
    act: (deps: Deps, puzzle: PuzzleRef, player: Player) => Promise<unknown>
  ) => {
    api.post(path, async (c) => {
      try {
        const scope = await resolve(c);
        const request = await readRequest(scope);
        if (isFailure(request)) return failed(c, request);
        const { player } = request;
        if (player === null || !isAdmin(scope.deps, player)) {
          return failed(c, fail(401, 'unauthorized', 'Admins only'));
        }
        await act(scope.deps, request.puzzle, player);
        return c.json<AdminResponse>({ status: 'ok' });
      } catch (error) {
        return serverError(c, what, error);
      }
    });
  };
  adminRoute('/admin/reset', 'Admin reset', (deps, puzzle, player) =>
    resetAttempt(deps, puzzle, player.id)
  );
  adminRoute(
    '/admin/sample-history',
    'Admin sample history',
    (deps, puzzle, player) => addSampleHistory(deps, puzzle, player.id)
  );
  adminRoute(
    '/admin/clear-sample-history',
    'Admin clear sample history',
    (deps, _puzzle, player) => clearSampleHistory(deps, player.id)
  );

  return api;
};
