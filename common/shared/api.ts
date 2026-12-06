// The HTTP contract between the client and the server. Every endpoint lives under /api.

/** A card is a number from 0 to 80. See cards.ts for how it maps to shape, colour, count and fill. */
export type CardId = number;

/** Three card ids in ascending order. */
export type TernIds = [CardId, CardId, CardId];

export type PuzzleInfo = {
  /** UTC date the board is generated from, as YYYY-MM-DD. */
  date: string;
  /** 1 for the first puzzle ever posted, 2 for the next, and so on. */
  number: number;
  /** True while this is the most recently posted puzzle. Only the current puzzle extends a streak. */
  isCurrent: boolean;
};

export type PlayerStats = {
  currentStreak: number;
  bestStreak: number;
  /** Fastest ranked time across all puzzles, or null before the first completion. */
  bestTimeMs: number | null;
  /** Number of puzzles completed. */
  played: number;
};

/**
 * The hint a player has showing: `shown` items of `tern` (its first, or its first two) are
 * marked on the board until that tern is found. See hints.ts.
 */
export type Hint = {
  tern: TernIds;
  shown: number;
};

export type LeaderboardEntry = {
  /** 1 is the fastest. */
  rank: number;
  username: string;
  /** The ranked time, which includes the penalty for each hint. */
  timeMs: number;
  /** How many hints the player took. */
  hints: number;
  isMe: boolean;
  /** The player's snoovatar image URL (https), or null when they have none or it is not known. */
  avatarUrl: string | null;
  /**
   * True for a player who has hidden themselves. Unless the row is the viewer's own, its
   * `username` is then "Hidden player" and its `avatarUrl` null.
   */
  hidden: boolean;
};

/**
 * How the finishing times of a puzzle are spread, in equal buckets. Bucket `i` covers the times
 * from `startMs + i * bucketMs` up to (not including) `startMs + (i + 1) * bucketMs`. There are
 * at most HISTOGRAM_MAX_BUCKETS buckets; `bucketMs` is a round width (5 s, 10 s, 15 s, 30 s,
 * 1 min, 2 min, 5 min and so on) and `startMs` a multiple of it.
 */
export type Histogram = {
  bucketMs: number;
  startMs: number;
  /** Finishers in each bucket. */
  counts: number[];
  /** Index of the viewer's bucket, or null if the viewer has not finished this puzzle. */
  mine: number | null;
};

/**
 * Where the viewer stands among everyone who finished the puzzle. Both parts are null while the
 * puzzle has fewer than MIN_PLAYERS_FOR_STATS finishers (the numbers would mean little), and
 * also when the puzzle has more finishers than the server reads (a few thousand).
 */
export type Standing = {
  /**
   * The whole-number percentage (0 to 100, rounded down) of the other finishers whom the viewer
   * was faster than. Null if the viewer has not finished or there are too few finishers.
   */
  percentile: number | null;
  histogram: Histogram | null;
};

export type Leaderboard = {
  /** The fastest players, in rank order. */
  top: LeaderboardEntry[];
  /** The current player's entry, or null if they have not completed this puzzle. */
  me: LeaderboardEntry | null;
  totalPlayers: number;
  /**
   * Computed when the leaderboard is read, so it changes as more players finish. Reading it
   * reads every score of the puzzle, which is cheap at the expected player counts.
   */
  standing: Standing;
};

// Split times: every place that carries `found` also carries `foundAtMs`, the same length and
// order, giving the milliseconds from the start of the attempt to when each tern was found, or
// null when that is not known (attempts recorded before split times existed). They are for
// display only and never affect ranking: the ranked time is the server's own `timeMs`.
//
// Hints: each hint a player takes adds HINT_PENALTY_MS to their clock at once, so every time
// here (`timeMs`, the split times, the elapsed time `serverNow - startedAt` plus the penalties)
// already includes the penalties, and `hints` says how many there were.

