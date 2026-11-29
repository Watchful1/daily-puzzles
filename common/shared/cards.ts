import type { CardId, TernIds } from './api';

export type Trit = 0 | 1 | 2;
export type Card = { shape: Trit; colour: Trit; count: Trit; fill: Trit };

export const CARD_COUNT = 81;
export const BOARD_SIZE = 12;
export const TERNS_PER_BOARD = 6;

const isValidId = (id: number): boolean =>
  Number.isInteger(id) && id >= 0 && id < CARD_COUNT;

const toTrit = (n: number): Trit => (n === 0 ? 0 : n === 1 ? 1 : 2);

/** id = shape + 3*colour + 9*count + 27*fill. */
export const cardFromId = (id: CardId): Card => {
  if (!isValidId(id)) {
    throw new RangeError(`Invalid card id: ${id}`);
  }
  return {
    shape: toTrit(id % 3),
    colour: toTrit(Math.floor(id / 3) % 3),
    count: toTrit(Math.floor(id / 9) % 3),
    fill: toTrit(Math.floor(id / 27)),
  };
};

export const cardToId = (card: Card): CardId =>
  card.shape + 3 * card.colour + 9 * card.count + 27 * card.fill;

/** Whether the card has every one of the given property values. */
export const cardHas = (card: Card, values: Partial<Card>): boolean =>
  (values.shape === undefined || card.shape === values.shape) &&
  (values.colour === undefined || card.colour === values.colour) &&
  (values.count === undefined || card.count === values.count) &&
  (values.fill === undefined || card.fill === values.fill);

/** One property is fine when the three values are all equal or all different. */
const propertyOk = (a: number, b: number, c: number): boolean =>
  (a + b + c) % 3 === 0;

export const isTern = (a: CardId, b: CardId, c: CardId): boolean => {
  if (!isValidId(a) || !isValidId(b) || !isValidId(c)) return false;
  if (a === b || b === c || a === c) return false;
  const x = cardFromId(a);
  const y = cardFromId(b);
  const z = cardFromId(c);
  return (
    propertyOk(x.shape, y.shape, z.shape) &&
    propertyOk(x.colour, y.colour, z.colour) &&
    propertyOk(x.count, y.count, z.count) &&
    propertyOk(x.fill, y.fill, z.fill)
  );
};

export const normalizeTern = (cards: readonly CardId[]): TernIds => {
  const [a, b, c] = [...cards].sort((p, q) => p - q);
  if (
    cards.length !== 3 ||
    a === undefined ||
    b === undefined ||
    c === undefined ||
    !isValidId(a) ||
    !isValidId(b) ||
    !isValidId(c) ||
    a === b ||
    b === c
  ) {
    throw new Error(
      `Expected three distinct valid card ids, got [${cards.join(', ')}]`
    );
  }
  return [a, b, c];
};

export const ternKey = (tern: readonly CardId[]): string =>
  normalizeTern(tern).join('-');

export const findTerns = (board: readonly CardId[]): TernIds[] => {
  const sorted = [...board].sort((p, q) => p - q);
  const found: TernIds[] = [];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      for (let k = j + 1; k < sorted.length; k++) {
        const a = sorted[i];
        const b = sorted[j];
        const c = sorted[k];
        if (
          a !== undefined &&
          b !== undefined &&
          c !== undefined &&
          isTern(a, b, c)
        ) {
          found.push([a, b, c]);
        }
      }
    }
  }
  return found;
};
