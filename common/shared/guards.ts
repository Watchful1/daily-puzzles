// Runtime checks for values that arrive as untyped JSON (request bodies, stored data).
import type { CardId, TernIds } from './api.ts';
import { CARD_COUNT } from './cards.ts';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** An integer from 0 to 80. */
export const isCardId = (value: unknown): value is CardId =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value < CARD_COUNT;

/** Three distinct card ids, in any order. Use `normalizeTern` to sort them. */
export const isTernIds = (value: unknown): value is TernIds =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every(isCardId) &&
  new Set(value).size === 3;

export const isTernList = (value: unknown): value is TernIds[] =>
  Array.isArray(value) && value.every(isTernIds);