/** Where the current player stands on this post's puzzle. Only the first attempt is tracked. */
export type Attempt =
  | { status: 'not_started' }
  | {
      status: 'in_progress';
      board: CardId[];
      found: TernIds[];
      /** Split time of each tern in `found`, or null if unknown. */
      foundAtMs: (number | null)[];
      /** Server clock, in ms since the epoch, when the attempt started. */
      startedAt: number;
      /** Server clock when this response was built, so the client can resume its timer. */
      serverNow: number;
      /** How many hints the player has taken; each adds HINT_PENALTY_MS to the elapsed time. */
      hints: number;
      /** The hint showing, or null if none was taken or its tern has been found. */
      hint: Hint | null;
    }
  | {
      status: 'completed';
      board: CardId[];
      /** In the order the player found them. */
      found: TernIds[];
      /** Split time of each tern in `found`, or null if unknown. The last equals `timeMs`. */
      foundAtMs: (number | null)[];
      timeMs: number;
      /** How many hints the player took; their penalties are part of `timeMs`. */
      hints: number;
      /** Rank now, which can worsen as faster players finish. */
      rank: number;
      /**
       * Percentage of the other finishers this time beat (see Standing.percentile), as of this
       * response. Null while the puzzle has fewer than MIN_PLAYERS_FOR_STATS finishers.
       */
      percentile: number | null;
      /** True if this completion beat the player's earlier best time (a first completion does not). */
      newBest: boolean;
      /** True once the player has commented their time on this post. */
      shared: boolean;
    };

/** GET /api/init */
export type InitResponse = {
  puzzle: PuzzleInfo;
  /** Null for logged-out visitors, who can play but are never ranked. */
  username: string | null;
  attempt: Attempt;
  /** Null for logged-out visitors. */
  stats: PlayerStats | null;
  /** How many players have completed this puzzle. */
  totalPlayers: number;
  /** False when this post has no pinned comment to reply to, so times cannot be shared on it. */
  shareAvailable: boolean;
  /** The server's clock when this response was built, in ms since the epoch. */
  serverNow: number;
  /** When the next puzzle posts (the next 10:00 UTC after `serverNow`), in ms since the epoch. */
  nextPuzzleAt: number;
  /** True once the player has joined the subreddit through POST /api/join. False when logged out. */
  joined: boolean;
  /** The challenges the player has sent on this puzzle, oldest first. Empty when logged out. */
  challenges: ChallengeInfo[];
  /** How many more challenges the player may send on this puzzle (0 when logged out). */
  challengesLeft: number;
  /** Players who have challenged the viewer on this puzzle, oldest first. Empty when logged out. */
  challengedBy: IncomingChallenge[];
  /**
   * Whether the player has turned the sounds off (see POST /api/sound), so the choice follows
   * them to every device. Null when logged out or before they have chosen.
   */
  muted: boolean | null;
  /**
   * Whether the player has hidden the timer while playing (see POST /api/timer). The time is
   * measured and ranked all the same. Null when logged out or before they have chosen.
   */
  timerHidden: boolean | null;
  /** True for the few players who get the in-app admin tools (see POST /api/admin/...). */
  admin: boolean;
};

/** One challenge the player sent, from the sender's point of view. */
export type ChallengeInfo = {
  /** The challenged player's username, without `u/`. */
  username: string;
  /**
   * `pending` until the challenged player finishes the puzzle, then `won` (the sender was
   * faster), `lost` or `tied`. Times are compared at the tenth of a second shown on screen.
   */
  result: 'pending' | 'won' | 'lost' | 'tied';
  /** The challenged player's time, once they have finished. */
  theirTimeMs: number | null;
  /** The challenged player's snoovatar URL, or null when they have none or it is not known. */
  avatarUrl: string | null;
};

/** A challenge sent to the viewer by another player. */
export type IncomingChallenge = {
  /** The challenger's username, without `u/`. */
  username: string;
  /** The challenger's time on this puzzle. */
  timeMs: number;
  /** The challenger's snoovatar URL, or null when they have none or it is not known. */
  avatarUrl: string | null;
};

/**
 * POST /api/start
 * Starts the player's ranked attempt and reveals the board. Calling it again returns the same
 * attempt. For a logged-out visitor nothing is stored and `found` is always empty.
 */
export type StartResponse = {
  board: CardId[];
  found: TernIds[];
  /** Split time of each tern in `found`, or null if unknown. */
  foundAtMs: (number | null)[];
  startedAt: number;
  serverNow: number;
  /** As in Attempt (in progress). Always 0 and null for a logged-out visitor. */
  hints: number;
  hint: Hint | null;
};

/**
 * POST /api/hint
 * Takes a hint on the player's ranked attempt: marks one more item (see `nextHint` in hints.ts)
 * and adds HINT_PENALTY_MS to their time. `found` is every tern the client has found, including
 * any the server has not confirmed yet, so the hint is never for one of those; terns that are
 * not on the board are ignored. `have` is how many hints the client knows it has taken: when the
 * server has recorded a different number (a repeated request whose answer was lost), nothing is
 * taken and the answer is the recorded state. Nothing is taken either when there is no further
 * hint to give. A logged-out visitor's hints are worked out in the browser.
 * Failures: 401 `unauthorized`, 409 `not_started`, 409 `already_completed`.
 */
