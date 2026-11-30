// The quilting: the lines of stitches run over the whole finished quilt. Each day's quilt gets
// one of a few patterns, the same for everyone, chosen from the rows it is made of.
import type { TernIds } from '../../../../common/shared/api.ts';

export const QUILTING_PATTERNS = [
  'zigzag',
  'waves',
  'crosshatch',
  'loops',
] as const;

export type QuiltingPattern = (typeof QUILTING_PATTERNS)[number];

/**
 * The pattern for a finished quilt. It depends only on which rows the quilt holds, not on the
 * order they were found in, so it is the same for every player of a puzzle.
 */
export const quiltingPattern = (rows: readonly TernIds[]): QuiltingPattern => {
  const sum = rows.flat().reduce((total, id) => total + id, 0);
  return QUILTING_PATTERNS[sum % QUILTING_PATTERNS.length] ?? 'zigzag';
};

type Point = readonly [x: number, y: number];

const within = (value: number, max: number): number =>
  Math.min(max, Math.max(0, value));

/** One pass across the quilt at height `y`, left to right, for the patterns sewn in lines. */
const pass = (
  pattern: Exclude<QuiltingPattern, 'crosshatch'>,
  y: number,
  width: number,
  unit: number
): Point[] => {
  const points: Point[] = [];
  if (pattern === 'zigzag') {
    const half = unit * 0.25;
    const rise = unit * 0.1;
    for (let i = 0; i * half < width + half; i++) {
      points.push([within(i * half, width), y + (i % 2 === 0 ? rise : -rise)]);
    }
    return points;
  }
  if (pattern === 'waves') {
    const length = unit * 0.75;
    const rise = unit * 0.15;
    const step = length / 10;
    for (let x = 0; x < width + step; x += step) {
      const at = within(x, width);
      points.push([at, y + rise * Math.sin((2 * Math.PI * at) / length)]);
    }
    return points;
  }
  // Loops: a point on the rim of a wheel rolling along the line, with the rim wider than the
  // wheel, so the thread crosses over itself once a turn.
  const roll = unit * 0.1;
  const rim = unit * 0.19;
  for (let turn = 0; turn * roll < width + rim; turn += Math.PI / 7) {
    points.push([
      within(turn * roll - rim * Math.sin(turn), width),
      y + rim * Math.cos(turn),
    ]);
  }
  return points;
};

/** Diagonal lines both ways, half a block apart, each clipped to the quilt. */
const crosshatch = (width: number, height: number, unit: number): Point[][] => {
  const gap = unit * 0.5;
  const lines: Point[][] = [];
  // Lines falling to the right, x - y = k * gap, then lines rising to the right, x + y = k * gap.
  for (let k = Math.ceil(-height / gap) + 1; k * gap < width; k++) {
    const startX = Math.max(0, k * gap);
    const endX = Math.min(width, k * gap + height);
    lines.push([
      [startX, startX - k * gap],
      [endX, endX - k * gap],
    ]);
  }
  for (let k = 1; k * gap < width + height; k++) {
    const startX = Math.max(0, k * gap - height);
    const endX = Math.min(width, k * gap);
    lines.push([
      [startX, k * gap - startX],
      [endX, k * gap - endX],
    ]);
  }
  // Every other line is sewn back the other way, as a machine turning at the edge would.
  return lines.map((line, i) => (i % 2 === 0 ? line : line.toReversed()));
};

const toPath = (lines: readonly (readonly Point[])[]): string =>
  lines
    .map((line) =>
      line
        .map(
          ([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
        )
        .join('')
    )
    .join('');

/**
 * The stitching of a pattern over a quilt `width` by `height` px whose blocks are `unit` px, as
 * an SVG path in the order a machine would sew it. Nothing leaves the quilt.
 */
export const quiltingPath = (
  pattern: QuiltingPattern,
  width: number,
  height: number,
  unit: number
): string => {
  if (width <= 0 || height <= 0 || unit <= 0) return '';
  if (pattern === 'crosshatch') return toPath(crosshatch(width, height, unit));
  const gap = unit * 0.5;
  const count = Math.max(1, Math.round(height / gap));
  // One thread: across, down the edge to the next line, and back.
  const thread: Point[] = [];
  for (let i = 0; i < count; i++) {
    const line = pass(pattern, (i + 0.5) * (height / count), width, unit);
    thread.push(...(i % 2 === 0 ? line : line.toReversed()));
  }
  return toPath([thread]);
};
