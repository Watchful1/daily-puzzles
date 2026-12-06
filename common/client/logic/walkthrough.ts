// The walkthrough: one whole puzzle, made by hand, that a new player solves with no timer, one
// match per step. Its twelve items are dealt three at a time into scattered places, and each of
// the first three deals brings one match that shows one more part of the rule. The player is
// shown less each step, and in each the coach reasons one thought at a time, asking the player
// a question where it can and dimming the items each answer rules out: checking three items one property at a time, working out
// the third item from two, starting from one item and ruling out what cannot be with it, and
// dropping a pair whose third is not on the board. Pure data and functions; `Walkthrough.tsx`
// plays it.
import type { CardId, Hint, TernIds } from '../../shared/api.ts';
import type { AppInfo } from '../../shared/apps.ts';
import { upperFirst } from '../../shared/apps.ts';
import type { Card, Trit } from '../../shared/cards.ts';
import {
  TERNS_PER_BOARD,
  cardFromId,
  cardToId,
  ternKey,
} from '../../shared/cards.ts';
import { HINT_PENALTY_MS, hintedCards } from '../../shared/hints.ts';
import type { GameState } from './gameState.ts';
import type { Look, Property } from './looks.ts';
import { propertyValue, shownProperties, valueName } from './looks.ts';
import type { Palette } from './palette.ts';
import type { Cards3 } from './relations.ts';
import { mixedText, relationOf } from './relations.ts';

/**
 * The items in the order they are dealt. Every item has the first value of the number property,
 * so the board works in an app that holds that property fixed. The matches grow with each deal:
 * one in the first three items, two in seven, three in nine and six in all twelve.
 */
const DEAL_ORDER: readonly CardId[] = [
  3, 31, 59, 27, 35, 61, 8, 28, 58, 2, 56, 4,
];

/**
 * The board as it lies once every item is out. The items of a deal are apart from each other
 * on it, so a deal looks scattered and not like a line.
 */
export const WALKTHROUGH_BOARD: readonly CardId[] = [
  27, 3, 8, 31, 28, 2, 56, 58, 35, 4, 61, 59,
];

export type WalkthroughStage = {
  /** How many items are out. */
  dealt: number;
  /** How many items of the step's match are marked for a player who is off the coach's script. */
  marks: number;
};

/** One step for each match. A step is done when the player has found that many matches. */
export const WALKTHROUGH_STAGES: readonly WalkthroughStage[] = [
  { dealt: 3, marks: 3 },
  { dealt: 7, marks: 2 },
  { dealt: 9, marks: 2 },
  { dealt: 12, marks: 2 },
  { dealt: 12, marks: 1 },
  { dealt: 12, marks: 0 },
];

const LAST_STAGE = WALKTHROUGH_STAGES.length - 1;

/**
 * The match each step is about, with the items that are marked first. The first shows every
 * shape and every fill in one colour. The second shares an item with it, and each of its
 * properties rules out an item that is out. The third differs in every property. The fifth
 * starts from an item that is in one match found by then.
 */
const STEP_TERNS: readonly TernIds[] = [
  [3, 31, 59],
  [31, 27, 35],
  [8, 27, 58],
  [35, 59, 2],
  [58, 4, 31],
  [4, 28, 61],
];

/** The items that are out in a stage. */
export const stageItems = (stage: number): readonly CardId[] =>
  DEAL_ORDER.slice(0, WALKTHROUGH_STAGES[stage]?.dealt ?? 0);

/** The items of the board that are not out yet in a stage. */
export const stageHidden = (stage: number): readonly CardId[] =>
  DEAL_ORDER.slice(WALKTHROUGH_STAGES[stage]?.dealt ?? 0);

/** The first stage with a hint to ask for: before it, every item to tap is marked already. */
export const HINT_FROM = 1;

/** The stage after this one, for a player who has found this many matches. */
export const nextStage = (stage: number, found: number): number =>
  Math.min(LAST_STAGE, Math.max(stage + 1, found));

/** The matches among the items that are out that the player has not found, the step's own first. */
const unfound = (stage: number, found: readonly TernIds[]): TernIds[] => {
  const known = new Set(found.map(ternKey));
  const out = stageItems(stage);
  const open = STEP_TERNS.filter(
    (tern) => !known.has(ternKey(tern)) && tern.every((id) => out.includes(id))
  );
  const own = STEP_TERNS[stage];
  return own === undefined
    ? open
    : [...open].sort(
        (a, b) =>
          Number(ternKey(b) === ternKey(own)) -
          Number(ternKey(a) === ternKey(own))
      );
};

/**
 * This many marks (the ones the stage starts with, unless given) as a hint on the step's match,
 * or on another the player has not found if they found that one early.
 */
export const stageHint = (
  stage: number,
  found: readonly TernIds[],
  shown: number = WALKTHROUGH_STAGES[stage]?.marks ?? 0
): Hint | null => {
  const [tern] = unfound(stage, found);
  return tern === undefined || shown === 0 ? null : { tern, shown };
};

/**
 * The marks after the player takes a hint: one more item of the match being marked, up to all
 * three, or the first item of a match not found yet.
 */
export const hintMore = (stage: number, state: GameState): Hint | null => {
  const marked = hintedCards(state.hint, state.found).length;
  if (state.hint !== null && marked > 0) {
    return { tern: state.hint.tern, shown: Math.min(3, marked + 1) };
  }
  const [tern] = unfound(stage, state.found);
  return tern === undefined ? null : { tern, shown: 1 };
};