export type HintRequest = {
  found: TernIds[];
  have: number;
};

export type HintResponse = {
  /** How many hints the player has taken on this attempt, after this request. */
  hints: number;
  /** The hint now showing, or null. */
  hint: Hint | null;
};

/**
 * POST /api/guess
 * Carries every tern the client has found and not yet had confirmed, oldest first (1 to 6 of
 * them), so one slow request never delays the terns found after it. The client only sends terns
 * it has already checked locally.
 *
 * `atMs[i]` is the client's own stopwatch reading (milliseconds from the start of the attempt) at
 * the moment it found `terns[i]`, and the two arrays must have the same length. The server does
 * not trust the readings: it clamps each one between the previous split and its own elapsed time,
 * and the sixth tern's split is the server's `timeMs`. Split times are for display only and never
 * affect ranking.
 */
export type GuessRequest = {
  terns: TernIds[];
  atMs: number[];
};

export type GuessResult = 'found' | 'already_found' | 'not_a_tern';

export type Completion = {
  timeMs: number;
  /** How many hints the player took; their penalties are part of `timeMs`. */
  hints: number;
  rank: number;
  totalPlayers: number;
  /** See Attempt (completed): the percentage of other finishers beaten, or null. */
  percentile: number | null;
  /** True if this completion beat the player's earlier best time (a first completion does not). */
  newBest: boolean;
  stats: PlayerStats;
};

export type GuessResponse = {
  /** One result per tern in the request, in the same order. */
  results: GuessResult[];
  /** Every tern the server has recorded for this attempt, in the order found. */
  found: TernIds[];
  /** Split time of each tern in `found`, or null if unknown. */
  foundAtMs: (number | null)[];
  /** Set once all six terns are recorded. */
  completed: Completion | null;
};

/** GET /api/leaderboard */
export type LeaderboardResponse = Leaderboard;

/** One puzzle in a player's collection, finished or not. */
export type CollectionPuzzle = {
  /** The puzzle's date, as YYYY-MM-DD; the board is generated from it. */
  date: string;
  /** The puzzle's number, as in PuzzleInfo. */
  number: number;
  /** The Reddit post the puzzle is played in, or null when it has none to open. */
  postId: string | null;
  /** True if the player has finished the puzzle; its result is asked for separately. */
  finished: boolean;
};

/**
 * GET /api/collection
 * Every puzzle that has been posted, oldest first, each saying whether the player has finished
 * it. Empty for a logged-out visitor. It is the same for every post, but like the other
 * endpoints it is only answered for a post that has a puzzle.
 */
export type CollectionResponse = {
  puzzles: CollectionPuzzle[];
};

/** A player's result on a puzzle they finished, as stored: it never changes afterwards. */
export type CollectionResult = {
  /** The puzzle's date, as in CollectionPuzzle. */
  date: string;
  /** The player's ranked time. */
  timeMs: number;
  /** How many hints the player took. */
  hints: number;
  /** The six terns, in the order the player found them. */
  found: TernIds[];
  /** Split time of each tern in `found`, or null if unknown. The last equals `timeMs`. */
  foundAtMs: (number | null)[];
};

/**
 * GET /api/collection/results?dates=2026-11-30,2026-12-01
 * The player's results on the puzzles of the given dates (at most 60 in one request; the rest
 * are ignored), for the ones they have finished. A date that is not a puzzle the player finished
 * has no entry. Empty for a logged-out visitor.
 */
export type CollectionResultsResponse = {
  results: CollectionResult[];
};

/**
 * POST /api/share
 * Comments the player's result on the post, as the player, as a reply to the app's stickied
 * comment. `preview` is the exact text the player was shown, built with `shareCommentText`.
 * The server builds the text again from current data and posts it only if it equals `preview`;
 * otherwise nothing is posted and the answer is HTTP 409 `share_changed` with the new text in
 * `detail` (the rank or percentile moved), so the client can show it and ask again. `message`
 * is the optional note from the player (null for none); the server cleans it with
 * `cleanMessage`, so the client should pass the same raw text it passed to `shareCommentText`.
 */
export type ShareRequest = {
  message: string | null;
  preview: string;
};

export type ShareResponse = {
  status: 'ok';
};

/**
 * POST /api/join
 * Subscribes the player to the subreddit, as the player, and remembers that they did (Reddit
 * cannot be asked). Safe to repeat. Logged out: HTTP 401 `unauthorized`.
 */
