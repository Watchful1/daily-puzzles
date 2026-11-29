// Example cards for the ready screen and the rules.
import type { AppInfo } from '../../shared/apps.ts';
import type { Card } from '../../shared/cards.ts';
import type { Look } from './looks.ts';
import { asDealt, propertyValue, shownProperties, valueName } from './looks.ts';
import type { Palette } from './palette.ts';

/** Shape and number differ, colour and fill match: a tern. */
export const EXAMPLE_TERN: readonly [Card, Card, Card] = [
  { shape: 0, colour: 1, count: 0, fill: 0 },
  { shape: 1, colour: 1, count: 1, fill: 0 },
  { shape: 2, colour: 1, count: 2, fill: 0 },
];

/** Fill is solid, outline, solid: two the same and one different, so not a tern. */
export const NON_EXAMPLE: readonly [Card, Card, Card] = [
  { shape: 0, colour: 0, count: 0, fill: 0 },
  { shape: 1, colour: 0, count: 1, fill: 1 },
  { shape: 2, colour: 0, count: 2, fill: 0 },
];

const capitalised = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** The explanation under the example tern as the app deals it, naming what its items share. */
export const exampleTernExplanation = (
  app: AppInfo,
  look: Look,
  palette: Palette
): string => {
  const [first, second] = EXAMPLE_TERN.map((card) => asDealt(app, card));
  if (first === undefined || second === undefined) return '';
  const parts = shownProperties(app).map((property) => {
    const same =
      propertyValue(first, property) === propertyValue(second, property);
    const value = same
      ? valueName(look, first, property, palette)
      : 'different';
    return `${look.plurals[property]} all ${value}`;
  });
  return `${capitalised(parts.join(', '))}. Every property is all the same or all different.`;
};
