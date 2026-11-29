// Spoken names for cards, for the accessible labels. Colour names come from the palette.
import type { Card, Trit } from '../../shared/cards.ts';
import type { Palette } from './palette.ts';

const SHAPES: readonly [string, string, string] = ['bar', 'bolt', 'crystal'];
const COUNTS: readonly [string, string, string] = ['one', 'two', 'three'];
const FILLS: readonly [string, string, string] = [
  'solid',
  'outlined',
  'striped',
];

const pick = (names: readonly [string, string, string], value: Trit): string =>
  names[value];

/** For example "two red striped bolts". */
export const describeCard = (card: Card, palette: Palette): string => {
  const plural = card.count === 0 ? '' : 's';
  return `${pick(COUNTS, card.count)} ${pick(palette.colourNames, card.colour)} ${pick(FILLS, card.fill)} ${pick(SHAPES, card.shape)}${plural}`;
};

export const describeTern = (
  cards: readonly Card[],
  palette: Palette
): string => cards.map((card) => describeCard(card, palette)).join(', ');
