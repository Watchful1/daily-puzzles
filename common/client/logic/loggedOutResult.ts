// The result of a puzzle finished while logged out, kept on this device so it is still there
// after the player logs in (which reloads the page) or comes back. One result is kept at a time.
import type { CardId, TernIds } from '../../shared/api.ts';
import { isRecord } from '../../shared/guards.ts';
import { isBoard, isFoundList, isSplitList } from './guards.ts';

export const LOGGED_OUT_RESULT_KEY = 'tern.loggedOutResult';

export type LoggedOutResult = {
  /** The puzzle's date, which says which puzzle the result belongs to. */
  date: string;
  timeMs: number;
  /** How many hints the time includes. */
  hints: number;
  board: CardId[];
  terns: TernIds[];
  foundAtMs: (number | null)[];
};

/** The stored text as a result for the puzzle of `date`, or null if it is not one. */
export const parseLoggedOutResult = (
  raw: string | null,
  date: string
): LoggedOutResult | null => {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const { timeMs, hints, board, terns, foundAtMs } = value;
  if (
    value.date !== date ||
    typeof timeMs !== 'number' ||
    !Number.isFinite(timeMs) ||
    timeMs < 0 ||
    !isBoard(board) ||
    !isFoundList(terns) ||
    !isSplitList(foundAtMs, terns.length)
  ) {
    return null;
  }
  return {
    date,
    timeMs,
    hints: typeof hints === 'number' && hints > 0 ? Math.floor(hints) : 0,
    board,
    terns,
    foundAtMs,
  };
};

/** The result kept for the puzzle of `date`; null if there is none or storage is unavailable. */
export const readLoggedOutResult = (date: string): LoggedOutResult | null => {
  try {
    return parseLoggedOutResult(
      localStorage.getItem(LOGGED_OUT_RESULT_KEY),
      date
    );
  } catch {
    return null;
  }
};

/** Keeps the result, replacing any earlier one; does nothing if storage is unavailable. */
export const saveLoggedOutResult = (result: LoggedOutResult): void => {
  try {
    localStorage.setItem(LOGGED_OUT_RESULT_KEY, JSON.stringify(result));
  } catch {
    // Without storage the result is lost when the page reloads.
  }
};

export const clearLoggedOutResult = (): void => {
  try {
    localStorage.removeItem(LOGGED_OUT_RESULT_KEY);
  } catch {
    // Nothing was stored.
  }
};
