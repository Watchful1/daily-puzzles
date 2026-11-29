import type { CardId } from './api';
import type { AppInfo } from './apps.ts';
import {
  BOARD_SIZE,
  CARD_COUNT,
  TERNS_PER_BOARD,
  cardFromId,
  cardHas,
  findTerns,
} from './cards.ts';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isValidDateString = (date: string): boolean => {
  const match = DATE_PATTERN.exec(date);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const check = new Date(Date.UTC(2000, month - 1, day));
  check.setUTCFullYear(year);
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
};

export const utcDateString = (epochMs: number): string =>
  new Date(epochMs).toISOString().slice(0, 10);

/** The UTC hour at which each day's puzzle is posted, and so at which the puzzle day turns over. */
export const PUZZLE_DAY_START_HOUR_UTC = 10;

const HOUR_MS = 60 * 60 * 1000;

/**
 * The date of the puzzle that is current at an instant: the UTC calendar date of the instant
 * minus ten hours. The puzzle day runs from 10:00:00.000 UTC to the next 10:00:00.000 UTC, so
 * 09:59:59.999 still belongs to the previous date's puzzle.
 */
export const puzzleDateAt = (epochMs: number): string =>
  utcDateString(epochMs - PUZZLE_DAY_START_HOUR_UTC * HOUR_MS);

const DAY_MS = 24 * HOUR_MS;

/**
 * When the next puzzle posts: the first 10:00:00.000 UTC strictly after an instant, so exactly
 * at 10:00 it is the 10:00 of the following day.
 */
export const nextPuzzleAt = (epochMs: number): number => {
  const shifted = epochMs - PUZZLE_DAY_START_HOUR_UTC * HOUR_MS;
  const dayStart = Math.floor(shifted / DAY_MS) * DAY_MS;
  return dayStart + DAY_MS + PUZZLE_DAY_START_HOUR_UTC * HOUR_MS;
};

/** xmur3 string hash: returns a function yielding successive 32-bit seed words. */
const xmur3 = (text: string): (() => number) => {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
};

/** sfc32 PRNG: returns floats in [0, 1). */
const sfc32 =
  (a: number, b: number, c: number, d: number): (() => number) =>
  () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };

const MAX_ATTEMPTS = 20000;

/**
 * The board for an app's puzzle date, dealt from the cards that have the app's fixed property
 * values. The seed comes from the app's id and the date alone, so any day's board can be
 * regenerated from them, and each app has its own boards. Server-only: client code must not
 * import this.
 */
export const generateBoard = (app: AppInfo, date: string): CardId[] => {
  if (!isValidDateString(date)) {
    throw new Error(`Invalid puzzle date: ${date}`);
  }
  const seed = xmur3(`${app.id}:${date}`);
  const random = sfc32(seed(), seed(), seed(), seed());
  // Warm up so the first outputs are well mixed.
  for (let i = 0; i < 12; i++) random();

  const pool = Array.from({ length: CARD_COUNT }, (_, i) => i).filter((id) =>
    cardHas(cardFromId(id), app.fixed)
  );
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Partial Fisher-Yates: the first BOARD_SIZE entries are a uniform sample.
    const deck = [...pool];
    for (let i = 0; i < BOARD_SIZE; i++) {
      const j = i + Math.floor(random() * (deck.length - i));
      const a = deck[i];
      const b = deck[j];
      if (a === undefined || b === undefined)
        throw new Error('Deck index out of range');
      deck[i] = b;
      deck[j] = a;
    }
    const board = deck.slice(0, BOARD_SIZE);
    if (findTerns(board).length === TERNS_PER_BOARD) return board;
  }
  throw new Error(`Could not generate a board for ${date}`);
};
