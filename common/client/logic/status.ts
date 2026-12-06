// The one-line message under the game header, chosen from the game's current state.
import type { AppInfo } from '../../shared/apps.ts';
import { upperFirst } from '../../shared/apps.ts';
import type { CardId } from '../../shared/api.ts';
import { cardFromId } from '../../shared/cards.ts';
import { hintedCards } from '../../shared/hints.ts';
import type { GameState } from './gameState.ts';
import type { QueueStatus } from './guessQueue.ts';
import type { Look } from './looks.ts';
import { propertyWord, shownProperties } from './looks.ts';
import type { Palette } from './palette.ts';
import type { PropertyLine } from './relations.ts';
import { checkLines, mixedText, relationOf } from './relations.ts';

export type StatusMessage = {
  text: string;
  tone: 'info' | 'good' | 'bad';
  /** True for events a screen reader should announce; false for the resting hint. */
  announce: boolean;
  /**
   * For a guess, right or wrong: how its three items compare, one property at a time. `head` is
   * the words that go in front of them ("Not a strip", "Strip found!").
   */
  lines?: readonly PropertyLine[];
  head?: string;
};

/** How the three items of a guess compare on each property; empty without the look's words. */
const guessLines = (
  app: AppInfo,
  cards: readonly CardId[],
  words: StatusWords | undefined
): PropertyLine[] => {
  const [a, b, c] = cards.map(cardFromId);
  if (
    words === undefined ||
    a === undefined ||
    b === undefined ||
    c === undefined
  ) {
    return [];
  }
  return checkLines(app, [a, b, c], words.look, words.palette);
};

/** The look and palette whose words say why a guess is wrong. */
export type StatusWords = { look: Look; palette: Palette };

const COUNTS = ['no', 'one', 'two', 'three', 'four'];

/**
 * Why three items are not a match: "two red, one teal" when one property breaks the rule,
 * "colour and fabric are two and one" for two, and a count for more. Empty if nothing breaks it.
 */
export const whyNot = (
  app: AppInfo,
  cards: readonly CardId[],
  { look, palette }: StatusWords
): string => {
  const [a, b, c] = cards.map(cardFromId);
  if (a === undefined || b === undefined || c === undefined) return '';
  const broken = shownProperties(app).filter(
    (property) => relationOf([a, b, c], property) === 'mixed'
  );
  const [first, second] = broken;
  if (first === undefined) return '';
  if (second === undefined) return mixedText([a, b, c], first, look, palette);
  if (broken.length === 2) {
    return `${propertyWord(look, first)} and ${propertyWord(look, second)} are two and one`;
  }
  return `${COUNTS[broken.length] ?? 'several'} properties are two and one`;
};

/**
 * `confirmLost` is true once repeated attempts to confirm a finished ranked game have failed;
 * `nouns` is what the items are called in the active look. With `words`, a wrong guess is
 * explained and a match found is shown property by property, and both stay until the next tap.
 */
export const gameStatus = (
  app: AppInfo,
  state: GameState,
  queue: QueueStatus,
  ranked: boolean,
  confirmLost = false,
  nouns = 'cards',
  words?: StatusWords
): StatusMessage => {
  if (queue === 'failed') {
    return {
      text: `Something went wrong saving your ${app.matches}`,
      tone: 'bad',
      announce: true,
    };
  }
  if (state.finished) {
    if (!ranked) {
      return { text: 'All six found!', tone: 'good', announce: true };
    }
    if (queue === 'retrying') {
      return {
        text: 'Connection lost. Retrying to save your time…',
        tone: 'bad',
        announce: true,
      };
    }
    if (confirmLost) {
      return {
        text: 'Connection lost. Retrying…',
        tone: 'bad',
        announce: true,
      };
    }
    return {
      text: 'All six found! Confirming your time…',
      tone: 'good',
      announce: true,
    };
  }
  const wrong = state.shaking ?? state.wrong;
  if (wrong !== null) {
    const why = words === undefined ? '' : whyNot(app, wrong, words);
    return {
      text: why === '' ? `Not a ${app.match}` : `Not a ${app.match}: ${why}`,
      tone: 'bad',
      announce: true,
      head: `Not a ${app.match}`,
      lines: guessLines(app, wrong, words),
    };
  }
  if (state.notice === 'already_found') {
    return { text: 'Already found', tone: 'info', announce: true };
  }
  if (queue === 'retrying') {
    return {
      text: `Connection lost. Retrying. Your ${app.matches} are kept.`,
      tone: 'bad',
      announce: true,
    };
  }
  if (state.lastFound !== null) {
    return {
      text: `${upperFirst(app.match)} found!`,
      tone: 'good',
      announce: true,
      head: `${upperFirst(app.match)} found!`,
      lines: guessLines(app, state.lastFound, words),
    };
  }
  const hinted = hintedCards(state.hint, state.found).length;
  if (hinted > 0) {
    const noun = words?.look.noun ?? 'one';
    return {
      text:
        hinted === 1
          ? `Hint: the marked ${noun} is in a ${app.match} you haven't found`
          : `Hint: the two marked ${nouns} are in the same ${app.match}`,
      tone: 'info',
      announce: true,
    };
  }
  return {
    text: `Tap three ${nouns} that make a ${app.match}`,
    tone: 'info',
    announce: false,
  };
};
