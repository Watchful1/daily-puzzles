// Sizes for the quilt app's play area: twelve loose patches on a table, and the quilt that the
// found strips are sewn into. Both fit the area with nothing scrolling.

/** Space between patches lying on the table. */
export const TABLE_GAP = 8;
/** Space between the table's edge and its patches. */
export const TABLE_PAD = 8;
/** Width of the quilt's binding, the band round its blocks. */
export const QUILT_BINDING = 6;
/** Space between the table and the quilt. */
export const AREA_GAP = 10;

const TABLE_COLS = 4;
const TABLE_ROWS = 3;
const MAX_PATCH = 96;
const MIN_PATCH = 24;
/** A quilt block is at most this much of a table patch, so the table stays the main thing. */
const BLOCK_RATIO = 0.62;

export type QuiltLayout = {
  /** The table beside the quilt, or above it. */
  arrangement: 'beside' | 'stacked';
  /** Side of one patch on the table, in px. 0 when the area is too small for anything. */
  patch: number;
  /** Side of one block in the quilt, in px. */
  block: number;
  /** Blocks per quilt row: 3 (six strips, one per row) or 6 (six strips, one per column). */
  quiltCols: 3 | 6;
};

const tableWidth = (patch: number): number =>
  TABLE_COLS * patch + (TABLE_COLS - 1) * TABLE_GAP + 2 * TABLE_PAD;
const tableHeight = (patch: number): number =>
  TABLE_ROWS * patch + (TABLE_ROWS - 1) * TABLE_GAP + 2 * TABLE_PAD;
const quiltSpan = (blocks: number, block: number): number =>
  blocks * block + 2 * QUILT_BINDING;

/** The largest block that fits `blocks` across `space`, capped by the patch size. */
const blockFor = (patch: number, space: number, blocks: number): number =>
  Math.floor(
    Math.min(patch * BLOCK_RATIO, (space - 2 * QUILT_BINDING) / blocks)
  );

const besideFits = (patch: number, width: number, height: number): number => {
  const block = blockFor(patch, height, 6);
  const fits =
    block >= 12 &&
    tableHeight(patch) <= height &&
    tableWidth(patch) + AREA_GAP + quiltSpan(3, block) <= width;
  return fits ? block : 0;
};

const stackedFits = (patch: number, width: number, height: number): number => {
  const block = blockFor(patch, width, 6);
  const fits =
    block >= 12 &&
    tableWidth(patch) <= width &&
    tableHeight(patch) + AREA_GAP + quiltSpan(3, block) <= height;
  return fits ? block : 0;
};

const EMPTY: QuiltLayout = {
  arrangement: 'stacked',
  patch: 0,
  block: 0,
  quiltCols: 6,
};

/** The arrangement that gives the biggest patches in an area of this size. */
export const quiltLayout = (width: number, height: number): QuiltLayout => {
  for (let patch = MAX_PATCH; patch >= MIN_PATCH; patch--) {
    const beside = besideFits(patch, width, height);
    if (beside > 0) {
      return { arrangement: 'beside', patch, block: beside, quiltCols: 3 };
    }
    const stacked = stackedFits(patch, width, height);
    if (stacked > 0) {
      return { arrangement: 'stacked', patch, block: stacked, quiltCols: 6 };
    }
  }
  return EMPTY;
};

/** The table's outer size for a layout. */
export const tableSize = (
  layout: QuiltLayout
): { width: number; height: number } => ({
  width: tableWidth(layout.patch),
  height: tableHeight(layout.patch),
});

/** The quilt's outer size for a layout, binding included. */
export const quiltSize = (
  layout: QuiltLayout
): { width: number; height: number } => ({
  width: quiltSpan(layout.quiltCols, layout.block),
  height: quiltSpan(18 / layout.quiltCols, layout.block),
});

export type Place = { x: number; y: number };

/**
 * The box that holds the table and the quilt with the gap between them, and where each sits in
 * it: side by side or one above the other, each centred across the other way.
 */
export const areaPlaces = (
  layout: QuiltLayout
): { width: number; height: number; table: Place; quilt: Place } => {
  const table = tableSize(layout);
  const quilt = quiltSize(layout);
  if (layout.arrangement === 'beside') {
    const height = Math.max(table.height, quilt.height);
    return {
      width: table.width + AREA_GAP + quilt.width,
      height,
      table: { x: 0, y: (height - table.height) / 2 },
      quilt: { x: table.width + AREA_GAP, y: (height - quilt.height) / 2 },
    };
  }
  const width = Math.max(table.width, quilt.width);
  return {
    width,
    height: table.height + AREA_GAP + quilt.height,
    table: { x: (width - table.width) / 2, y: 0 },
    quilt: { x: (width - quilt.width) / 2, y: table.height + AREA_GAP },
  };
};

/** Where the patch at `index` on the board lies on the table, from the table's corner. */
export const patchPlace = (index: number, patch: number): Place => ({
  x: TABLE_PAD + (index % TABLE_COLS) * (patch + TABLE_GAP),
  y: TABLE_PAD + Math.floor(index / TABLE_COLS) * (patch + TABLE_GAP),
});

/**
 * Where the first block of strip `strip` is sewn in, from the corner of the quilt's blocks (inside
 * the binding). Strips fill the quilt a line at a time, one or two to a line.
 */
export const rowPlace = (
  strip: number,
  quiltCols: 3 | 6,
  block: number
): Place => {
  const perLine = quiltCols / 3;
  return {
    x: (strip % perLine) * 3 * block,
    y: Math.floor(strip / perLine) * block,
  };
};
