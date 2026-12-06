import type { Hint, TernIds } from '../../shared/api.ts';
import { TERNS_PER_BOARD, normalizeTern } from '../../shared/cards.ts';
import { HINTS_PER_TERN } from '../../shared/hints.ts';
import { MAX_RAW_MESSAGE_LENGTH } from './constants.ts';
import { isRecord, isTernIds, isTernList } from '../../shared/guards.ts';

/** The most terns one guess request may carry: one per tern on the board. */
export const MAX_GUESS_BATCH = TERNS_PER_BOARD;

/** Parses a stored JSON list of terns, or returns an empty list if it is missing or damaged. */
export const parseTernList = (text: string | undefined): TernIds[] => {
  if (text === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    return isTernList(parsed) ? parsed.map(normalizeTern) : [];
  } catch {
    return [];
  }
};

/**
 * Parses stored split times: a JSON list of non-negative numbers or nulls, made exactly `length`
 * long (padded with nulls, or cut). Missing or damaged data gives all nulls.
 */
export const parseSplitList = (
  text: string | undefined,
  length: number
): (number | null)[] => {
  let parsed: unknown = null;
  if (text !== undefined) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  const stored = Array.isArray(parsed) ? parsed : [];
  return Array.from({ length }, (_, index): number | null => {
    const value: unknown = stored[index];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? value
      : null;
  });
};

/** Parses a stored hint, or returns null if it is missing or damaged. */
export const parseHint = (text: string | undefined): Hint | null => {
  if (text === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed)) return null;
    const { tern, shown } = parsed;
    return isTernIds(tern) &&
      typeof shown === 'number' &&
      Number.isInteger(shown) &&
      shown >= 1 &&
      shown <= HINTS_PER_TERN
      ? { tern: normalizeTern(tern), shown }
      : null;
  } catch {
    return null;
  }
};

/** Parses a stored number, or returns the fallback. */
export const parseNumber = (
  text: string | undefined,
  fallback: number
): number => {
  if (text === undefined || text === '') return fallback;
  const value = Number(text);
  return Number.isFinite(value) ? value : fallback;
};

export type GuessBody = { terns: TernIds[]; atMs: number[] };

/**
 * Pulls the terns and their stopwatch readings out of a request body such as
 * `{ terns: [[1, 2, 3]], atMs: [12345] }`: one to six terns, each three distinct card ids (returned
 * with the ids in ascending order), and exactly one finite number per tern. The readings are
 * sanitised later, so any number is accepted here.
 */
export const parseGuessBody = (body: unknown): GuessBody | null => {
  if (!isRecord(body)) return null;
  const terns = body['terns'];
  const atMs = body['atMs'];
  if (
    !Array.isArray(terns) ||
    terns.length < 1 ||
    terns.length > MAX_GUESS_BATCH ||
    !Array.isArray(atMs) ||
    atMs.length !== terns.length
  ) {
    return null;
  }
  const parsed: TernIds[] = [];
  for (const tern of terns) {
    if (!isTernIds(tern)) return null;
    parsed.push(normalizeTern(tern));
  }
  const readings: number[] = [];
  for (const reading of atMs) {
    if (typeof reading !== 'number' || !Number.isFinite(reading)) return null;
    readings.push(reading);
  }
  return { terns: parsed, atMs: readings };
};

export type HintBody = { found: TernIds[]; have: number };

/**
 * Reads `{ found: [[a, b, c], ...], have: number }`: at most six terns of three distinct card
 * ids each, and a whole number of hints of zero or more.
 */
export const parseHintBody = (body: unknown): HintBody | null => {
  if (!isRecord(body)) return null;
  const { found, have } = body;
  if (
    !isTernList(found) ||
    found.length > TERNS_PER_BOARD ||
    typeof have !== 'number' ||
    !Number.isInteger(have) ||
    have < 0
  ) {
    return null;
  }
  return { found: found.map(normalizeTern), have };
};

/** The longest `preview` or `username` a request may carry before it is refused as malformed. */
const MAX_PREVIEW_LENGTH = 5000;

const readMessage = (value: unknown): string | null | undefined => {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' && value.length <= MAX_RAW_MESSAGE_LENGTH
    ? value
    : undefined;
};

export type ShareBody = { message: string | null; preview: string };

/** Reads `{ message: string | null, preview: string }`; a missing message means none. */
export const parseShareBody = (body: unknown): ShareBody | null => {
  if (!isRecord(body)) return null;
  const message = readMessage(body['message']);
  const preview = body['preview'];
  if (
    message === undefined ||
    typeof preview !== 'string' ||
    preview.length > MAX_PREVIEW_LENGTH
  ) {
    return null;
  }
  return { message, preview };
};

export type ChallengeBody = ShareBody & {
  username: string;
  confirmed: boolean;
};

/**
 * Reads `{ username: string, message: string | null, preview: string, confirmed?: boolean }`; a
 * missing `confirmed` is false.
 */
export const parseChallengeBody = (body: unknown): ChallengeBody | null => {
  const share = parseShareBody(body);
  if (!share || !isRecord(body)) return null;
  const username = body['username'];
  if (typeof username !== 'string' || username.length > 100) return null;
  const confirmed = body['confirmed'];
  if (confirmed !== undefined && typeof confirmed !== 'boolean') return null;
  return { ...share, username, confirmed: confirmed === true };
};