/**
 * One line about one property. `relation` is how the three items relate on it when the line
 * says so, drawn as a label so that "same" and "different" cannot be mistaken for each other:
 * why it fits a match ("Colour", same, "all teal"; "Shape", different, "one of each"), why it
 * breaks a guess ("Colour", "two red, one teal"), or what two items say about the third
 * ("Colour", "red + teal → gold").
 */
export type CoachLine = {
  label: string;
  relation: 'same' | 'different' | null;
  text: string;
  kind: 'pass' | 'fail' | 'clue';
};

type Talk = {
  tone: 'info' | 'good' | 'bad';
  /** What the coach says. The words between `**` marks are the ones to make stand out. */
  text: string;
  /** What the text is about, one property at a time; empty when it is about no items. */
  lines: readonly CoachLine[];
  /** More of the same thought, said in an ordinary voice after the text. */
  detail: string | null;
  /** A sentence under the lines, when there is more to say. */
  note: string | null;
  /**
   * What the player can do besides tapping: hear the coach's next thought, go on to the next
   * step, or leave for the puzzle.
   */
  next: 'beat' | 'step' | 'finish' | null;
};

/** An answer drawn for the player to pick: a word, or an item when `card` is given. */
export type CoachOption = {
  label: string;
  card: CardId | null;
  named: boolean;
  only: Property | null;
  right: boolean;
};

export type Coach = Talk & {
  /** The answers to the coach's question, when it is waiting for one. */
  options: readonly CoachOption[] | null;
  /** Whether the right answer goes straight on to the coach's next thought. */
  quick: boolean;
  /**
   * The words of the way on to the coach's next thought, when there is one to go to. While
   * there are options or a way on, the coach is still reasoning and the board waits.
   */
  go: string | null;
  /** The items the coach has ruled out so far, which are dimmed. */
  dim: readonly CardId[];
  /** The items the coach is pointing at, which blink. */
  pulse: readonly CardId[];
  /** The items to select for the player, one at a time. */
  pick: readonly CardId[];
};

const CONTINUE = 'Tap to continue';

export type CoachWords = { app: AppInfo; look: Look; palette: Palette };

const three = (cards: readonly CardId[]): [Card, Card, Card] | null => {
  const [a, b, c] = cards.map(cardFromId);
  return a === undefined || b === undefined || c === undefined
    ? null
    : [a, b, c];
};

/** Three items checked one property at a time: same, different, or "two red, one teal". */
const checkLines = (
  cards: readonly CardId[],
  { app, look, palette }: CoachWords
): CoachLine[] => {
  const items = three(cards);
  if (items === null) return [];
  return shownProperties(app).map((property): CoachLine => {
    const label = look.labels[property];
    const relation = relationOf(items, property);
    if (relation === 'mixed') {
      return {
        label,
        relation: null,
        text: mixedText(items, property, look, palette),
        kind: 'fail',
      };
    }
    return {
      label,
      relation,
      text:
        relation === 'same'
          ? `all ${valueName(look, items[0], property, palette)}`
          : 'one of each',
      kind: 'pass',
    };
  });
};

/** What two items of a match say about the third: "both diamond → diamond", "red + teal → gold". */
const clueLines = (
  cards: readonly CardId[],
  { app, look, palette }: CoachWords
): CoachLine[] => {
  const [a, b] = cards.map(cardFromId);
  if (a === undefined || b === undefined) return [];
  return shownProperties(app).map((property): CoachLine => {
    const first = valueName(look, a, property, palette);
    const second = valueName(look, b, property, palette);
    const names = look.valueNames(property, palette);
    const third =
      names[(3 - propertyValue(a, property) - propertyValue(b, property)) % 3];
    return {
      label: look.labels[property],
      relation: null,
      text:
        first === second
          ? `both ${first} → ${first}`
          : `${first} + ${second} → ${third ?? ''}`,
      kind: 'clue',
    };
  });
};

/** "The teal diamond": the item the last two matches found have in common, or "One patch". */
const sharedItem = (
  state: GameState,
  { look, palette }: CoachWords
): string => {
  const [earlier, later] = state.found.slice(-2);
  const id = earlier?.find((item) => later?.includes(item));
  if (id === undefined) return `One ${look.noun}`;
  const card = cardFromId(id);
  return `The ${valueName(look, card, 'colour', palette)} ${valueName(look, card, 'shape', palette)}`;
};

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/** One answer the player can pick for a question of the coach's. */
export type Option = {
  label: string;
  /** The item to draw on the answer: the answer itself, or a picture of the word. */
  card: CardId | null;
  /** Whether the label is written beside the picture, as it is when the answer is a word. */
  named: boolean;
  /** The one property the picture is of, drawn without the others; null for a whole item. */
  only: Property | null;
  /** Why this answer is wrong; null for the right one. */
  why: string | null;
};

/**
 * A question the coach asks in a thought. A quick one goes straight on to the next thought,
 * which confirms the answer; otherwise the coach says `lead` and `detail` once the player has
 * picked the right answer. `after` is the items ruled out by then, which are dimmed as the
 * answer is picked.
 */
export type Ask = {
  options: readonly Option[];
  quick: boolean;
  lead: string;
  detail: string;
  after: readonly CardId[];
};

