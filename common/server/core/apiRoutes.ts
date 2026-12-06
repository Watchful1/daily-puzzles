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
  HiddenResponse,
  HintResponse,
  InitResponse,
  JoinResponse,
  LeaderboardResponse,
  ShareResponse,
  SoundResponse,
  StartResponse,
  TimerResponse,
} from '../../shared/api.ts';
import { removePlayer, resetAttempt } from './admin.ts';
import { getCollection, getCollectionResults } from './collection.ts';
import {
  getInit,
  getLeaderboard,
  shareTime,
  startAttempt,
  submitGuess,
  takeHint,
} from './game.ts';
import { MAX_RAW_MESSAGE_LENGTH } from './constants.ts';
import {
  parseChallengeBody,
  parseGuessBody,
  parseHintBody,
  parseShareBody,
} from './parse.ts';
import { resolvePuzzle } from './puzzles.ts';
import type { UserActions } from './redditActions.ts';
import {
  joinSubreddit,
  saveLeaderboardChoice,
  saveSoundChoice,
  saveTimerChoice,
  sendChallenge,
} from './social.ts';
import { normalizeUsername } from '../../shared/format.ts';
import { isRecord } from '../../shared/guards.ts';
import { fail, isAdmin } from './types.ts';
import { logError, logEvent } from './log.ts';
import type { LogFields } from './log.ts';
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

const isFailure = (
  value: PostRequest | { target?: string } | Failure
): value is Failure => 'ok' in value;

/** Who and what each request is about, once known, for its log lines. */
const subjects = new WeakMap<Context, LogFields>();

/** The fields every log line of a request starts with. */
const about = (c: Context): LogFields => ({
  path: c.req.path,
  ...subjects.get(c),
});

/** Logs a refused request (`api_fail`) and answers with its error. */
const failed = (c: Context, failure: Failure) => {
  const fields = {
    ...about(c),
    status: failure.status,
    code: failure.code,
    message: failure.message,
  };
  if (failure.status >= 500) logError('api_fail', undefined, fields);
  else logEvent('api_fail', fields);
  return c.json<ErrorResponse>(
    errorBody(failure.code, failure.message, failure.detail),
    failure.status
  );
};

