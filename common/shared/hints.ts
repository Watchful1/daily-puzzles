// Hints: a player who is stuck can have one item of a match they have not found marked, and
// then a second item of the same match. Each one adds a fixed penalty to their time. The rules
// are here so the server (ranked play) and the client (unranked play) choose the same hint.
import type { CardId, Hint, TernIds } from './api.ts';
import { findTerns, ternKey } from './cards.ts';

/** What one hint adds to the player's time, in ms. */
export const HINT_PENALTY_MS = 30_000;

/** The most items of one match a player can have marked: the third would give it away. */
export const HINTS_PER_TERN = 2;

const isFound = (found: readonly TernIds[], tern: TernIds): boolean => {
  const key = ternKey(tern);
  return found.some((known) => ternKey(known) === key);
};

/**
 * The hint a player gets by asking for one, given the hint they have now: the next item of the
 * match being hinted while it is still not found, otherwise the first item of a match not found
 * yet. Null when there is nothing more to give: every match is found, or the match being hinted
 * already has HINTS_PER_TERN items marked.
 */
export const nextHint = (
  board: readonly CardId[],
  found: readonly TernIds[],
  current: Hint | null
): Hint | null => {
  if (current !== null && !isFound(found, current.tern)) {
    return current.shown < HINTS_PER_TERN
      ? { tern: current.tern, shown: current.shown + 1 }
      : null;
  }
  const tern = findTerns(board).find((candidate) => !isFound(found, candidate));
  return tern === undefined ? null : { tern, shown: 1 };
};

/** The items a hint marks: none once its match has been found. */
export const hintedCards = (
  hint: Hint | null,
  found: readonly TernIds[]
): CardId[] =>
  hint === null || isFound(found, hint.tern)
    ? []
    : hint.tern.slice(0, hint.shown);

/** The time all of a player's hints add, in ms. */
export const hintPenaltyMs = (hints: number): number =>
  Math.max(0, hints) * HINT_PENALTY_MS;

/** "1 hint", "2 hints". */
export const hintsText = (hints: number): string =>
  `${hints} ${hints === 1 ? 'hint' : 'hints'}`;
