// The only module that talks to the server. Returns the types from src/shared/api.ts.
import type {
  AdminResponse,
  ChallengeRequest,
  ChallengeResponse,
  CollectionResponse,
  CollectionResultsResponse,
  ErrorCode,
  GuessRequest,
  GuessResponse,
  InitResponse,
  JoinResponse,
  LeaderboardResponse,
  RemovePlayerRequest,
  ShareRequest,
  ShareResponse,
  HiddenRequest,
  HiddenResponse,
  HintRequest,
  HintResponse,
  SoundRequest,
  SoundResponse,
  StartResponse,
  TernIds,
  TimerRequest,
  TimerResponse,
} from '../shared/api.ts';
import { isRecord } from '../shared/guards.ts';
import type { Guard } from './logic/guards.ts';
import {
  isAdminResponse,
  isChallengeResponse,
  isCollectionResponse,
  isCollectionResultsResponse,
  isErrorResponse,
  isGuessResponse,
  isInitResponse,
  isJoinResponse,
  isLeaderboardResponse,
  isShareResponse,
  isHiddenResponse,
  isHintResponse,
  isSoundResponse,
  isStartResponse,
  isTimerResponse,
} from './logic/guards.ts';
import { isRetryableFailure } from './logic/retry.ts';

/** How long one request may take before it is abandoned and treated as a retryable failure. */
export const REQUEST_TIMEOUT_MS = 12000;
/** Guess requests get a shorter limit so a stalled one is retried quickly. */
export const GUESS_TIMEOUT_MS = 5000;

export class ApiError extends Error {
  /** HTTP status, or null when no response arrived. */
  readonly status: number | null;
  /** The server's error code, when the response body carried one. */
  readonly code: ErrorCode | null;
  /** The server's `detail` (for `share_changed`, the text it would post now), or null. */
  readonly detail: string | null;
  /** True when trying the same request again could succeed. */
  readonly retryable: boolean;

  constructor(
    message: string,
    status: number | null,
    code: ErrorCode | null,
    detail: string | null = null
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.retryable = isRetryableFailure(status, code);
  }
}

export const isRetryableError = (error: unknown): boolean =>
  error instanceof ApiError && error.retryable;

/** The server's error code for a failed request, or null. */
export const errorCode = (error: unknown): ErrorCode | null =>
  error instanceof ApiError ? error.code : null;

/** The server's `detail` for a failed request, or null. */
export const errorDetail = (error: unknown): string | null =>
  error instanceof ApiError ? error.detail : null;

/** True for the server's own 'internal' error (HTTP 500). */
export const isInternalError = (error: unknown): boolean =>
  errorCode(error) === 'internal';

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong.';