/** Logs an exception (`api_error`) and turns it into a 500 response. */
const serverError = (c: Context, what: string, error: unknown) => {
  logError('api_error', error, { ...about(c), what });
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
    c: Context,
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
    const player = await scope.getPlayer();
    subjects.set(c, {
      user: player?.id,
      name: player?.name,
      puzzle: puzzle.number,
      post: postId,
    });
    return { puzzle, player, postId };
  };

  api.get('/init', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
      if (isFailure(request)) return failed(c, request);
      return c.json<InitResponse>(await getInit(scope.deps, request));
    } catch (error) {
      return serverError(c, 'Init', error);
    }
  });

  api.post('/start', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
      if (isFailure(request)) return failed(c, request);
      const started = await startAttempt(scope.deps, request);
      if (request.player !== null) {
        logEvent('start', { ...about(c), startedAt: started.startedAt });
      }
      return c.json<StartResponse>(started);
    } catch (error) {
      return serverError(c, 'Start', error);
    }
  });

  api.post('/guess', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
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
      const { results, found, completed } = result.value;
      logEvent('guess', {
        ...about(c),
        results: results.join(','),
        found: found.length,
      });
      if (completed !== null && results.includes('found')) {
        logEvent('finish', {
          ...about(c),
          timeMs: completed.timeMs,
          hints: completed.hints,
          rank: completed.rank,
          players: completed.totalPlayers,
          streak: completed.stats.currentStreak,
        });
      }
      return c.json<GuessResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Guess', error);
    }
  });

  api.post('/hint', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
      if (isFailure(request)) return failed(c, request);
      const body = parseHintBody(await c.req.json().catch(() => null));
      if (!body) {
        return failed(
          c,
          fail(
            400,
            'bad_request',
            'Send { "found": [[a, b, c], ...], "have": number of hints taken }'
          )
        );
      }
      const result = await takeHint(scope.deps, { ...request, ...body });
      if (!result.ok) return failed(c, result);
      const { hints, hint } = result.value;
      logEvent('hint', {
        ...about(c),
        hints,
        taken: hints > body.have,
        shown: hint?.shown ?? 0,
      });
      return c.json<HintResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Hint', error);
    }
  });

  api.get('/leaderboard', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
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
      const request = await readRequest(c, scope);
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
      const request = await readRequest(c, scope);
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
      const request = await readRequest(c, scope);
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
      logEvent('share', about(c));
      return c.json<ShareResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Share', error);
    }
  });

  api.post('/challenge', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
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
      logEvent('challenge', {
        ...about(c),
        to: body.username,
        left: result.value.challengesLeft,
      });
      return c.json<ChallengeResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Challenge', error);
    }
  });

  api.post('/join', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
      if (isFailure(request)) return failed(c, request);
      const result = await joinSubreddit(scope.deps, {
        player: request.player,
        subscribe: scope.userActions.subscribe,
      });
      if (!result.ok) return failed(c, result);
      logEvent('join', about(c));
      return c.json<JoinResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Join', error);
    }
  });

  api.post('/sound', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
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

  api.post('/timer', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
      if (isFailure(request)) return failed(c, request);
      const body: unknown = await c.req.json().catch(() => null);
      if (!isRecord(body) || typeof body['hidden'] !== 'boolean') {
        return failed(
          c,
          fail(400, 'bad_request', 'Send { "hidden": boolean }')
        );
      }
      const result = await saveTimerChoice(scope.deps, {
        player: request.player,
        hidden: body['hidden'],
      });
      if (!result.ok) return failed(c, result);
      return c.json<TimerResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Timer choice', error);
    }
  });

  api.post('/leaderboard/hidden', async (c) => {
    try {
      const scope = await resolve(c);
      const request = await readRequest(c, scope);
      if (isFailure(request)) return failed(c, request);
      const body: unknown = await c.req.json().catch(() => null);
      if (!isRecord(body) || typeof body['hidden'] !== 'boolean') {
        return failed(
          c,
          fail(400, 'bad_request', 'Send { "hidden": boolean }')
        );
      }
      const result = await saveLeaderboardChoice(scope.deps, {
        player: request.player,
        hidden: body['hidden'],
      });
      if (!result.ok) return failed(c, result);
      logEvent('leaderboard_hidden', { ...about(c), hidden: body['hidden'] });
      return c.json<HiddenResponse>(result.value);
    } catch (error) {
      return serverError(c, 'Leaderboard choice', error);
    }
  });

  // A crash or an unexpected answer in the player's browser, sent so that it reaches the logs.
  // It always answers 200 and never needs a puzzle or a login.
  api.post('/client-error', async (c) => {
    try {
      const scope = await resolve(c);
      const body: unknown = await c.req.json().catch(() => null);
      const text = (key: string, max: number): string | undefined => {
        const value = isRecord(body) ? body[key] : undefined;
        return typeof value === 'string' ? value.slice(0, max) : undefined;
      };
      const player = await scope.getPlayer().catch(() => null);
      logError('client_error', undefined, {
        user: player?.id,
        name: player?.name,
        post: scope.postId,
        where: text('where', 60),
        message: text('message', 300),
        stack: text('stack', 1200),
      });
    } catch (error) {
      logError('api_error', error, { ...about(c), what: 'Client error' });
    }
    return c.json({ status: 'ok' });
  });

  // The in-app admin tools, for admins only. `act` gets the request's JSON body and may refuse
  // the request; `target` in the log line is the player a tool acted on, when not the caller.
  const adminRoute = (
    path: string,
    what: string,
    act: (
      deps: Deps,
      puzzle: PuzzleRef,
      player: Player,
      body: unknown
    ) => Promise<Failure | { target?: string }>
  ) => {
    api.post(path, async (c) => {
      try {
        const scope = await resolve(c);
        const request = await readRequest(c, scope);
        if (isFailure(request)) return failed(c, request);
        const { player } = request;
        if (player === null || !isAdmin(scope.deps, player)) {
          return failed(c, fail(401, 'unauthorized', 'Admins only'));
        }
        const body: unknown = await c.req.json().catch(() => null);
        const done = await act(scope.deps, request.puzzle, player, body);
        if (isFailure(done)) return failed(c, done);
        logEvent('admin', { ...about(c), what, target: done.target });
        return c.json<AdminResponse>({ status: 'ok' });
      } catch (error) {
        return serverError(c, what, error);
      }
    });
  };
  adminRoute('/admin/reset', 'Admin reset', async (deps, puzzle, player) => {
    await resetAttempt(deps, puzzle, player.id);
    return {};
  });
  adminRoute(
    '/admin/remove-player',
    'Admin remove player',
    async (deps, _puzzle, _player, body) => {
      const raw = isRecord(body) ? body['username'] : undefined;
      const username = typeof raw === 'string' ? normalizeUsername(raw) : null;
      if (username === null) {
        return fail(400, 'bad_request', 'Send { "username": string }');
      }
      if (!(await removePlayer(deps, username))) {
        return fail(
          404,
          'not_found',
          `No player or Reddit user called ${username}`
        );
      }
      return { target: username };
    }
  );

  return api;
};