/**
 * One thought of the coach's reasoning in a step: what it says, how many items of the step's
 * match are marked while it says it, the items ruled out by then, which are dimmed, and the
 * items it is talking about, which blink. A thought with a question waits for the right
 * answer; one without is read and passed. The last thought of a step is the one the player
 * acts on by tapping the board. With `pick` the marked items are selected for the player, and
 * with `checked` the panel lists how the marked items compare, one property at a time.
 */
export type Beat = {
  lead: string;
  detail: string;
  shown: number;
  dim: readonly CardId[];
  pulse: readonly CardId[];
  pick: boolean;
  checked: boolean;
  ask: Ask | null;
};

/**
 * Whether the game is where the coach's reasoning expects it: the player has found the matches
 * of the steps before this one and no others. Off it, the coach says only what is true of any
 * table.
 */
export const onScript = (stage: number, found: readonly TernIds[]): boolean => {
  const keys = new Set(found.map(ternKey));
  return (
    found.length === stage &&
    STEP_TERNS.slice(0, stage).every((tern) => keys.has(ternKey(tern)))
  );
};

/**
 * A partner for the item the fifth step starts from that leads nowhere: the third item the two
 * need is not on the board.
 */
export const DEAD_PARTNER: CardId = 3;

const TRITS: readonly Trit[] = [0, 1, 2];

const PROPERTIES: readonly Property[] = ['shape', 'colour', 'number', 'fill'];

const toTrit = (value: number): Trit => (value === 1 ? 1 : value === 2 ? 2 : 0);

/** The card with one property changed. */
const withValue = (card: Card, property: Property, value: Trit): Card =>
  property === 'shape'
    ? { ...card, shape: value }
    : property === 'colour'
      ? { ...card, colour: value }
      : property === 'number'
        ? { ...card, count: value }
        : { ...card, fill: value };

/** The value that makes a property all the same or all different with two others. */
const thirdValue = (x: Card, y: Card, property: Property): Trit =>
  toTrit((6 - propertyValue(x, property) - propertyValue(y, property)) % 3);

/** The one item that makes a match with two others, whether or not it is on the board. */
export const thirdOf = (p: CardId, q: CardId): CardId => {
  const [x, y] = [cardFromId(p), cardFromId(q)];
  return cardToId({
    shape: thirdValue(x, y, 'shape'),
    colour: thirdValue(x, y, 'colour'),
    count: thirdValue(x, y, 'number'),
    fill: thirdValue(x, y, 'fill'),
  });
};

/** Whether a description starts with how many there are, so it takes no article. */
const counted = (words: string): boolean => /^(one|two|three) /.test(words);

/** "a" or "an", for the word that follows. */
const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/** "a red gingham diamond", or "one teal outlined bar" where the description counts. */
const withArticle = (words: string): string =>
  counted(words) ? words : `${article(words)} ${words}`;

/** "a red gingham diamond", or "a card with one teal outlined bar" where the name counts. */
const describeItem = (card: Card, { look, palette }: CoachWords): string => {
  const text = look.describe(card, palette);
  return counted(text) ? `a ${look.noun} with ${text}` : withArticle(text);
};

/**
 * Up to two items of the board that are one property away from the third item two others need,
 * to stand beside it as the choices the player is given.
 */
export const nearMisses = (p: CardId, q: CardId): CardId[] => {
  const third = cardFromId(thirdOf(p, q));
  return WALKTHROUGH_BOARD.filter(
    (id) =>
      id !== p &&
      id !== q &&
      PROPERTIES.filter(
        (property) =>
          propertyValue(cardFromId(id), property) !==
          propertyValue(third, property)
      ).length === 1
  ).slice(0, 2);
};

/**
 * The coach's reasoning for a step, one thought at a time. It is written for this board: each
 * thought is about the items that are out, by the names the look gives their values. Most
 * thoughts ask the player something, so the player does the reasoning and the coach confirms
 * it.
 */
