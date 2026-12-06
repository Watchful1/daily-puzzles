// How three items relate on one property: all the same, all different, or two and one. The
// game's rule in words, for the status line and the walkthrough's coach.
import type { AppInfo } from '../../shared/apps.ts';
import type { Card } from '../../shared/cards.ts';
import type { Look, Property } from './looks.ts';
import { propertyValue, shownProperties, valueName } from './looks.ts';
import type { Palette } from './palette.ts';

export type Cards3 = readonly [Card, Card, Card];

export type Relation = 'same' | 'different' | 'mixed';

export const relationOf = (cards: Cards3, property: Property): Relation => {
  const [a, b, c] = cards.map((card) => propertyValue(card, property));
  if (a === b && b === c) return 'same';
  if (a !== b && b !== c && a !== c) return 'different';
  return 'mixed';
};

/** For a mixed property, the index of the card that differs from the other two. */
export const oddOneOut = (cards: Cards3, property: Property): number | null => {
  if (relationOf(cards, property) !== 'mixed') return null;
  const values = cards.map((card) => propertyValue(card, property));
  const index = values.findIndex(
    (value, i) =>
      values.filter((other, j) => j !== i && other === value).length === 0
  );
  return index < 0 ? null : index;
};

/** How a mixed property splits, for example "two red, one teal". */
export const mixedText = (
  cards: Cards3,
  property: Property,
  look: Look,
  palette: Palette
): string => {
  const odd = oddOneOut(cards, property);
  if (odd === null) return '';
  const oddCard = cards[odd];
  const pairCard = cards[odd === 0 ? 1 : 0];
  if (oddCard === undefined || pairCard === undefined) return '';
  const pair = valueName(look, pairCard, property, palette);
  const single = valueName(look, oddCard, property, palette);
  if (property === 'number' && look.counted) {
    return `two with ${pair}, one with ${single}`;
  }
  const plural = property === 'shape' && look.pluralShapes ? 's' : '';
  return `two ${pair}${plural}, one ${single}`;
};

/**
 * One line about one property. `relation` is how the three items relate on it when the line
 * says so, drawn as a label so that "same" and "different" cannot be mistaken for each other:
 * why it fits a match ("Colour", same, "all teal"; "Shape", different, "one of each"), why it
 * breaks a guess ("Colour", "two red, one teal"), or what two items say about the third
 * ("Colour", "red + teal → gold").
 */
export type PropertyLine = {
  label: string;
  relation: 'same' | 'different' | null;
  text: string;
  kind: 'pass' | 'fail' | 'clue';
};

/** Three items checked one property at a time: same, different, or "two red, one teal". */
export const checkLines = (
  app: AppInfo,
  cards: Cards3,
  look: Look,
  palette: Palette
): PropertyLine[] =>
  shownProperties(app).map((property): PropertyLine => {
    const label = look.labels[property];
    const relation = relationOf(cards, property);
    if (relation === 'mixed') {
      return {
        label,
        relation: null,
        text: mixedText(cards, property, look, palette),
        kind: 'fail',
      };
    }
    return {
      label,
      relation,
      text:
        relation === 'same'
          ? `all ${valueName(look, cards[0], property, palette)}`
          : 'one of each',
      kind: 'pass',
    };
  });
