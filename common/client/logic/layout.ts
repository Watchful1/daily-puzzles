// Sizing helpers that fit the board and the found-terns panel into the measured play area.
import { TERNS_PER_BOARD } from '../../shared/cards.ts';

/** Cards are drawn on a 150 x 100 viewBox. */
export const CARD_ASPECT = 1.5;

/** Where the found panel sits relative to the board. */
export type PanelPlacement = 'beside' | 'below';

/** A wide area suits the panel beside the board; any other area suits it below. */
export const choosePlacement = (
  width: number,
  height: number
): PanelPlacement => (width > height ? 'beside' : 'below');

export type Fit = { cardWidth: number; cardHeight: number };

/** The largest card size, in whole pixels, for which a cols x rows grid fits in the area. */
export const fitGrid = (
  areaWidth: number,
  areaHeight: number,
  cols: number,
  rows: number,
  gap: number
): Fit => {
  const byWidth = (areaWidth - (cols - 1) * gap) / cols;
  const byHeight = ((areaHeight - (rows - 1) * gap) / rows) * CARD_ASPECT;
  const cardWidth = Math.max(0, Math.floor(Math.min(byWidth, byHeight)));
  return { cardWidth, cardHeight: Math.floor(cardWidth / CARD_ASPECT) };
};

/** Gap between board cards, in pixels. */
export const BOARD_GAP = 8;
/** Gap between mini cards of one tern in the found panel. */
export const MINI_GAP = 3;
/** Extra gap between the two terns that sit side by side in a two-column found panel. */
export const MINI_GROUP_GAP = 10;
/** Gap between the board and the found panel. */
export const STACK_GAP = 8;
/**
 * The widest a board card gets however large the play area is. A compact board keeps every card
 * within a short reach of the pointer or thumb.
 */
export const MAX_CARD_WIDTH = 104;
/** The widest a found-panel mini card gets. */
export const MAX_MINI_WIDTH = 54;
/** The widest a card gets in the results list of the six found terns. */
export const MAX_RESULT_CARD_WIDTH = 80;
/** The narrowest a mini card may get while the board still has room to grow. */
export const MIN_MINI_WIDTH = 40;
/** The shortest board card that is still a comfortable touch target. */
const TOUCH_CARD_HEIGHT = 44;
/** Mini card widths tried in turn, from comfortable down to anything that fits. */
const MINI_WIDTH_STEPS = [MIN_MINI_WIDTH, 32, 24, 16, 1];
/** The shape that suits the area is kept unless another gives cards more than 1 / this much larger. */
const PREFERRED_BIAS = 0.8;

export type PlayLayout = {
  /** Board columns: 4 x 3 cards, or 3 x 4 cards. */
  cols: 3 | 4;
  rows: 3 | 4;
  panel: PanelPlacement;
  cardWidth: number;
  cardHeight: number;
  miniWidth: number;
  miniHeight: number;
};

const cardHeightFor = (width: number): number =>
  Math.floor(width / CARD_ASPECT);

const NO_LAYOUT = (panel: PanelPlacement): PlayLayout => ({
  cols: panel === 'beside' ? 4 : 3,
  rows: panel === 'beside' ? 3 : 4,
  panel,
  cardWidth: 0,
  cardHeight: 0,
  miniWidth: 0,
  miniHeight: 0,
});

type Shape = { cols: 3 | 4; rows: 3 | 4; panel: PanelPlacement };

const SHAPES: Record<'wideBeside' | 'tallBelow' | 'wideBelow', Shape> = {
  /** A 4 x 3 board with a one-column panel to its right. */
  wideBeside: { cols: 4, rows: 3, panel: 'beside' },
  /** A 3 x 4 board with a two-column panel below it. */
  tallBelow: { cols: 3, rows: 4, panel: 'below' },
  /** A 4 x 3 board with a two-column panel below it, for areas that are short. */
  wideBelow: { cols: 4, rows: 3, panel: 'below' },
};

const withShape = (shape: Shape, card: number, mini: number): PlayLayout => ({
  ...shape,
  cardWidth: card,
  cardHeight: cardHeightFor(card),
  miniWidth: mini,
  miniHeight: cardHeightFor(mini),
});

const besideLayout = (
  shape: Shape,
  width: number,
  height: number,
  minMini: number
): PlayLayout | null => {
  const byHeight = Math.floor(
    ((height - (shape.rows - 1) * BOARD_GAP) / shape.rows) * CARD_ASPECT
  );
  const byWidth = Math.floor(
    (width - (shape.cols - 1) * BOARD_GAP) / shape.cols
  );
  const miniByHeight = Math.floor(
    ((height - (TERNS_PER_BOARD - 1) * MINI_GAP) / TERNS_PER_BOARD) *
      CARD_ASPECT
  );
  for (
    let card = Math.min(byHeight, byWidth, MAX_CARD_WIDTH);
    card > 0;
    card--
  ) {
    const boardWidth = shape.cols * card + (shape.cols - 1) * BOARD_GAP;
    const left = width - boardWidth - STACK_GAP;
    const mini = Math.min(
      Math.floor((left - 2 * MINI_GAP) / 3),
      miniByHeight,
      MAX_MINI_WIDTH
    );
    if (mini >= minMini) return withShape(shape, card, mini);
  }
  return null;
};

