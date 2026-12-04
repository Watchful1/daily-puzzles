/**
 * The longest time a puzzle can take, in ms. A player who finishes later than this after starting
 * gets exactly this time, and it is written as "over an hour" rather than as a time.
 */
export const MAX_TIME_MS = 3_600_000;

/** How many players the leaderboard lists before the viewer's own entry. */
export const LEADERBOARD_SIZE = 50;

/**
 * The fewest finishers a puzzle needs before the app shows statistics about the field (the
 * percentile and the time histogram). Below this they would say little, so they are null.
 */
export const MIN_PLAYERS_FOR_STATS = 5;

/** The most histogram buckets the standing shows. */
export const HISTOGRAM_MAX_BUCKETS = 10;

/** The most challenges one player can send on one puzzle. */
export const MAX_CHALLENGES_PER_PUZZLE = 3;

/** The longest optional message, in characters, on a share or challenge comment (after cleaning). */
export const MAX_MESSAGE_LENGTH = 200;

/** Reddit usernames are 3 to 20 characters of letters, digits, `_` and `-`. */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

/**
 * The most results one request to /api/collection/results answers with; the client asks for no
 * more at a time.
 */
export const COLLECTION_RESULTS_LIMIT = 60;