export const stageBeats = (stage: number, words: CoachWords): Beat[] => {
  const { app, look, palette } = words;
  const tern = STEP_TERNS[stage] ?? [0, 0, 0];
  const out = stageItems(stage);
  const properties = shownProperties(app);
  const name = (id: CardId, property: Property): string =>
    valueName(look, cardFromId(id), property, palette);
  const lower = (property: Property): string =>
    look.labels[property].toLowerCase();
  const listed = (names: readonly string[]): string =>
    names.length < 2
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
  /** These items together, each once. */
  const union = (...groups: (readonly CardId[])[]): CardId[] => [
    ...new Set(groups.flat()),
  ];
  const [a, b, c] = tern;
  const [cardA, cardB] = [cardFromId(a), cardFromId(b)];
  const { noun, nouns } = look;
  const describe = (card: Card): string => describeItem(card, words);
  /** "a diamond", "red", "houndstooth": a value as the thing an item is. */
  const being = (value: string, property: Property): string =>
    property === 'shape' ? withArticle(value) : value;
  /** "is teal", "is a diamond", "has 1": an item having a value. */
  const having = (value: string, property: Property): string =>
    property === 'number' ? `has ${value}` : `is ${being(value, property)}`;
  /** "is **teal**", "is **a diamond**", "has **1**": an item having a value, with the value bold. */
  const havingBold = (id: CardId, property: Property): string =>
    property === 'number'
      ? `has **${name(id, property)}**`
      : `is **${being(name(id, property), property)}**`;
  /** "two diamonds and one square": how three items split on a property they fail on. */
  const split = (cards: Cards3, property: Property): string =>
    mixedText(cards, property, look, palette).replace(', ', ' and ');
  /** Why three items are not a match on a property, for a wrong answer. */
  const mixed = (cards: Cards3, property: Property): string =>
    `**Not quite.** That would make ${split(cards, property)}, which a ${app.match} can't have.`;

  type Extra = {
    dim?: readonly CardId[];
    pulse?: readonly CardId[];
    checked?: boolean;
  };
  // From the second step on the coach selects the marked items itself.
  const pick = stage > 0;
  const tell = (
    lead: string,
    detail: string,
    shown: number,
    { dim = [], pulse = [], checked = false }: Extra = {}
  ): Beat => ({ lead, detail, shown, dim, pulse, pick, checked, ask: null });
  /** A question whose right answer goes straight on: the next thought confirms it. */
  const quick = (
    lead: string,
    detail: string,
    shown: number,
    options: readonly Option[],
    { dim = [], pulse = [] }: Extra = {},
    after: readonly CardId[] = dim
  ): Beat => ({
    lead,
    detail,
    shown,
    dim,
    pulse,
    pick,
    checked: false,
    ask: { options, quick: true, lead: '', detail: '', after },
  });
  const word = (label: string, why: string | null): Option => ({
    label,
    card: null,
    named: false,
    only: null,
    why,
  });
  const yesNo = (right: 'Yes' | 'No', why: string): Option[] =>
    (['Yes', 'No'] as const).map((answer) =>
      word(answer, answer === right ? null : why)
    );

  /** What two marked items say the third's value of a property must be, as a question. */
  const valueQuestion = (property: Property) => {
    const right = thirdValue(cardA, cardB, property);
    const names = look.valueNames(property, palette);
    const same = propertyValue(cardA, property) === right;
    const plural = property === 'shape' && look.pluralShapes ? 's' : '';
    return {
      right: names[right],
      same,
      /** What is seen: "Both selected patches are diamonds." */
      seen: same
        ? property === 'number'
          ? `Both selected ${nouns} have **${name(a, property)}**.`
          : `Both selected ${nouns} are **${name(a, property)}${plural}**.`
        : `One selected ${noun} ${havingBold(a, property)} and the other ${havingBold(b, property)}.`,
      asks:
        property === 'number'
          ? `What number does the third ${noun} need?`
          : `What ${lower(property)} does the third ${noun} have to be?`,
      /** The question with the rule that answers it spelled out. */
      rule: same
        ? `They match, so the third has to match too. What ${lower(property)} is that?`
        : `They differ, so the third has to be different from both. What ${lower(property)} is that?`,
      reason: `That makes the ${lower(property)}s all ${same ? 'the same' : 'different'}.`,
      /** Each value drawn by itself, so the name has a picture beside it. */
      options: TRITS.map((value): Option => ({
        label: upperFirst(names[value]),
        card: cardToId(withValue(cardA, property, value)),
        named: true,
        only: property,
        why:
          value === right
            ? null
            : mixed(
                [cardA, cardB, withValue(cardA, property, value)],
                property
              ),
      })),
      /** The items out that the right answer rules out, beyond those ruled out already. */
      gone: (dim: readonly CardId[]): CardId[] =>
        out.filter(
          (id) =>
            !tern.includes(id) &&
            !dim.includes(id) &&
            propertyValue(cardFromId(id), property) !== right
        ),
    };
  };

  /**
   * The third item for a pair, between two near misses that each get one property wrong, as
   * items to pick from. `order` is where the right one goes.
   */
  const thirdOptions = (p: CardId, q: CardId, order: number): Option[] => {
    const [x, y] = [cardFromId(p), cardFromId(q)];
    const right = cardFromId(thirdOf(p, q));
    const misses = (['shape', 'fill'] as const).map((property): Option => {
      const wrong = toTrit((propertyValue(right, property) + 1) % 3);
      const card = withValue(right, property, wrong);
      return {
        label: look.describe(card, palette),
        card: cardToId(card),
        named: false,
        only: null,
        why: mixed([x, y, card], property),
      };
    });
    const answer: Option = {
      label: look.describe(right, palette),
      card: cardToId(right),
      named: false,
      only: null,
      why: null,
    };
    return [...misses.slice(0, order), answer, ...misses.slice(order)];
  };

  if (stage === 0) {
    const items = three(tern);
    if (items === null) return [];
    const isSame = (property: Property): boolean =>
      relationOf(items, property) === 'same';
    /** "Yes, all teal." or "Yes, all different.", for the answer to the question before. */
    const yes = (property: Property): string =>
      isSame(property) ? `Yes, all ${name(a, property)}` : `Yes, all different`;
    const options = (property: Property): Option[] => {
      const same = isSame(property);
      const values = listed(
        tern.map((id) => being(name(id, property), property))
      );
      const again = same
        ? `**Not quite.** All three ${nouns} ${property === 'number' ? 'have' : 'are'} ${name(a, property)}.`
        : `**Not quite.** They are ${values}, so no two are alike.`;
      return [
        word('All the same', same ? null : again),
        word('All different', same ? again : null),
        word('Two alike, one not', again),
      ];
    };
    const question = `Are they all the same, all different, or two alike and one not?`;
    const checks = properties.map((property, i): Beat => {
      const lead =
        i === 0
          ? `Look at the **${lower(property)}s** of the three ${nouns} on the table.`
          : `Now look at their **${lower(property)}s**.`;
      if (i === properties.length - 1) {
        // The last answer is confirmed by the thought after it.
        return quick(lead, question, 0, options(property));
      }
      // Each answer before it is explained before the coach goes on.
      return {
        lead,
        detail: question,
        shown: 0,
        dim: [],
        pulse: [],
        pick,
        checked: false,
        ask: {
          options: options(property),
          quick: false,
          lead: `**${yes(property)}.**`,
          detail:
            i === 0
              ? `The ${lower(property)}s in a ${app.match} have to be all the same or all different, so these ${lower(property)}s are fine for a ${app.match}.`
              : `The ${lower(property)}s have to be all the same or all different too, so these ${lower(property)}s are fine as well.`,
          after: [],
        },
      };
    });
    const final = properties.at(-1);
    return [
      tell(
        `A ${app.match} is three ${nouns} where the ${listed(properties.map(lower))} are each **all the same or all different**.`,
        `Let's go through these three one feature at a time.`,
        0
      ),
      ...checks,
      tell(
        `${final === undefined ? '' : `**${yes(final)}**, so `}these three are a ${app.match}.`,
        `Tap all three ${nouns}.`,
        3,
        { checked: true }
      ),
    ];
  }

  if (stage === 1) {
    // Shape, then colour, then whatever else the rule looks at, with the fill last.
    const order = [
      ...properties.filter((property) => property !== 'fill'),
      ...properties.filter((property) => property === 'fill'),
    ];
    const questions = order.map(valueQuestion);
    const beats: Beat[] = [];
    // What the answer before said, when it went straight on to this question.
    let carried = '';
    let dim: readonly CardId[] = [];
    questions.forEach((question, i) => {
      const gone = question.gone(dim);
      const after = union(dim, gone);
      // Each kind of reasoning is spelled out the first time it comes up.
      const explain = !questions
        .slice(0, i)
        .some((earlier) => earlier.same === question.same);
      const answer = `**Yes, it has to be ${being(question.right, order[i] ?? 'shape')}.**`;
      const last = i === questions.length - 1;
      const lead = `${carried}${question.seen}`;
      if (explain && !last) {
        beats.push({
          lead,
          detail: question.rule,
          shown: 2,
          dim,
          pulse: [],
          pick,
          checked: false,
          ask: {
            options: question.options,
            quick: false,
            lead: answer,
            detail:
              gone.length > 0
                ? `${question.reason} The ${nouns} that just went grey can't be the third.`
                : question.reason,
            after,
          },
        });
        carried = '';
      } else {
        beats.push(
          quick(
            lead,
            explain ? question.rule : question.asks,
            2,
            question.options,
            { dim },
            after
          )
        );
        carried = explain ? `${answer} ${question.reason} ` : `${answer} `;
      }
      dim = after;
    });
    return [
      tell(
        `Some new ${nouns} are on the table, and **two are selected** for you.`,
        `Now let's work out what the third has to be.`,
        2
      ),
      ...beats,
      tell(
        carried.trim(),
        `Only one ${noun} fits every answer. Tap it to finish the ${app.match}.`,
        2,
        { dim, pulse: [c] }
      ),
    ];
  }

  if (stage === 2) {
    const shared = properties.filter(
      (property) => name(a, property) === name(b, property)
    );
    const compares = properties.map((property, i): Beat => {
      const same = shared.includes(property);
      const before = properties[i - 1];
      const again = `**Not quite.** One ${having(name(a, property), property)} and the other ${having(name(b, property), property)}.`;
      return quick(
        before === undefined
          ? `Your turn to compare the two selected ${nouns}.`
          : `**Yes, ${shared.includes(before) ? `the same ${lower(before)}` : `different ${lower(before)}s`}.** Now their **${lower(property)}s**.`,
        before === undefined
          ? `Are they the same **${lower(property)}** or different ${lower(property)}s?`
          : `Are they the same ${lower(property)} or different ${lower(property)}s?`,
        2,
        [
          word(`Same ${lower(property)}`, same ? null : again),
          word(`Different ${lower(property)}s`, same ? again : null),
        ]
      );
    });
    const colour = valueQuestion('colour');
    const ruledOut = colour.gone([]);
    const left = out.filter(
      (id) => id !== a && id !== b && !ruledOut.includes(id)
    );
    return [
      ...compares,
      quick(
        shared.length === 0
          ? `They share nothing, so the third has to **differ from both in everything**.`
          : `They only share the ${listed(shared.map(lower))}, so the third **differs from both in everything else**.`,
        `What colour does that make it?`,
        2,
        colour.options,
        {},
        ruledOut
      ),
      tell(
        `**Yes, ${colour.right}.** ${upperFirst(COUNTS[left.length] ?? '')} ${colour.right} ${nouns} are blinking.`,
        `Tap the one that is a **different ${lower('shape')} and a different ${lower('fill')}** from both selected ${nouns}.`,
        2,
        { dim: ruledOut, pulse: left }
      ),
    ];
  }

  if (stage === 3) {
    const choices = [c, ...nearMisses(a, b)];
    // A property the two selected items share, which every item to choose from has too.
    const shared = properties.find(
      (property) =>
        name(a, property) === name(b, property) &&
        choices.every((id) => name(id, property) === name(a, property))
    );
    const count = COUNTS[choices.length] ?? '';
    // "octagons", or "gingham patches" for a property whose values are not things.
    const alike =
      shared === undefined
        ? nouns
        : shared === 'shape' && look.pluralShapes
          ? `${name(a, shared)}s`
          : `${name(a, shared)} ${nouns}`;
    return [
      tell(
        shared === undefined
          ? `The two selected ${nouns} make a ${app.match} with one of the ${count} blinking ones.`
          : `${valueQuestion(shared).seen} The third has to match, which leaves only the ${count} remaining ${alike} blinking.`,
        `Use the same logic as the last ${app.match} to pick one.`,
        2,
        { pulse: choices }
      ),
    ];
  }

  if (stage === 4) {
    // The match found earlier that the marked item is in, and a partner that leads nowhere.
    const before = STEP_TERNS.slice(0, stage).find((row) => row.includes(a));
    const known = (before ?? []).filter((id) => id !== a);
    const dead = DEAD_PARTNER;
    const missing = describe(cardFromId(thirdOf(a, dead)));
    const third = describe(cardFromId(c));
    return [
      quick(
        `Only **one ${noun} is selected** this time. It is already in a ${app.match} with the two blinking ${nouns}.`,
        `Could it make another ${app.match} with either of them?`,
        1,
        yesNo(
          'No',
          `**Not quite.** Two ${nouns} only ever fit one third, so a pair can only be in one ${app.match}.`
        ),
        { pulse: known },
        known
      ),
      quick(
        `**No**, a pair makes only one ${app.match}, so those two are out.`,
        `Try **any other ${noun}** as its partner. Which third would the blinking one need?`,
        1,
        thirdOptions(a, dead, 1),
        { dim: known, pulse: [dead] }
      ),
      quick(
        `**Yes, they'd need ${missing}.**`,
        `Is there one on the table?`,
        1,
        yesNo('No', `**Not quite.** None of the ${nouns} here is ${missing}.`),
        { dim: known, pulse: [dead] },
        union(known, [dead])
      ),
      quick(
        `**No**, so drop that partner. Most pairs lead nowhere.`,
        `**Try another.** Which third would the new blinking ${noun} need?`,
        1,
        thirdOptions(a, b, 2),
        { dim: union(known, [dead]), pulse: [b] }
      ),
      tell(`**Yes, ${third}.**`, `See if you can find one on the table.`, 2),
    ];
  }

  // The last step: no item of the match is marked. The coach narrows the search instead, by
  // trying one group of items at a time.
  const cards = three(tern);
  const board = WALKTHROUGH_BOARD;
  const fallback = [
    tell(
      `The last ${app.match} is yours to find, and nothing is selected this time.`,
      `Pick any two ${nouns}, work out what the third would be, then look for it.`,
      0
    ),
  ];
  // The property the last match has one value of, such as its shape.
  const held =
    cards === null
      ? undefined
      : properties.find((property) => relationOf(cards, property) === 'same');
  if (held === undefined) return fallback;
  const valueOf = (id: CardId, property: Property): number =>
    propertyValue(cardFromId(id), property);
  const withValueOf = (property: Property, value: number): CardId[] =>
    board.filter((id) => valueOf(id, property) === value);
  // Three items alike in another property that are not a match: a group to try first.
  const other = properties.find((property) => property !== held);
  const trio =
    other === undefined
      ? undefined
      : TRITS.map((value) => withValueOf(other, value)).find((group) => {
          const [p, q, r] = group;
          return (
            group.length === 3 &&
            p !== undefined &&
            q !== undefined &&
            thirdOf(p, q) !== r
          );
        });
  const trioCards = trio === undefined ? null : three(trio);
  const failing =
    trioCards === null
      ? undefined
      : properties.find(
          (property) => relationOf(trioCards, property) === 'mixed'
        );
  // A value of the held property with too few items to make a match.
  const few = TRITS.map((value) => withValueOf(held, value)).find(
    (group) => group.length > 0 && group.length < 3
  );
  const [fewItem] = few ?? [];
  if (
    other === undefined ||
    trio === undefined ||
    trioCards === null ||
    failing === undefined ||
    few === undefined ||
    fewItem === undefined
  ) {
    return fallback;
  }
  const plural = held === 'shape' && look.pluralShapes ? 's' : '';
  const trioName = name(trio[0] ?? a, other);
  const fewName = `${name(fewItem, held)}${plural}`;
  const lastName = `${name(a, held)}${plural}`;
  const parts = split(trioCards, failing);
  const count = COUNTS[few.length] ?? '';
  const start = tell(
    `One ${app.match} is left, and the last one is the hardest to find.`,
    `Don't scan all twelve ${nouns}. **Rule out one group at a time.**`,
    0
  );
  const tryTrio = quick(
    `Start with one **${lower(other)}**. Only three ${nouns} are **${trioName}**, so check them first.`,
    `Are the blinking ${nouns} a ${app.match}?`,
    0,
    yesNo('No', `**Not quite.** They are ${parts}.`),
    { pulse: trio }
  );
  // The other values of that property, which the last match has one item of each.
  const rest = TRITS.filter((value) => value !== valueOf(trio[0] ?? a, other))
    .map((value) => look.valueNames(other, palette)[value] ?? '')
    .join(' and ');
  const mixedOther = cards !== null && relationOf(cards, other) === 'different';
  const tryFew = (lead: string): Beat =>
    quick(
      lead,
      `Could the ${app.match} be all **${fewName}**? They're blinking.`,
      0,
      yesNo(
        'No',
        `**Not quite.** There are only ${count} ${fewName}, and a ${app.match} needs three.`
      ),
      { pulse: few }
    );
  /** The items of a group that are the only one of their value of the other property. */
  const singlesOf = (group: readonly CardId[]): CardId[] =>
    group.filter(
      (id) =>
        group.filter((item) => valueOf(item, other) === valueOf(id, other))
          .length === 1
    );
  // With one item of each value in the match, the singles of its group have to be in it.
  const singles = singlesOf(withValueOf(held, valueOf(a, held)));
  const [p, q] = singles;
  if (
    !mixedOther ||
    p === undefined ||
    q === undefined ||
    singles.length !== 2 ||
    !singles.every((id) => tern.includes(id))
  ) {
    return [
      start,
      tryTrio,
      tryFew(`**No, they are ${parts}.** So try one ${lower(held)} instead.`),
      tell(
        `**No, only ${count}.** So look at the ${lastName}.`,
        `Pick two, work out the third, and look for it.`,
        0
      ),
    ];
  }
  return [
    start,
    tryTrio,
    tell(
      `**No, they are ${parts}.**`,
      `You'd check ${rest} the same way. To save time: neither has a ${app.match} left, so the last one has one ${noun} of each ${lower(other)}.`,
      0
    ),
    tryFew(`Now go through the **${lower(held)}s**.`),
    tell(
      `**No, only ${count}.** Try the **${lastName}** next.`,
      `Only one is ${name(p, other)} and only one is ${name(q, other)}, so a ${app.match} with every ${lower(other)} needs both.`,
      0,
      { pulse: singles }
    ),
    quick(
      `So the two blinking ${lastName} **have to be in the ${app.match}**.`,
      `Which third do they need?`,
      0,
      thirdOptions(p, q, 0),
      { pulse: singles }
    ),
    tell(
      `**Yes, ${describe(cardFromId(thirdOf(p, q)))}.** That's the last ${app.match}.`,
      `Find all three ${nouns} and tap them.`,
      0
    ),
  ];
};

