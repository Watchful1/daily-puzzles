// Wording that depends on whether the puzzle is the current one or an older one, and on the app.
import type { AppInfo } from '../../shared/apps.ts';
import { TERN } from '../../shared/apps.ts';

export const playersLine = (total: number, isCurrent: boolean): string => {
  if (total === 0) {
    return isCurrent
      ? 'Be the first to finish today'
      : 'Be the first to finish this puzzle';
  }
  return `${total.toLocaleString('en-US')} ${total === 1 ? 'player has' : 'players have'} finished`;
};

/** One line that says what a match of three is, for the ready screen, with `**` marks round the words to make bold. `nouns` is what the active look calls its items ("cards" or "tokens"). */
export const ternDefinition = (app: AppInfo, nouns: string): string =>
  `Twelve ${nouns} hide six ${app.matches}. A ${app.match} is three ${nouns} that are **all the same or all different** in every property.`;

/** The Tern app's definition for the default look, which draws cards. */
export const TERN_DEFINITION: string = ternDefinition(TERN, 'cards');
