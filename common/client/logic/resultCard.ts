// The text and row choices of the results card: pure, so they can be tested without a browser.
import type { AppInfo } from '../../shared/apps.ts';
import {
  GREEN_TERN_MS,
  ORANGE_TERN_MS,
  ternSquares,
  YELLOW_TERN_MS,
} from '../../shared/format.ts';
import type { PlayerStats } from '../../shared/api.ts';

/** Shown in place of the countdown once the next puzzle is out. */
export const nextPuzzleOutText = (app: AppInfo): string =>
  `A new ${app.name} is out`;

/**
 * The rank line: "#14 of 132", plus " · faster than 89%" when there is a percentile. A single
 * finisher gets "First to finish" (never "#1 of 1"). Null without a rank (an unranked result).
 */
export const rankLine = (
  rank: number | null,
  totalPlayers: number | null,
  percentile: number | null
): string | null => {
  if (rank === null) return null;
  if (totalPlayers === null || totalPlayers <= 1) return 'First to finish';
  const faster = percentile === null ? '' : ` · faster than ${percentile}%`;
  return `#${rank} of ${Math.max(rank, totalPlayers)}${faster}`;
};

const SQUARE_WORDS: Record<string, string> = {
  '🟩': 'green',
  '🟨': 'yellow',
  '🟧': 'orange',
  '🟥': 'red',
};

export type SquaresRow = {
  /** The six coloured squares, the same as in the share comment. */
  text: string;
  /** The spoken reading of the squares. */
  label: string;
};

/** The split squares for the card, or null when any split is unknown. */
export const squaresRow = (
  app: AppInfo,
  splits: readonly (number | null)[]
): SquaresRow | null => {
  const text = ternSquares(splits);
  if (text === null) return null;
  const words = Array.from(text).map((square) => SQUARE_WORDS[square] ?? '');
  return {
    text,
    label: `How fast each ${app.match} was found: ${words.join(', ')}. Green is under 10 seconds.`,
  };
};

/** What the squares' colours mean, for under them: "🟩 under 10s · 🟨 10–20s · 🟧 20–40s · 🟥 over 40s". */
const [GREEN_S, YELLOW_S, ORANGE_S] = [
  GREEN_TERN_MS / 1000,
  YELLOW_TERN_MS / 1000,
  ORANGE_TERN_MS / 1000,
];
export const SQUARES_KEY = `🟩 under ${GREEN_S}s · 🟨 ${GREEN_S}–${YELLOW_S}s · 🟧 ${YELLOW_S}–${ORANGE_S}s · 🟥 over ${ORANGE_S}s`;

/** "Streak 3 · 12 played", or null when there are no stats (logged out). */
export const statsLine = (stats: PlayerStats | null): string | null =>
  stats === null
    ? null
    : `Streak ${stats.currentStreak} · ${stats.played} played`;

/** The server's clock now, from its clock when a response was built and the local time since. */
export const serverTimeAt = (
  serverNow: number,
  receivedAt: number,
  now: number
): number => serverNow + (now - receivedAt);

const MINUTE_MS = 60_000;

/**
 * "Next Tern in 3h 12m" with the app's name (minutes round up, so it never reads 0m before the
 * time), or `nextPuzzleOutText` once `nextPuzzleAt` has passed on the server's clock. `receivedAt` and `now`
 * read the same local monotonic clock, so the client's wall clock is never used.
 */
export const nextTernText = (
  app: AppInfo,
  nextPuzzleAt: number,
  serverNow: number,
  receivedAt: number,
  now: number
): string => {
  const left = nextPuzzleAt - serverTimeAt(serverNow, receivedAt, now);
  if (left <= 0) return nextPuzzleOutText(app);
  const minutes = Math.ceil(left / MINUTE_MS);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `Next ${app.name} in ${rest}m`;
  return rest === 0
    ? `Next ${app.name} in ${hours}h`
    : `Next ${app.name} in ${hours}h ${rest}m`;
};

export type CardRow = { id: string; height: number };

/**
 * Which optional rows of the card fit. `available` is the height left after the rows that always
 * show; `rows` are in priority order and each takes its height plus `gap`. A row that does not
 * fit is skipped, and a smaller one after it may still fit. Returns the ids that fit.
 */
export const fitRows = (
  available: number,
  rows: readonly CardRow[],
  gap: number
): ReadonlySet<string> => {
  const shown = new Set<string>();
  let left = available;
  for (const row of rows) {
    const need = row.height + gap;
    if (need <= left) {
      shown.add(row.id);
      left -= need;
    }
  }
  return shown;
};