/** What the coach says when a step's match is found. */
const lesson = (stage: number, state: GameState, words: CoachWords): Talk => {
  const { app, look } = words;
  const done = {
    tone: 'good',
    detail: null,
    lines: [],
    note: null,
    next: 'step',
  } as const;
  if (stage === 0) {
    return {
      ...done,
      text: `**That's a ${app.match}.** Every feature was either all the same or all different, and that's the whole rule.`,
    };
  }
  if (stage === 1) {
    return {
      ...done,
      text: `**That's another ${app.match}.** ${sharedItem(state, words)} is in both ${app.matches}, because a ${look.noun} can be used in more than one.`,
    };
  }
  if (stage === 2) {
    return {
      ...done,
      text: `**Found it.** You worked out the third ${look.noun} from the other two, and that works for any pair.`,
    };
  }
  const found = state.found.length;
  const left = TERNS_PER_BOARD - found;
  const newest = state.found.at(-1);
  return {
    ...done,
    text: `**That's ${COUNTS[found] ?? ''} ${app.matches}.** ${upperFirst(COUNTS[left] ?? '')} left.`,
    lines: newest === undefined ? [] : checkLines(newest, words),
  };
};

/** What the coach says about the items that are marked. */
const guide = (marked: readonly CardId[], words: CoachWords): Talk => {
  const { app, look } = words;
  const asking = {
    tone: 'info',
    detail: null,
    note: null,
    next: null,
  } as const;
  if (marked.length >= 3) {
    return {
      ...asking,
      text: `**Tap the three glowing ${look.nouns}.** Together they are a ${app.match}.`,
      lines: checkLines(marked, words),
    };
  }
  if (marked.length === 2) {
    return {
      ...asking,
      text: `**Two ${look.nouns} are glowing.** Here's how to work out the third.`,
      lines: clueLines(marked, words),
    };
  }
  return {
    ...asking,
    text: `**One ${look.noun} is glowing.** Pair it with another, work out the third, and see if it's on the table.`,
    lines: [],
  };
};

