/** How many times a read-modify-write transaction is tried before giving up. */
export const MAX_TRANSACTION_ATTEMPTS = 5;

/** Leaderboard scores are `timeMs + finishOrder / SCORE_ORDER_SCALE`. */
export const SCORE_ORDER_SCALE = 1_000_000;

/**
 * The most finishers whose scores are read to work out a puzzle's standing. A puzzle with more
 * has no percentile or histogram (they come back null), which keeps one request's work bounded.
 */
export const STANDING_MAX_ENTRIES = 3000;

/** The longest raw request message the server looks at before cleaning it. */
export const MAX_RAW_MESSAGE_LENGTH = 2000;

/** The most finished puzzles one collection request returns. */
export const COLLECTION_LIMIT = 60;

/** The Reddit usernames, in lower case, that get the in-app admin tools on Reddit. */
export const ADMIN_USERNAMES: readonly string[] = ['watchful1'];

/** How many sample puzzles the admin tool adds to a collection. */
export const SAMPLE_HISTORY_COUNT = 30;