const belowLayout = (
  shape: Shape,
  width: number,
  height: number,
  minMini: number
): PlayLayout | null => {
  const miniByWidth = Math.min(
    Math.floor((width - 4 * MINI_GAP - MINI_GROUP_GAP) / 6),
    MAX_MINI_WIDTH
  );
  const maxCard = Math.min(
    Math.floor((width - (shape.cols - 1) * BOARD_GAP) / shape.cols),
    MAX_CARD_WIDTH
  );
  for (let card = maxCard; card > 0; card--) {
    const boardHeight =
      shape.rows * cardHeightFor(card) + (shape.rows - 1) * BOARD_GAP;
    const left = height - boardHeight - STACK_GAP;
    const miniByHeight = Math.floor(((left - 2 * MINI_GAP) / 3) * CARD_ASPECT);
    const mini = Math.min(miniByWidth, miniByHeight);
    if (mini >= Math.min(minMini, miniByWidth) && mini > 0) {
      return withShape(shape, card, mini);
    }
  }
  return null;
};

/**
 * The best of the three shapes for one smallest mini card width. The shape that suits the area
 * (panel beside when wide, a 3 x 4 board over the panel otherwise) keeps the win unless another
 * gives clearly larger board cards.
 */
const bestShape = (
  width: number,
  height: number,
  minMini: number
): PlayLayout | null => {
  const wideBeside = besideLayout(SHAPES.wideBeside, width, height, minMini);
  const tallBelow = belowLayout(SHAPES.tallBelow, width, height, minMini);
  const wideBelow = belowLayout(SHAPES.wideBelow, width, height, minMini);
  const order =
    choosePlacement(width, height) === 'beside'
      ? [wideBeside, tallBelow, wideBelow]
      : [tallBelow, wideBeside, wideBelow];
  let best: PlayLayout | null = null;
  for (const layout of order) {
    if (layout === null) continue;
    if (best === null || layout.cardWidth * PREFERRED_BIAS > best.cardWidth) {
      best = layout;
    }
  }
  return best;
};

/**
 * Sizes the board and the found panel together for the play area. The panel's mini cards stay at
 * least MIN_MINI_WIDTH wide unless that would make the board cards too short to tap, in which case
 * the panel shrinks first; in a very small area everything shrinks rather than overflows.
 */
export const playLayout = (width: number, height: number): PlayLayout => {
  let best: PlayLayout | null = null;
  for (const minMini of MINI_WIDTH_STEPS) {
    const layout = bestShape(width, height, minMini);
    if (layout === null) continue;
    if (layout.cardHeight >= TOUCH_CARD_HEIGHT) return layout;
    if (best === null || layout.cardWidth > best.cardWidth) best = layout;
  }
  return best ?? NO_LAYOUT(choosePlacement(width, height));
};

/** Gap between a split row's cards and its time. */
export const SPLIT_TIME_GAP = 8;
/** Gap between the two columns of split rows. */
export const SPLIT_COLUMN_GAP = 16;
/** Pixels reserved for each character of a split time, at the time's font size (13 px, tabular). */
export const SPLIT_CHAR_WIDTH = 7;
/** One column of split rows is kept while its cards are at least this wide. */
export const MIN_SPLIT_CARD_WIDTH = MIN_MINI_WIDTH;

export type SplitsLayout = {
  /** One column of six rows, or two columns of three. */
  columns: 1 | 2;
  miniWidth: number;
  miniHeight: number;
  /** Width reserved for each row's time label. */
  timeWidth: number;
};

/** The width reserved for a time label of up to `chars` characters. */
export const splitTimeWidth = (chars: number): number =>
  Math.max(1, chars) * SPLIT_CHAR_WIDTH;

/**
 * Sizes the six rows of the results "Terns" view: each row is a tern's three cards, then its time
 * (`timeChars` characters at most). One column of six rows is used while its cards are at least
 * MIN_SPLIT_CARD_WIDTH wide, up to MAX_RESULT_CARD_WIDTH; otherwise whichever of one column and
 * two columns of three rows gives larger cards. `aspect` is the width over height of one item. Cards shrink to fit and the times are never
 * dropped, so a row never overflows the area.
 */
export const splitsLayout = (
  width: number,
  height: number,
  timeChars: number,
  aspect: number = CARD_ASPECT
): SplitsLayout => {
  const timeWidth = splitTimeWidth(timeChars);
  const rowExtras = 2 * MINI_GAP + SPLIT_TIME_GAP + timeWidth;
  const rowsPerColumn = (columns: 1 | 2): number => TERNS_PER_BOARD / columns;
  const widthFor = (columns: 1 | 2): number => {
    const across =
      columns === 1
        ? width - rowExtras
        : (width - SPLIT_COLUMN_GAP) / 2 - rowExtras;
    const rows = rowsPerColumn(columns);
    const byHeight = ((height - (rows - 1) * MINI_GAP) / rows) * aspect;
    return Math.max(
      0,
      Math.floor(Math.min(across / 3, byHeight, MAX_RESULT_CARD_WIDTH))
    );
  };
  const single = widthFor(1);
  const pair = widthFor(2);
  const columns: 1 | 2 =
    single >= MIN_SPLIT_CARD_WIDTH || single >= pair ? 1 : 2;
  const miniWidth = columns === 1 ? single : pair;
  return {
    columns,
    miniWidth,
    miniHeight: Math.floor(miniWidth / aspect),
    timeWidth,
  };
};