/** What the coach says when it is not in the middle of a step's reasoning. */
const talkFor = (stage: number, state: GameState, words: CoachWords): Talk => {
  const { app, look } = words;
  const wrong = state.shaking ?? state.wrong;
  const marked = hintedCards(state.hint, state.found);
  if (wrong !== null) {
    const help = marked.length >= 3 ? `Tap the glowing ${look.nouns}.` : '';
    return {
      tone: 'bad',
      text: `**Not quite, that isn't a ${app.match}.** One feature has two alike and one different. ${help}`.trim(),
      detail: null,
      lines: checkLines(wrong, words),
      note: null,
      next: null,
    };
  }
  if (state.finished) {
    return {
      tone: 'good',
      text: `You found all six ${app.matches}!`,
      detail: null,
      lines: [],
      note: null,
      next: 'finish',
    };
  }
  if (state.found.length > stage) return lesson(stage, state, words);
  if (state.notice === 'already_found') {
    return {
      tone: 'info',
      text: `You found that ${app.match} already. Try another.`,
      detail: null,
      lines: [],
      note: null,
      next: null,
    };
  }
  if (marked.length > 0) return guide(marked, words);
  return {
    tone: 'info',
    text: `Pick any two ${look.nouns}, **work out what the third would be**, then look for it.`,
    detail: null,
    lines: [],
    note: null,
    next: null,
  };
};

