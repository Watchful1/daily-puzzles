// What an app supplies to draw the game: for each look it offers, how one item and the playing
// board are drawn. Everything else on screen is common to the apps.
import { createContext, useContext } from 'react';
import type { ComponentType } from 'react';
import type {
  CardId,
  CollectionPuzzle,
  CollectionResult,
  TernIds,
} from '../shared/api.ts';
import type { AppInfo } from '../shared/apps.ts';
import type { Card } from '../shared/cards.ts';
import type { GameState } from './logic/gameState.ts';
import type { Look, Property } from './logic/looks.ts';
import type { Timer } from './logic/timer.ts';

export type ItemProps = {
  card: Card;
  className?: string;
  /** Hide from assistive tech, for items that sit inside a labelled button or list. */
  decorative?: boolean;
  /**
   * Draw this one property of the item by itself, as a sample of the value with nothing said
   * about the others. A look that cannot draws the whole item.
   */
  only?: Property;
};

export type PlayAreaProps = {
  state: GameState;
  timer: Timer;
  onTap: (card: CardId) => void;
  /**
   * Items of the board that are not out yet: their places are left empty. Given only by the
   * walkthrough, which deals its board a few items at a time.
   */
  hidden?: readonly CardId[] | undefined;
  /** Items to draw dimmed, because the walkthrough's coach has ruled them out. */
  dimmed?: readonly CardId[] | undefined;
  /** Items to draw blinking, because the walkthrough's coach is pointing at them. */
  pulsing?: readonly CardId[] | undefined;
  /** The space to fill, in px. Nothing may overflow it. */
  width: number;
  height: number;
};

export type FigureProps = {
  board: readonly CardId[];
  terns: readonly TernIds[];
  /** The height to draw at, in px. */
  size: number;
};

/**
 * A puzzle of the player's collection as the client holds it. `result` is the player's result
 * once it has been loaded: null for a puzzle not finished, and for a finished one until then.
 */
export type CollectedPuzzle = CollectionPuzzle & {
  result: CollectionResult | null;
};

export type RecordProps = {
  terns: readonly TernIds[];
  /** The time each tern was found at, in the same order; null where it is not known. */
  foundAtMs: readonly (number | null)[];
  /**
   * The player's collection, oldest first, for a look that shows the puzzles next to this one.
   * Empty until it has loaded, and for a logged-out visitor.
   */
  puzzles: readonly CollectedPuzzle[];
  /** The date of the puzzle on screen. */
  today: string;
  /** Opens another puzzle's post. */
  onOpen: (puzzle: CollectedPuzzle) => void;
  /** Asks for the results of the puzzles of these dates to be loaded, if they are not yet. */
  onNeed: (dates: readonly string[]) => void;
  /** The space to fill, in px. Nothing may overflow it. */
  width: number;
  height: number;
};

export type CollectionProps = {
  /** Every posted puzzle, oldest first, with the player's result where it has been loaded. */
  puzzles: readonly CollectedPuzzle[];
  /** The date of the puzzle on screen. */
  today: string;
  /** Opens another puzzle's post. */
  onOpen: (puzzle: CollectedPuzzle) => void;
  /** Asks for the results of the puzzles of these dates to be loaded, if they are not yet. */
  onNeed: (dates: readonly string[]) => void;
  /** The space to fill, in px. Nothing may overflow it. */
  width: number;
  height: number;
};

export type LookKit = {
  /** The look's wording and colours. */
  look: Look;
  /** One item drawn on its own at any size. */
  Item: ComponentType<ItemProps>;
  /** The twelve items to tap and the record of what has been found. */
  PlayArea: ComponentType<PlayAreaProps>;
  /** Whether the play area shows the timer and the found count itself, so the header leaves them out. */
  showsOwnTimer: boolean;
  /** Whether the finish sound waits for the finished cloth to be stitched and then flicked. */
  sewnSounds?: boolean;
  /**
   * How long the play area takes to show the finished puzzle, in ms, when it has something to
   * show (Patchwork quilts the whole quilt). The results wait this long, or until a tap.
   */
  finishMs?: number;
  /** A picture of the game for the ready screen, `height` px tall, if the look has one. */
  Hero?: ComponentType<{ height: number }>;
  /** A picture of the finished puzzle for the results card, if the look has one. */
  Figure?: ComponentType<FigureProps>;
  /**
   * The found matches with their times on the results screen, if the look draws them its own way
   * rather than as a list of rows.
   */
  Record?: ComponentType<RecordProps>;
  /**
   * The player's collection of puzzles as the look draws it, with the name of their tab on the
   * results screen ("Quilts"). Without it the results screen has no such tab.
   */
  collection?: { name: string; View: ComponentType<CollectionProps> };
  /** A tiny picture of the look for the look switch, `height` px tall. */
  Preview: ComponentType<{ height: number }>;
  /** A sentence added to the written rules about playing, if the look needs one. */
  rulesNote?: (app: AppInfo) => string;
};

/** The looks an app offers. The first is the one a new player gets. */
export type GameKit = { looks: readonly [LookKit, ...LookKit[]] };

export const KitContext = createContext<GameKit | null>(null);

/** The app's looks and how each is drawn. */
export const useKit = (): GameKit => {
  const kit = useContext(KitContext);
  if (kit === null) throw new Error('No game kit: wrap the app in KitProvider');
  return kit;
};

/** The kit's entry for a look id, or its first look for an unknown or missing id. */
export const lookKitById = (kit: GameKit, id: unknown): LookKit =>
  kit.looks.find((entry) => entry.look.id === id) ?? kit.looks[0];