const request = async <T>(
  path: string,
  guard: Guard<T>,
  body?: unknown,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const timedOut = () =>
    new ApiError('The server took too long to respond.', null, null);
  try {
    let response: Response;
    try {
      response = await fetch(
        path,
        body === undefined
          ? { signal: controller.signal }
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              signal: controller.signal,
            }
      );
    } catch {
      throw controller.signal.aborted
        ? timedOut()
        : new ApiError('Could not reach the server.', null, null);
    }

    const payload: unknown = await response.json().catch(() => null);
    if (controller.signal.aborted) throw timedOut();

    if (!response.ok) {
      const message =
        isRecord(payload) && typeof payload['message'] === 'string'
          ? payload['message']
          : `Request failed (${response.status}).`;
      throw new ApiError(
        message,
        response.status,
        isErrorResponse(payload) ? payload.code : null,
        isRecord(payload) && typeof payload['detail'] === 'string'
          ? payload['detail']
          : null
      );
    }
    if (!guard(payload)) {
      reportClientError('response', `Unexpected response from ${path}`);
      throw new ApiError(
        'The server sent an unexpected response.',
        response.status,
        null
      );
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
};

/** How many problems one page load reports, so a loop of errors cannot flood the server. */
const MAX_ERROR_REPORTS = 3;
let errorReports = 0;

/**
 * Tells the server about a problem in the browser, so that it reaches the app's logs: `where`
 * is the kind of problem, `problem` what was thrown or a description. It never throws and never
 * waits for the answer.
 */
export const reportClientError = (where: string, problem: unknown): void => {
  if (errorReports >= MAX_ERROR_REPORTS) return;
  errorReports += 1;
  const isError = problem instanceof Error;
  const body = {
    where,
    message: isError ? `${problem.name}: ${problem.message}` : String(problem),
    stack: isError ? problem.stack : undefined,
  };
  void fetch('/api/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => undefined);
};

/** Reports errors nothing else catches, from now on. Called once when the app starts. */
export const watchForErrors = (): void => {
  window.addEventListener('error', (event) => {
    reportClientError('window', event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportClientError('promise', event.reason);
  });
};

export const getInit = (): Promise<InitResponse> =>
  request('/api/init', isInitResponse);

export const startAttempt = (): Promise<StartResponse> =>
  request('/api/start', isStartResponse, {});

/**
 * Sends every tern not yet confirmed, oldest first, in one request, with the stopwatch reading at
 * which each was found.
 */
export const sendGuesses = (
  terns: TernIds[],
  atMs: number[]
): Promise<GuessResponse> => {
  const body: GuessRequest = { terns, atMs };
  return request('/api/guess', isGuessResponse, body, GUESS_TIMEOUT_MS);
};

/**
 * Takes a hint on the ranked attempt. `found` is every tern found so far, confirmed or not, and
 * `have` the number of hints already taken, so a repeated request never takes a second one.
 */
export const takeHint = (
  found: TernIds[],
  have: number
): Promise<HintResponse> => {
  const body: HintRequest = { found, have };
  return request('/api/hint', isHintResponse, body, GUESS_TIMEOUT_MS);
};

export const getLeaderboard = (): Promise<LeaderboardResponse> =>
  request('/api/leaderboard', isLeaderboardResponse);

/** Posts the share comment if the server's text equals `preview` (see ShareRequest). */
export const shareTime = (
  message: string | null,
  preview: string
): Promise<ShareResponse> => {
  const body: ShareRequest = { message, preview };
  return request('/api/share', isShareResponse, body);
};

/** Subscribes the player to the subreddit. Sent only after the player taps Join. */
export const joinSubreddit = (): Promise<JoinResponse> =>
  request('/api/join', isJoinResponse, {});

/**
 * Posts the challenge comment if the server's text equals `preview` (see ChallengeRequest).
 * `message` is the player's raw note, as given to `challengeCommentText`. `confirmed` posts even
 * though the user has already finished the puzzle.
 */
export const sendChallenge = (
  username: string,
  message: string | null,
  preview: string,
  confirmed: boolean
): Promise<ChallengeResponse> => {
  const body: ChallengeRequest = { username, message, preview, confirmed };
  return request('/api/challenge', isChallengeResponse, body);
};

/** Saves whether the player has the sounds off. Refused when logged out. */
export const saveSoundChoice = (muted: boolean): Promise<SoundResponse> => {
  const body: SoundRequest = { muted };
  return request('/api/sound', isSoundResponse, body);
};

/** Saves whether the player has the timer hidden while playing. Refused when logged out. */
export const saveTimerChoice = (hidden: boolean): Promise<TimerResponse> => {
  const body: TimerRequest = { hidden };
  return request('/api/timer', isTimerResponse, body);
};

/** Hides the player from every leaderboard, or shows them again. Refused when logged out. */
export const saveHiddenChoice = (hidden: boolean): Promise<HiddenResponse> => {
  const body: HiddenRequest = { hidden };
  return request('/api/leaderboard/hidden', isHiddenResponse, body);
};

/** The puzzles the player has finished, newest first. */
export const getCollection = (): Promise<CollectionResponse> =>
  request('/api/collection', isCollectionResponse);

/** The player's results on the puzzles of these dates; the server answers for at most 60. */
export const getCollectionResults = (
  dates: readonly string[]
): Promise<CollectionResultsResponse> =>
  request(
    `/api/collection/results?dates=${dates.join(',')}`,
    isCollectionResultsResponse
  );

// The in-app admin tools. The server refuses them to anyone who is not an admin.

/** Removes the player's own attempt on this puzzle. */
export const adminReset = (): Promise<AdminResponse> =>
  request('/api/admin/reset', isAdminResponse, {});

/** Removes everything stored for the named player. It cannot be undone. */
export const adminRemovePlayer = (username: string): Promise<AdminResponse> => {
  const body: RemovePlayerRequest = { username };
  return request('/api/admin/remove-player', isAdminResponse, body);
};