/** Where the player is in a step's reasoning. */
export type Progress = {
  /** Which of the step's thoughts the coach is on. */
  beat: number;
  /** Whether the player has picked the right answer to the thought's question. */
  answered: boolean;
  /** The wrong answer picked last, as its place among the options, or null. */
  wrong: number | null;
};

/**
 * What the coach says about two items the player has selected with nothing marked: the third
 * they need, by name and not by pointing at it, or that they are in a match found already.
 */
const pairTalk = (
  state: GameState,
  words: CoachWords
): { text: string; detail: string } | null => {
  const [p, q] = state.selected;
  if (p === undefined || q === undefined || state.selected.length !== 2) {
    return null;
  }
  const { app, look } = words;
  if (state.found.some((row) => row.includes(p) && row.includes(q))) {
    return {
      text: `Those two are **already in a ${app.match}** you found.`,
      detail: `Tap one of them again to drop it, and try a different pair.`,
    };
  }
  return {
    text: `Those two would need **${describeItem(cardFromId(thirdOf(p, q)), words)}** as a third.`,
    detail: `Look for one. If there isn't one, tap either ${look.noun} again to drop it.`,
  };
};

/**
 * What the coach says for the game as it stands in a stage: why the last guess was wrong, what
 * the match just found showed, the thought the player has reached in the step's reasoning (when
 * `progress` is given), why the marked items are a match, or how to look for the next.
 */
