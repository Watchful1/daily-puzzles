// The looks: how the twelve items and the board are drawn. A card's four properties (and their
// values 0, 1, 2) are part of its identity; a look only decides what they are called and drawn as.
// This module is the single place that defines every look's wording and colours.
import type { AppInfo } from '../../shared/apps.ts';
import type { Card, Trit } from '../../shared/cards.ts';
import { describeCard } from './cardText.ts';
import type { Palette } from './palette.ts';

export type Triple<T> = readonly [T, T, T];

export type Property = 'shape' | 'colour' | 'number' | 'fill';
export const PROPERTIES: readonly Property[] = [
  'shape',
  'colour',
  'number',
  'fill',
];

/** The properties that decide a match in the app: all but the ones it holds fixed. */
export const shownProperties = (app: AppInfo): readonly Property[] =>
  PROPERTIES.filter(
    (property) =>
      app.fixed[property === 'number' ? 'count' : property] === undefined
  );

/** The card as the app deals it: with the app's fixed property values. */
export const asDealt = (app: AppInfo, card: Card): Card => ({
  ...card,
  ...app.fixed,
});

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four'];

/** How many properties decide a match in the app, as a word: "four". */
export const propertyCountWord = (app: AppInfo): string =>
  COUNT_WORDS[shownProperties(app).length] ?? '';

export type LookId = 'cards' | 'wheel' | 'quilt';

export type Look = {
  /** Stable id, also what is stored in the browser. */
  id: LookId;
  /** What the player sees in the switch. */
  name: string;
  /** What one item is called, singular and plural ("card", "token"). */
  noun: string;
  nouns: string;
  /** What each property is called, capitalised for the start of a caption. */
  labels: Readonly<Record<Property, string>>;
  /** The properties in the plural, for running text: "Shapes all different, colours all red, ...". */
  plurals: Readonly<Record<Property, string>>;
  /** The three value names of a property, in value order. The colour names come from the palette. */
  valueNames: (property: Property, palette: Palette) => Triple<string>;
  /** Display colours for colour index 0, 1 and 2. */
  colourHex: (palette: Palette) => Triple<string>;
  /** The spoken name of an item, for screen readers. */
  describe: (card: Card, palette: Palette) => string;
  /** Whether "two bars, one bolt" takes a plural for the shape property. */
  pluralShapes: boolean;
  /** Whether the number property's values are counts ("1", "2", "3") rather than words. */
  counted: boolean;
  /** Width over height of one item drawn on its own (a mini item, a tutorial item). */
  itemAspect: number;
  /** Whether an item is a round face, so frames around it are circles rather than rounded rectangles. */
  round: boolean;
  /** Whether a row of example items stretches to fill the width it is given, rather than being limited in height. */
  fillsRow: boolean;
  /** Whether the look draws in the palette the player chose, so the colour choice is offered. */
  usesPalette: boolean;
};

const NUMBERS: Triple<string> = ['1', '2', '3'];

const CARD_SHAPES: Triple<string> = ['bar', 'bolt', 'crystal'];
const CARD_FILLS: Triple<string> = ['solid', 'outlined', 'striped'];

const CARDS: Look = {
  id: 'cards',
  name: 'Cards',
  noun: 'card',
  nouns: 'cards',
  labels: {
    shape: 'Shape',
    colour: 'Colour',
    number: 'Number',
    fill: 'Fill',
  },
  plurals: {
    shape: 'shapes',
    colour: 'colours',
    number: 'numbers',
    fill: 'fills',
  },
  valueNames: (property, palette) =>
    property === 'shape'
      ? CARD_SHAPES
      : property === 'colour'
        ? palette.colourNames
        : property === 'number'
          ? NUMBERS
          : CARD_FILLS,
  colourHex: (palette) => palette.hex,
  describe: describeCard,
  pluralShapes: true,
  counted: true,
  itemAspect: 1.5,
  round: false,
  fillsRow: true,
  usesPalette: true,
};

