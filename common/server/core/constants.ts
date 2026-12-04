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

/**
 * The most entries read from a player's index of finished puzzles: far more than there are
 * puzzles.
 */
export const DONE_INDEX_MAX = 100_000;

/** The Reddit usernames, in lower case, that get the in-app admin tools on Reddit. */
export const ADMIN_USERNAMES: readonly string[] = ['watchful1'];

/** How many sample puzzles the admin tool adds to a collection. */
export const SAMPLE_HISTORY_COUNT = 30;

/** The fewest players one run of the sweep for deleted accounts asks Reddit about. */
export const SWEEP_BATCH = 50;

/** The most players one run of the sweep asks Reddit about. */
export const SWEEP_BATCH_MAX = 300;

/**
 * How many runs a lap through every player may take: a week of hourly runs. A run takes more
 * than SWEEP_BATCH players when a lap would otherwise be longer.
 */
export const SWEEP_LAP_RUNS = 24 * 7;

/** How many accounts the sweep asks Reddit about at once. */
export const SWEEP_PARALLEL = 5;

/**
 * How long an account must stay gone before the sweep removes its data: two weeks, which
 * outlasts a short suspension and, with a lap of a week, keeps removal inside a month.
 */
export const SWEEP_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

/** The most players one run of the sweep removes; the rest wait for a later lap. */
export const SWEEP_MAX_DELETIONS = 5;