export type JoinResponse = {
  status: 'ok';
};

/**
 * POST /api/challenge
 * Posts a top-level comment on the post, as the player, calling out one other player. The
 * player must have finished the puzzle. `username` may carry a leading `u/` or `/u/`.
 * `message` is optional; `preview` is the exact text shown, built with `challengeCommentText`,
 * and is checked as for POST /api/share (HTTP 409 `share_changed` with the new text in `detail`).
 * Failures: 400 `bad_request` (malformed name, or the player's own name), 400 `unknown_user`,
 * 401 `unauthorized`, 409 `not_started` (puzzle not finished), 409 `challenge_limit`,
 * 409 `already_challenged`, 409 `share_unavailable` (Reddit refused the comment).
 * When the challenged user has already finished the puzzle, nothing is posted unless
 * `confirmed` is true: 409 `already_finished`, with their time in milliseconds in `detail`.
 */
export type ChallengeRequest = {
  username: string;
  message: string | null;
  preview: string;
  /** True once the player has been told the user already finished and wants to post anyway. */
  confirmed?: boolean;
};

export type ChallengeResponse = {
  status: 'ok';
  /** The player's challenges on this puzzle after this one, as in InitResponse. */
  challenges: ChallengeInfo[];
  challengesLeft: number;
};

/**
 * POST /api/sound
 * Remembers whether the player has the sounds off. Logged out: HTTP 401 `unauthorized` (the
 * choice then stays on the device only).
 */
export type SoundRequest = {
  muted: boolean;
};

export type SoundResponse = {
  status: 'ok';
};

/**
 * POST /api/timer
 * Remembers whether the player has the timer hidden while playing. Logged out: HTTP 401
 * `unauthorized` (the choice then stays on the device only).
 */
export type TimerRequest = {
  hidden: boolean;
};

export type TimerResponse = {
  status: 'ok';
};

/**
 * POST /api/leaderboard/hidden
 * Hides the player's name on every leaderboard (`true`) or shows it again (`false`). Their rows
 * stay, with their place and time; other players are sent them as "Hidden player" with no
 * avatar. Needs a login.
 */
export type HiddenRequest = {
  hidden: boolean;
};

export type HiddenResponse = {
  status: 'ok';
  hidden: boolean;
};

/**
 * POST /api/client-error
 * Reports a problem in the player's browser so that it reaches the server's log: `where` is the
 * kind (`render`, `window`, `promise`, `response`), `message` what went wrong and `stack` the
 * stack trace when there is one. Always answers HTTP 200 `{ status: 'ok' }`, logged in or not.
 */
export type ClientErrorRequest = {
  where: string;
  message: string;
  stack?: string;
};

/**
 * POST /api/admin/reset, POST /api/admin/remove-player
 * The in-app admin tools. Anyone who is not an admin (see InitResponse.admin) gets HTTP 401
 * `unauthorized`.
 * - `reset` removes the caller's attempt on this post's puzzle, as the moderator menu item does.
 * - `remove-player` takes a RemovePlayerRequest and removes everything stored for that player,
 *   as happens when a Reddit account is deleted: their times stay on the leaderboards as
 *   "[deleted]". It answers HTTP 404 `not_found` when no player and no Reddit user has the
 *   name. It cannot be undone.
 */
export type RemovePlayerRequest = {
  /** The player's username, with or without a leading `u/`. Case does not matter. */
  username: string;
};

export type AdminResponse = {
  status: 'ok';
};

/**
 * Why a request failed. `retry` means nothing was changed and the same request may be sent again
 * (it is always paired with HTTP 503); every other code is final for that request.
 */
export const ERROR_CODES = [
  'retry',
  'bad_request',
  'unauthorized',
  'not_found',
  'not_started',
  'already_completed',
  'already_shared',
  'share_unavailable',
  /** The text the server would post differs from the `preview` sent; `detail` has the new text. */
  'share_changed',
  /** The challenged username is not a Reddit user. */
  'unknown_user',
  /** The player has used all their challenges for this puzzle. */
  'challenge_limit',
  /** The player has already challenged that user on this puzzle. */
  'already_challenged',
  /** The challenged user has already finished the puzzle; `detail` has their time in ms. */
  'already_finished',
  'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Body of any non-2xx response. */
export type ErrorResponse = {
  status: 'error';
  code: ErrorCode;
  message: string;
  /**
   * Extra data for some codes: for `share_changed`, the text the server would post now; for
   * `already_finished`, the challenged user's time in milliseconds.
   */
  detail?: string;
};
