// Geometry for the Wheel look: pure, so it can be tested without a browser. Twelve round nodes sit
// evenly on a ring inside a square, the first at the top and the rest clockwise, and every size
// (the ring, the nodes, the symbols on a node) follows from the side of that square.
import {
  BOARD_SIZE,
  TERNS_PER_BOARD,
} from '../../../../common/shared/cards.ts';
import type { Trit } from '../../../../common/shared/cards.ts';
import {
  MINI_GAP,
  MIN_MINI_WIDTH,
  MAX_MINI_WIDTH,
  STACK_GAP,
} from '../../../../common/client/logic/layout.ts';

export type Point = { x: number; y: number };

/** A node's radius over the ring's radius. Neighbouring nodes then stay a few pixels apart. */
export const NODE_TO_RING = 0.236;
/** The smallest comfortable tap target, in pixels. */
export const MIN_TAP = 44;
/** The timer and the progress in the middle of the ring, as a share of the ring's radius. */
const TIMER_FONT_SHARE = 0.28;
const PROGRESS_FONT_SHARE = 0.15;

export type WheelLayout = {
  /** Side of the square the wheel fills, in pixels. */
  size: number;
  ringRadius: number;
  nodeRadius: number;
  /** Font sizes for the timer and the "n / 6" in the middle. */
  timerFont: number;
  progressFont: number;
  /** The found panel beside the wheel, or null when there is no clear spare room for it. */
  found: { miniSize: number } | null;
};

/** The node and ring radii for a wheel whose square has this side. */
export const wheelGeometry = (
  size: number
): { ringRadius: number; nodeRadius: number } => {
  const nodeRadius = Math.max(
    0,
    Math.floor((size / 2) * (NODE_TO_RING / (1 + NODE_TO_RING)))
  );
  return { ringRadius: size / 2 - nodeRadius, nodeRadius };
};

/**
 * Sizes the wheel for a play area: the largest square that fits. When what is left beside it
 * would hold a found panel of mini nodes at least MIN_MINI_WIDTH wide, that panel is added; it
 * never takes room from the wheel.
 */
export const wheelLayout = (width: number, height: number): WheelLayout => {
  const size = Math.max(0, Math.floor(Math.min(width, height)));
  const { ringRadius, nodeRadius } = wheelGeometry(size);
  const left = width - size - STACK_GAP;
  const miniByHeight = Math.floor(
    (height - (TERNS_PER_BOARD - 1) * MINI_GAP) / TERNS_PER_BOARD
  );
  const miniSize = Math.min(
    Math.floor((left - 2 * MINI_GAP) / 3),
    miniByHeight,
    MAX_MINI_WIDTH
  );
  return {
    size,
    ringRadius,
    nodeRadius,
    timerFont: Math.floor(ringRadius * TIMER_FONT_SHARE),
    progressFont: Math.floor(ringRadius * PROGRESS_FONT_SHARE),
    found: miniSize >= MIN_MINI_WIDTH ? { miniSize } : null,
  };
};

/** The centre of each of the twelve nodes, in board order: item i at 30 degrees times i, clockwise from the top. */
export const wheelPositions = (size: number, ringRadius: number): Point[] =>
  Array.from({ length: BOARD_SIZE }, (_, i) => {
    const angle = (i * 2 * Math.PI) / BOARD_SIZE;
    return {
      x: size / 2 + ringRadius * Math.sin(angle),
      y: size / 2 - ringRadius * Math.cos(angle),
    };
  });

// A node face is drawn on a view box 100 units across, centred on 0,0. Symbols are the same
// shapes as on the cards (about 24 wide and 50 tall) at a smaller scale.
/** Radius of a node face, in view-box units. */
export const FACE_RADIUS = 50;
export const SYMBOL_SCALE = 0.85;
/** Distance between the centres of neighbouring symbols, in view-box units. */
export const SYMBOL_SPACING = 24;
/** Line width of a symbol's outline, in view-box units. */
export const SYMBOL_STROKE = 3;
/** Half the width of the bar, the bolt and the crystal, and half their height, before scaling. */
const SYMBOL_HALF_WIDTH: readonly [number, number, number] = [9, 12, 11];
const SYMBOL_HALF_HEIGHT = 25;

/** The horizontal centres of the symbols on a node with `count` + 1 of them, in view-box units. */
export const symbolCentres = (count: Trit): number[] =>
  Array.from({ length: count + 1 }, (_, i) => (i - count / 2) * SYMBOL_SPACING);

/**
 * How far from the centre of the face the symbols reach, in view-box units: the farthest corner
 * of any symbol's box, outline included. It stays under FACE_RADIUS so symbols never touch the rim.
 */
export const symbolReach = (shape: Trit, count: Trit): number => {
  const halfWidth = SYMBOL_HALF_WIDTH[shape] * SYMBOL_SCALE + SYMBOL_STROKE / 2;
  const halfHeight = SYMBOL_HALF_HEIGHT * SYMBOL_SCALE + SYMBOL_STROKE / 2;
  return Math.max(
    ...symbolCentres(count).map((x) =>
      Math.hypot(Math.abs(x) + halfWidth, halfHeight)
    )
  );
};

/**
 * The line colour of the n-th tern found, in the order found: six neutral tints (defined in
 * index.css for light and dark) so overlapping triangles can be told apart.
 */
export const triangleTint = (index: number): string =>
  `var(--tri-${((index % TERNS_PER_BOARD) + TERNS_PER_BOARD) % TERNS_PER_BOARD})`;
