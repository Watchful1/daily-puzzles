// Test support only: a fixed 12-card board with exactly six terns. Not imported by the app.
import type { CardId, TernIds } from '../../shared/api.ts';
import { cardToId, findTerns, isTern } from '../../shared/cards.ts';

export const FIXTURE_BOARD: CardId[] = [
  [0, 1, 2, 1],
  [0, 0, 0, 2],
  [2, 2, 1, 2],
  [1, 2, 0, 1],
  [2, 2, 1, 1],
  [0, 2, 2, 0],
  [1, 0, 0, 0],
  [1, 1, 2, 2],
  [2, 1, 0, 2],
  [2, 0, 2, 0],
  [1, 1, 1, 0],
  [0, 0, 1, 1],
].map(([shape, colour, count, fill]) =>
  cardToId({
    shape: shape === 0 ? 0 : shape === 1 ? 1 : 2,
    colour: colour === 0 ? 0 : colour === 1 ? 1 : 2,
    count: count === 0 ? 0 : count === 1 ? 1 : 2,
    fill: fill === 0 ? 0 : fill === 1 ? 1 : 2,
  })
);

export const FIXTURE_TERNS: TernIds[] = findTerns(FIXTURE_BOARD);

/** Three board cards that are not a tern. */
export const findNonTern = (board: readonly CardId[]): TernIds => {
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        const a = board[i];
        const b = board[j];
        const c = board[k];
        if (
          a !== undefined &&
          b !== undefined &&
          c !== undefined &&
          !isTern(a, b, c)
        ) {
          return [a, b, c];
        }
      }
    }
  }
  throw new Error('Every triple is a tern');
};
