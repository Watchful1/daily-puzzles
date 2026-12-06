import type { AppInfo } from './apps.ts';
import { TERNS_PER_BOARD } from './cards.ts';
import { hintsText } from './hints.ts';
import {
  MAX_MESSAGE_LENGTH,
  MAX_TIME_MS,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from './constants.ts';

/** What is written in place of a time of MAX_TIME_MS or more. */
export const OVER_TIME_TEXT = 'over an hour';

/** "1:23.4" for 83 456 ms, and "over an hour" from MAX_TIME_MS up. */
export const formatTime = (ms: number): string => {
  if (Number.isFinite(ms) && ms >= MAX_TIME_MS) return OVER_TIME_TEXT;
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalTenths = Math.floor(safe / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor(totalTenths / 10) % 60;
  const tenths = totalTenths % 10;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
};

/**
 * A time with the hints it includes: "1:23.4" with none, "1:23.4 (1 hint)" with some. The time
 * already holds the hints' penalties.
 */
export const formatTimeWithHints = (ms: number, hints = 0): string =>
  hints > 0 ? `${formatTime(ms)} (${hintsText(hints)})` : formatTime(ms);

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2026-11-20" -> "Friday, November 20, 2026". */
export const formatPuzzleDate = (date: string): string => {
  const [year, month, day] = date.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined)
    return date;
  const d = new Date(Date.UTC(2000, month - 1, day));
  d.setUTCFullYear(year);
  const weekday = WEEKDAYS[d.getUTCDay()];
  const monthName = MONTHS[d.getUTCMonth()];
  if (weekday === undefined || monthName === undefined) return date;
  return `${weekday}, ${monthName} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};

/** A tern found within this long of the previous one (or of the start) is green. */
export const GREEN_TERN_MS = 10_000;
/** Within this long: yellow. */
export const YELLOW_TERN_MS = 20_000;
/** Within this long: orange. Anything slower is red. */
export const ORANGE_TERN_MS = 40_000;

/** The coloured square for a tern that took `durationMs` after the previous tern. */
export const ternSquare = (durationMs: number): string => {
  if (durationMs < GREEN_TERN_MS) return '🟩';
  if (durationMs < YELLOW_TERN_MS) return '🟨';
  if (durationMs < ORANGE_TERN_MS) return '🟧';
  return '🟥';
};

/**
 * One square per tern, in found order, or null if any split is unknown or there are not
 * exactly TERNS_PER_BOARD of them. `splits` are the times since the start at which each tern was
 * found, so a tern's duration is its split minus the one before (0 before the first).
 */
export const ternSquares = (
  splits: readonly (number | null)[]
): string | null => {
  if (splits.length !== TERNS_PER_BOARD) return null;
  let previous = 0;
  let squares = '';
  for (const split of splits) {
    if (split === null) return null;
    squares += ternSquare(Math.max(0, split - previous));
    previous = split;
  }
  return squares;
};

/**
 * Cleans a player's optional message for a comment: one line (whitespace and line breaks
 * collapse to single spaces), no characters that start Reddit markdown links or HTML, no leading
 * heading, quote, list or rule markers, `u/` mentions reduced to the bare name (so a message
 * cannot notify anyone), trimmed and cut to MAX_MESSAGE_LENGTH characters. Null when nothing
 * is left or the input is null. Other punctuation is kept as typed.
 */
export const cleanMessage = (raw: string | null): string | null => {
  if (raw === null) return null;
  let text = raw
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[`[\]<>\\]/g, '')
    .replace(/(^|[^A-Za-z0-9_])\/?u\/(?=[A-Za-z0-9_-])/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:[#>*+\-=_~|\s]|\d+[.)]\s)+/, '');
  text = Array.from(text).slice(0, MAX_MESSAGE_LENGTH).join('').trim();
  return text === '' ? null : text;
};

/** What the share comment is built from. All of it is on the client once the puzzle is finished. */
export type ShareTextInput = {
  puzzleNumber: number;
  timeMs: number;
  /** How many hints the player took. None when left out. */
  hints?: number;
  rank: number;
  totalPlayers: number;
  /** The percentage of other finishers beaten, or null (see Standing.percentile). */
  percentile: number | null;
  /** When each tern was found, in found order (the `foundAtMs` of the attempt). */
  splits: readonly (number | null)[];
  /** The player's optional message, raw: it is cleaned here with `cleanMessage`. */
  message: string | null;
};

/**
 * The exact text of the comment posted when a player shares their result, as Reddit markdown
 * with each line its own paragraph:
 *
 *     Tern #12 · 1:23.4
 *     Rank #14 of 132 · faster than 89%
 *     🟩🟩🟨🟨🟧🟥
 *     <the player's message>
 *
 * The first line starts with the app's name (here Tern's), and a player who took hints has them
 * after the time: `Tern #12 · 1:23.4 (1 hint)`. The rank line needs at least two
 * players, and its "faster than" part a percentile. The squares line needs all six splits. The
 * message line needs a message left after cleaning.
 */
export const shareCommentText = (
  app: AppInfo,
  input: ShareTextInput
): string => {
  const lines = [
    `${app.name} #${input.puzzleNumber} · ${formatTimeWithHints(input.timeMs, input.hints)}`,
  ];
  if (input.totalPlayers >= 2) {
    const faster =
      input.percentile === null ? '' : ` · faster than ${input.percentile}%`;
    lines.push(`Rank #${input.rank} of ${input.totalPlayers}${faster}`);
  }
  const squares = ternSquares(input.splits);
  if (squares !== null) lines.push(squares);
  const message = cleanMessage(input.message);
  if (message !== null) lines.push(message);
  return lines.join('\n\n');
};

/**
 * A username typed by a player for a challenge, without a leading `u/` or `/u/`, or null if it
 * is not a valid Reddit username (3 to 20 letters, digits, `_` or `-`). Case is kept.
 */
export const normalizeUsername = (raw: string): string | null => {
  const name = raw.trim().replace(/^\/?u\//i, '');
  const valid = new RegExp(
    `^[A-Za-z0-9_-]{${USERNAME_MIN_LENGTH},${USERNAME_MAX_LENGTH}}$`
  );
  return valid.test(name) ? name : null;
};

/** What the challenge comment is built from. */
export type ChallengeTextInput = {
  /** The challenged player's username, without `u/` (see `normalizeUsername`). */
  friend: string;
  puzzleNumber: number;
  /** The challenger's time. */
  timeMs: number;
  /** How many hints the challenger took. None when left out. */
  hints?: number;
  /** The challenger's optional message, raw: it is cleaned here with `cleanMessage`. */
  message: string | null;
};

/**
 * The exact text of a challenge comment, posted as the challenger:
 * `u/friend, I found all six terns in 1:23.4 on Tern #12. Can you beat it?` (with the app's
 * words for Tern's; `1:23.4 (1 hint)` for a challenger who took hints), then the cleaned message as its own paragraph if there is one.
 */
export const challengeCommentText = (
  app: AppInfo,
  input: ChallengeTextInput
): string => {
  const lines = [
    `u/${input.friend}, I found all six ${app.matches} in ${formatTimeWithHints(input.timeMs, input.hints)} on ${app.name} #${input.puzzleNumber}. Can you beat it?`,
  ];
  const message = cleanMessage(input.message);
  if (message !== null) lines.push(message);
  return lines.join('\n\n');
};

/**
 * Who won a challenge, from the challenger's side, comparing times at the tenth of a second
 * that `formatTime` shows, so a tie is always two identical times on screen.
 */
export const challengeOutcome = (
  challengerMs: number,
  friendMs: number
): 'won' | 'lost' | 'tied' => {
  const tenths = (ms: number): number => Math.floor(Math.max(0, ms) / 100);
  if (tenths(friendMs) < tenths(challengerMs)) return 'lost';
  if (tenths(friendMs) > tenths(challengerMs)) return 'won';
  return 'tied';
};

/**
 * The app's reply to a challenge comment once the challenged player has finished. A time that
 * includes hints says so: "1:23.4 (1 hint)".
 */
export const challengeReplyText = (input: {
  friend: string;
  challenger: string;
  challengerMs: number;
  friendMs: number;
  challengerHints?: number;
  friendHints?: number;
}): string => {
  const { friend, challenger } = input;
  const theirs = formatTimeWithHints(input.friendMs, input.friendHints);
  const mine = formatTimeWithHints(input.challengerMs, input.challengerHints);
  const outcome = challengeOutcome(input.challengerMs, input.friendMs);
  if (outcome === 'lost') {
    return `u/${friend} finished in ${theirs} and beat u/${challenger}'s ${mine}.`;
  }
  if (outcome === 'won') {
    return `u/${friend} finished in ${theirs}. u/${challenger}'s ${mine} stands.`;
  }
  return `u/${friend} finished in ${theirs}, tying u/${challenger}'s ${mine}.`;
};

/** The user flair that shows how many puzzles a player has finished. */
export const playedFlairText = (app: AppInfo, played: number): string =>
  app.flairText(played);
