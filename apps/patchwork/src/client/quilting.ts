// The quilting: the lines of stitches run over the whole finished quilt. Each day's quilt gets
// one of a few patterns, the same for everyone, chosen from the strips it is made of.
import type { TernIds } from '../../../../common/shared/api.ts';

export const QUILTING_PATTERNS = [
  'zigzag',
  'waves',
  'crosshatch',
  'loops',
  'petals',
] as const;

export type QuiltingPattern = (typeof QUILTING_PATTERNS)[number];

/**
 * The pattern for a finished quilt. It depends only on which strips the quilt holds, not on the
 * order they were found in, so it is the same for every player of a puzzle.
 */
export const quiltingPattern = (
  strips: readonly TernIds[]
): QuiltingPattern => {
  const sum = strips.flat().reduce((total, id) => total + id, 0);
  return QUILTING_PATTERNS[sum % QUILTING_PATTERNS.length] ?? 'zigzag';
};

type Point = readonly [x: number, y: number];

const within = (value: number, max: number): number =>
  Math.min(max, Math.max(0, value));

/** One pass across the quilt at height `y`, left to right, for the patterns sewn in lines. */
const pass = (
  pattern: Exclude<QuiltingPattern, 'crosshatch' | 'petals'>,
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

/**
 * Diagonal lines both ways, half a block apart, each clipped to the quilt: the lines falling to
 * the right, then the lines rising to the right.
 */
const crosshatch = (
  width: number,
  height: number,
  unit: number
): [Point[][], Point[][]] => {
  const gap = unit * 0.5;
  const falling: Point[][] = [];
  const rising: Point[][] = [];
  // Falling lines are x - y = k * gap; rising lines are x + y = k * gap.
  for (let k = Math.ceil(-height / gap) + 1; k * gap < width; k++) {
    const startX = Math.max(0, k * gap);
    const endX = Math.min(width, k * gap + height);
    falling.push([
      [startX, startX - k * gap],
      [endX, endX - k * gap],
    ]);
  }
  for (let k = 1; k * gap < width + height; k++) {
    const startX = Math.max(0, k * gap - height);
    const endX = Math.min(width, k * gap);
    rising.push([
      [startX, k * gap - startX],
      [endX, k * gap - endX],
    ]);
  }
  // Every other line is sewn back the other way, as a machine turning at the edge would.
  const turned = (lines: Point[][]): Point[][] =>
    lines.map((line, i) => (i % 2 === 0 ? line : line.toReversed()));
  return [turned(falling), turned(rising)];
};

/** How many straight stitches stand in for one arc of a petal. */
const ARC_STEPS = 6;

/**
 * Petals (orange peel): overlapping circles, sewn as they are on a machine, in wavy lines. Along
 * every line half a block apart, across and down, the thread goes out in arcs that bulge to
 * alternate sides and comes back in the arcs that mirror them, leaving a row of petals.
 */
const petals = (
  width: number,
  height: number,
  unit: number
): [Point[][], Point[][]] => {
  const gap = unit * 0.5;
  // Each arc is a quarter of a circle through two neighbouring crossings.
  const radius = gap / Math.SQRT2;
  const wave = (length: number, flip: boolean): [number, number][] => {
    const points: [number, number][] = [[0, 0]];
    const count = Math.round(length / gap);
    for (let arc = 0; arc < count; arc++) {
      const side = (arc % 2 === 0) === flip ? 1 : -1;
      for (let step = 1; step <= ARC_STEPS; step++) {
        const angle = Math.PI / 4 + (Math.PI / 2) * (step / ARC_STEPS);
        points.push([
          (arc + 0.5) * gap - radius * Math.cos(angle),
          side * (radius * Math.sin(angle) - gap / 2),
        ]);
      }
    }
    return points;
  };
  const across: Point[][] = [];
  const down: Point[][] = [];
  for (let y = gap; y < height - gap / 2; y += gap) {
    const out = wave(width, true).map(([along, off]): Point => [
      along,
      y + off,
    ]);
    const back = wave(width, false).map(([along, off]): Point => [
      along,
      y + off,
    ]);
    across.push([...out, ...back.toReversed()]);
  }
  for (let x = gap; x < width - gap / 2; x += gap) {
    const out = wave(height, true).map(([along, off]): Point => [
      x + off,
      along,
    ]);
    const back = wave(height, false).map(([along, off]): Point => [
      x + off,
      along,
    ]);
    down.push([...out, ...back.toReversed()]);
  }
  return [across, down];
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

/** The lines of a pattern sewn across a cloth, as one thread: across, along the edge, and back. */
const lined = (
  pattern: Exclude<QuiltingPattern, 'crosshatch' | 'petals'>,
  width: number,
  height: number,
  unit: number
): Point[] => {
  const count = Math.max(1, Math.round(height / (unit * 0.5)));
  const thread: Point[] = [];
  for (let i = 0; i < count; i++) {
    const line = pass(pattern, (i + 0.5) * (height / count), width, unit);
    thread.push(...(i % 2 === 0 ? line : line.toReversed()));
  }
  return thread;
};

/**
 * The stitching of a pattern over a quilt `width` by `height` px whose blocks are `unit` px: two
 * threads, each an SVG path in the order a machine would sew it, to be sewn at the same time.
 * Zigzag, waves and loops run in lines across the quilt and the same lines down it; petals do
 * the same with their arcs; the crosshatch has its two diagonals. Nothing leaves the quilt.
 */
export const quiltingThreads = (
  pattern: QuiltingPattern,
  width: number,
  height: number,
  unit: number
): [string, string] => {
  if (width <= 0 || height <= 0 || unit <= 0) return ['', ''];
  if (pattern === 'crosshatch' || pattern === 'petals') {
    const [first, second] =
      pattern === 'petals'
        ? petals(width, height, unit)
        : crosshatch(width, height, unit);
    return [toPath(first), toPath(second)];
  }
  const across = lined(pattern, width, height, unit);
  // The lines down the quilt are the lines across a quilt lying on its side.
  const down = lined(pattern, height, width, unit).map(
    ([along, off]): Point => [off, along]
  );
  return [toPath([across]), toPath([down])];
};

/** Both threads of a pattern as one SVG path. */
export const quiltingPath = (
  pattern: QuiltingPattern,
  width: number,
  height: number,
  unit: number
): string => quiltingThreads(pattern, width, height, unit).join('');
