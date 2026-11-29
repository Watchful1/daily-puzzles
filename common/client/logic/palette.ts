// The card colour palettes: the single place that defines the displayed colours and their names.
// A card's colour index (0, 1, 2) is part of its identity; only how it looks and is spoken changes.

type Triple<T> = readonly [T, T, T];

export type Palette = {
  /** Stable id, also what is stored in the browser. */
  id: string;
  /** What the player sees in the switch. */
  name: string;
  /** Display colour for colour index 0, 1 and 2. */
  hex: Triple<string>;
  /** Spoken name for colour index 0, 1 and 2. */
  colourNames: Triple<string>;
};

const CLASSIC: Palette = {
  id: 'k4',
  name: 'Classic',
  hex: ['#0e8f8f', '#e8452c', '#4b3fc7'],
  colourNames: ['teal', 'red', 'indigo'],
};

const SUNSET: Palette = {
  id: 'k1',
  name: 'Sunset',
  hex: ['#0b6e75', '#f2b705', '#c8463a'],
  colourNames: ['teal', 'yellow', 'red'],
};

export const PALETTES: readonly Palette[] = [CLASSIC, SUNSET];

export const DEFAULT_PALETTE: Palette = CLASSIC;
export const DEFAULT_PALETTE_ID: string = DEFAULT_PALETTE.id;

/** The palette with this id, or the default for an unknown or missing value. */
export const paletteById = (id: unknown): Palette =>
  PALETTES.find((palette) => palette.id === id) ?? DEFAULT_PALETTE;

export const PALETTE_STORAGE_KEY = 'tern.palette';

/** The raw stored value, or null if nothing is stored or storage is unavailable. */
export const readStoredPaletteId = (): string | null => {
  try {
    return localStorage.getItem(PALETTE_STORAGE_KEY);
  } catch {
    return null;
  }
};

/** Remembers the choice in the browser; does nothing if storage is unavailable. */
export const storePaletteId = (id: string): void => {
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, id);
  } catch {
    // The choice then lasts only until the page closes.
  }
};