/** The same items and wording as Cards, drawn as round nodes on a ring. */
const WHEEL: Look = {
  ...CARDS,
  id: 'wheel',
  name: 'Wheel',
  noun: 'token',
  nouns: 'tokens',
  round: true,
  itemAspect: 1,
  fillsRow: false,
};

const QUILT_SHAPES: Triple<string> = ['diamond', 'square', 'octagon'];
const QUILT_COLOUR_NAMES: Triple<string> = ['red', 'teal', 'gold'];
const QUILT_COLOUR_HEX: Triple<string> = ['#c8463a', '#2a7f8c', '#e0a22a'];
const QUILT_LAYERS: Triple<string> = ['solid', 'open', 'centred'];
const QUILT_FABRICS: Triple<string> = ['clamshell', 'gingham', 'houndstooth'];

const quiltValueNames = (property: Property): Triple<string> =>
  property === 'shape'
    ? QUILT_SHAPES
    : property === 'colour'
      ? QUILT_COLOUR_NAMES
      : property === 'number'
        ? QUILT_LAYERS
        : QUILT_FABRICS;

/**
 * Quilt patches: the shape is a diamond, a square or an octagon, the count is its layers (solid,
 * open, or open with a filled centre) and the fill is the fabric it is cut from. A solid patch is
 * named without its layers. Its colours are its own, whatever palette is chosen.
 */
export const QUILT_LOOK: Look = {
  id: 'quilt',
  name: 'Quilt',
  noun: 'patch',
  nouns: 'patches',
  labels: {
    shape: 'Shape',
    colour: 'Colour',
    number: 'Layers',
    fill: 'Fabric',
  },
  plurals: {
    shape: 'shapes',
    colour: 'colours',
    number: 'layers',
    fill: 'fabrics',
  },
  valueNames: quiltValueNames,
  colourHex: () => QUILT_COLOUR_HEX,
  describe: (card) =>
    [
      QUILT_COLOUR_NAMES[card.colour],
      QUILT_FABRICS[card.fill],
      ...(card.count === 0 ? [] : [QUILT_LAYERS[card.count]]),
      QUILT_SHAPES[card.shape],
    ].join(' '),
  pluralShapes: true,
  counted: false,
  itemAspect: 1,
  round: false,
  fillsRow: false,
  usesPalette: false,
};

/** The looks that draw cards and their symbols. */
export const LOOKS: readonly Look[] = [CARDS, WHEEL];

export const DEFAULT_LOOK: Look = CARDS;
export const DEFAULT_LOOK_ID: LookId = DEFAULT_LOOK.id;

/** The look with this id, or the default for an unknown or missing value. */
export const lookById = (id: unknown): Look =>
  [...LOOKS, QUILT_LOOK].find((look) => look.id === id) ?? DEFAULT_LOOK;

export const LOOK_STORAGE_KEY = 'tern.look';

/** The raw stored value, or null if nothing is stored or storage is unavailable. */
export const readStoredLookId = (): string | null => {
  try {
    return localStorage.getItem(LOOK_STORAGE_KEY);
  } catch {
    return null;
  }
};

/** Remembers the choice in the browser; does nothing if storage is unavailable. */
export const storeLookId = (id: LookId): void => {
  try {
    localStorage.setItem(LOOK_STORAGE_KEY, id);
  } catch {
    // The choice then lasts only until the page closes.
  }
};

/** The card's value (0, 1 or 2) for a property. */
export const propertyValue = (card: Card, property: Property): Trit =>
  property === 'number' ? card.count : card[property];

/** An item's value for a property in words. */
export const valueName = (
  look: Look,
  card: Card,
  property: Property,
  palette: Palette
): string => {
  const names = look.valueNames(property, palette);
  return names[propertyValue(card, property)];
};

/** The look's name for a property in running text ("shape", "number"). */
export const propertyWord = (look: Look, property: Property): string =>
  look.labels[property].toLowerCase();

/** For example "two red striped bolts". */
export const describeItem = (
  look: Look,
  card: Card,
  palette: Palette
): string => look.describe(card, palette);

export const describeItems = (
  look: Look,
  cards: readonly Card[],
  palette: Palette
): string => cards.map((card) => look.describe(card, palette)).join(', ');