export const coachFor = (
  stage: number,
  state: GameState,
  words: CoachWords,
  progress: Progress | null = null
): Coach => {
  const beats = progress === null ? [] : stageBeats(stage, words);
  const thought = progress === null ? undefined : beats[progress.beat];
  const over = state.finished || state.found.length > stage;
  const busy =
    over ||
    (state.shaking ?? state.wrong) !== null ||
    state.notice === 'already_found';
  const marked = hintedCards(state.hint, state.found);
  const still = { options: null, quick: false, go: null } as const;
  if (progress === null || thought === undefined || busy) {
    // What the coach has ruled out and pointed at stays while it explains a wrong guess.
    const keep = thought !== undefined && !over;
    const pair = !busy && marked.length === 0 ? pairTalk(state, words) : null;
    const talk = talkFor(stage, state, words);
    return {
      ...(pair === null ? talk : { ...talk, ...pair }),
      ...still,
      dim: keep ? thought.dim : [],
      pulse: keep ? thought.pulse : [],
      pick: keep && thought.pick ? marked : [],
    };
  }
  const plain = { tone: 'info', lines: [], note: null } as const;
  const { ask } = thought;
  if (ask === null) {
    const last = progress.beat >= beats.length - 1;
    const pair = last && marked.length === 0 ? pairTalk(state, words) : null;
    return {
      ...plain,
      ...still,
      text: pair?.text ?? thought.lead,
      detail: pair?.detail ?? thought.detail,
      lines: thought.checked ? checkLines(marked, words) : [],
      next: last ? null : 'beat',
      go: last ? null : CONTINUE,
      dim: thought.dim,
      pulse: thought.pulse,
      pick: thought.pick ? marked : [],
    };
  }
  if (progress.answered && !ask.quick) {
    return {
      ...plain,
      ...still,
      tone: 'good',
      text: ask.lead,
      detail: ask.detail,
      next: 'beat',
      go: CONTINUE,
      dim: ask.after,
      pulse: [],
      pick: thought.pick ? marked : [],
    };
  }
  const why =
    progress.wrong === null ? null : (ask.options[progress.wrong]?.why ?? null);
  return {
    ...plain,
    tone: why === null ? 'info' : 'bad',
    text: why ?? thought.lead,
    detail: why === null ? thought.detail : `Try again.`,
    next: null,
    options: ask.options.map((option) => ({
      label: option.label,
      card: option.card,
      named: option.named,
      only: option.only,
      right: option.why === null,
    })),
    quick: ask.quick,
    go: null,
    dim: thought.dim,
    pulse: thought.pulse,
    pick: thought.pick ? marked : [],
  };
};

/** The written rules, as short lines for the walkthrough's last page. */
export const rulesSummary = ({ app, look }: CoachWords): string[] => {
  const features = shownProperties(app).map(
    (property) => `the ${look.labels[property].toLowerCase()}`
  );
  const list = `${features.slice(0, -1).join(', ')} and ${features.at(-1) ?? ''}`;
  return [
    `There are six ${app.matches} in the twelve ${look.nouns}. Find them all as fast as you can.`,
    `A ${app.match} is three ${look.nouns} where ${list} are each all the same or all different.`,
    `If any feature has two alike and one different, it isn't a ${app.match}.`,
    `A ${look.noun} can be in more than one ${app.match}.`,
    `A wrong guess costs nothing. A hint adds ${HINT_PENALTY_MS / 1000} seconds to your time.`,
    `The timer starts when you press Play and keeps running if you leave.`,
  ];
};
