// Chooses which leaderboard rows to show: the fastest players, paged to fit, with the player's
// own row.
import type { Leaderboard, LeaderboardEntry } from '../../shared/api.ts';
import { LEADERBOARD_SIZE } from '../../shared/constants.ts';

/** Height of one leaderboard row, in pixels. */
export const LEADERBOARD_ROW_HEIGHT = 28;
/** Height of the Prev / Next row shown when the rows need more than one page. */
export const LEADERBOARD_PAGER_HEIGHT = 44;

export type LeaderboardPages = {
  /** The top rows, split into pages that each fit the height. */
  pages: LeaderboardEntry[][];
  /** The player's own row, pinned under every page that does not already show it. */
  me: LeaderboardEntry | null;
};

const isMeRow = (row: LeaderboardEntry, me: LeaderboardEntry): boolean =>
  row.isMe || row.rank === me.rank;

/**
 * Splits the fastest players into pages that fit in `height` pixels, leaving a row for the player's own
 * entry. One page needs no pager; more pages reserve room for the Prev / Next row.
 */
export const leaderboardPages = (
  board: Leaderboard,
  height: number
): LeaderboardPages => {
  const rows = board.top.slice(0, LEADERBOARD_SIZE);
  const me = board.me;
  const capacity = Math.floor(height / LEADERBOARD_ROW_HEIGHT);
  const pinned = me !== null && !rows.some((row) => isMeRow(row, me));
  if (rows.length + (pinned ? 1 : 0) <= capacity) {
    return { pages: [rows], me: pinned ? me : null };
  }
  const perPage = Math.max(
    1,
    Math.floor((height - LEADERBOARD_PAGER_HEIGHT) / LEADERBOARD_ROW_HEIGHT) -
      (me !== null ? 1 : 0)
  );
  const pages: LeaderboardEntry[][] = [];
  for (let i = 0; i < rows.length; i += perPage) {
    pages.push(rows.slice(i, i + perPage));
  }
  return { pages, me };
};

/** True when the player's row is already one of `rows`. */
export const showsMe = (
  rows: readonly LeaderboardEntry[],
  me: LeaderboardEntry
): boolean => rows.some((row) => isMeRow(row, me));

/** The page that lists the player, or the first page when none does. */
export const pageOfMe = (pages: LeaderboardPages): number => {
  const me = pages.me;
  if (me === null) return 0;
  const index = pages.pages.findIndex((rows) => showsMe(rows, me));
  return Math.max(0, index);
};
