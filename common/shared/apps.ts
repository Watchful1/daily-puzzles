import type { Card } from './cards.ts';

/** What differs between the apps built from this codebase, apart from how the board is drawn. */
export type AppInfo = {
  /** The app's folder under `apps/`, and the salt of its daily boards. */
  id: string;
  /** The game's name, as in "Tern #12". */
  name: string;
  /** A match of three, in lower case: "tern". */
  match: string;
  /** More than one match: "terns". */
  matches: string;
  /** The twelve things on the board, in the plural: "cards". */
  items: string;
  /**
   * Properties that have one value on every item of every board, so they never decide a match
   * and are left out of the rules. Empty when all four properties vary.
   */
  fixed: Partial<Card>;
  /** The user flair of a player who has finished `played` puzzles (1 or more). */
  flairText: (played: number) => string;
};

export const TERN: AppInfo = {
  id: 'tern',
  name: 'Tern',
  match: 'tern',
  matches: 'terns',
  items: 'cards',
  fixed: {},
  flairText: (played) => `🎴 ${played} played`,
};

export const PATCHWORK: AppInfo = {
  id: 'patchwork',
  name: 'Patchwork',
  match: 'strip',
  matches: 'strips',
  items: 'patches',
  // Every patch is one solid layer: shape, colour and fabric decide a strip.
  fixed: { count: 0 },
  flairText: (played) => `🧵 ${played} ${played === 1 ? 'quilt' : 'quilts'}`,
};

export const APPS: readonly AppInfo[] = [TERN, PATCHWORK];

/** The app with this id, or undefined if there is none. */
export const findApp = (id: string): AppInfo | undefined =>
  APPS.find((app) => app.id === id);

/** The text with its first letter in upper case: "terns" becomes "Terns". */
export const upperFirst = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);
