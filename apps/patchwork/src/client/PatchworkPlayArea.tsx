import type { CSSProperties } from 'react';
import type { TernIds } from '../../../../common/shared/api.ts';
import { upperFirst } from '../../../../common/shared/apps.ts';
import {
  TERNS_PER_BOARD,
  cardFromId,
  ternKey,
} from '../../../../common/shared/cards.ts';
import { useApp } from '../../../../common/client/hooks/useApp.ts';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';
import type {
  FigureProps,
  ItemProps,
  PlayAreaProps,
  RecordProps,
} from '../../../../common/client/kit.ts';
import {
  QUILT_LOOK,
  describeItem,
  describeItems,
} from '../../../../common/client/logic/looks.ts';
import {
  describeSplitRow,
  formatSplit,
} from '../../../../common/client/logic/splits.ts';
import { QuiltBlock } from './QuiltBlock.tsx';
import {
  AREA_GAP,
  QUILT_BINDING,
  TABLE_GAP,
  TABLE_PAD,
  quiltLayout,
  quiltSize,
  tableSize,
} from './quiltLayout.ts';

/** One patch drawn on its own, for mini items, the tutorial and the examples. */
export const PatchItem = ({
  card,
  className,
  decorative = false,
}: ItemProps) => {
  const { palette } = usePalette();
  return (
    <QuiltBlock
      card={card}
      {...(className === undefined ? {} : { className })}
      label={decorative ? undefined : describeItem(QUILT_LOOK, card, palette)}
    />
  );
};

/** How far each patch on the table is turned, in degrees, by its place on the board. */
const TILTS: readonly number[] = [-4, 3, -2, 5, 2, -5, 4, -3, -1, 3, -4, 2];
const TABLE_COLS = 4;

type QuiltProps = {
  found: readonly TernIds[];
  /** Blocks per line: 3 puts the six rows under each other, 6 puts them two to a line. */
  cols: 3 | 6;
  block: number;
  binding: number;
  /** A row to draw attention to, because it was guessed again. */
  repeated?: TernIds | null;
  /** The time each row was found at; given, each row's name says its time. */
  foundAtMs?: readonly (number | null)[];
};

/**
 * The quilt: six rows of three blocks. A row found is sewn in with its three patches; the rest
 * is bare backing. Each row is a list item that says what it holds.
 */
const Quilt = ({
  found,
  cols,
  block,
  binding,
  repeated = null,
  foundAtMs,
}: QuiltProps) => {
  const app = useApp();
  const { palette } = usePalette();
  const rows = Array.from({ length: TERNS_PER_BOARD }, (_, i) => found[i]);
  const name = upperFirst(app.match);
  const repeatedKey = repeated === null ? null : ternKey(repeated);
  const rowName = (row: TernIds, i: number): string =>
    foundAtMs === undefined
      ? `${name} ${i + 1}: ${describeItems(QUILT_LOOK, row.map(cardFromId), palette)}`
      : describeSplitRow(
          app,
          i,
          foundAtMs[i] ?? null,
          row,
          QUILT_LOOK,
          palette
        );
  return (
    <ol
      aria-label={`${upperFirst(app.matches)} sewn into the quilt`}
      className="quilt"
      style={{
        padding: binding,
        gridTemplateColumns: `repeat(${cols / 3}, auto)`,
      }}
    >
      {rows.map((row, i) => (
        <li
          key={row ? ternKey(row) : `empty-${i}`}
          className={`quilt-row ${row ? 'slot-in' : ''}`}
          data-repeat={row !== undefined && ternKey(row) === repeatedKey}
          aria-label={row ? rowName(row, i) : `${name} ${i + 1}: not found yet`}
        >
          {row
            ? row.map((id) => (
                <div
                  key={id}
                  className="quilt-block"
                  style={{ width: block, height: block }}
                >
                  <QuiltBlock card={cardFromId(id)} />
                </div>
              ))
            : [0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="quilt-gap"
                  style={{ width: block, height: block }}
                />
              ))}
        </li>
      ))}
    </ol>
  );
};

/**
 * Twelve loose patches on a cutting mat, as real buttons, and the quilt that each row found is
 * sewn into. A patch stays on the mat after it is used, since it can be in more than one row.
 */
export const PatchworkPlayArea = ({
  state,
  onTap,
  width,
  height,
}: PlayAreaProps) => {
  const { palette } = usePalette();
  const layout = quiltLayout(width, height);
  if (layout.patch <= 0) return null;
  const table = tableSize(layout);
  const quilt = quiltSize(layout);
  const place = (index: number): CSSProperties => ({
    left: TABLE_PAD + (index % TABLE_COLS) * (layout.patch + TABLE_GAP),
    top:
      TABLE_PAD + Math.floor(index / TABLE_COLS) * (layout.patch + TABLE_GAP),
    width: layout.patch,
    height: layout.patch,
    rotate: `${TILTS[index % TILTS.length] ?? 0}deg`,
  });
  return (
    <div
      className={`flex min-h-0 min-w-0 flex-1 items-center justify-center ${layout.arrangement === 'beside' ? 'flex-row' : 'flex-col'}`}
      style={{ gap: AREA_GAP }}
    >
      <div
        role="group"
        aria-label="Patches on the table"
        className="sewing-table"
        style={{ width: table.width, height: table.height }}
      >
        {state.board.map((id, index) => {
          const selected = state.selected.includes(id);
          return (
            <button
              key={id}
              type="button"
              className="patch-btn"
              style={
                selected ? { ...place(index), rotate: '0deg' } : place(index)
              }
              aria-label={describeItem(QUILT_LOOK, cardFromId(id), palette)}
              aria-pressed={selected}
              data-selected={selected}
              data-flash={state.flash?.includes(id) ?? false}
              data-shake={state.shaking?.includes(id) ?? false}
              data-repeat={state.noticeTern?.includes(id) ?? false}
              onClick={() => onTap(id)}
            >
              <QuiltBlock card={cardFromId(id)} />
            </button>
          );
        })}
      </div>
      <div className="flex-none" style={quilt}>
        <Quilt
          found={state.found}
          cols={layout.quiltCols}
          block={layout.block}
          binding={QUILT_BINDING}
          repeated={state.noticeTern}
        />
      </div>
    </div>
  );
};

const RECORD_PAD = 10;
const RECORD_BINDING = 8;
const RECORD_GAP = 8;
const RECORD_TAG_WIDTH = 58;
const RECORD_MAX_BLOCK = 64;

/**
 * The results record: the finished quilt laid out on the cutting mat, with a cloth tag beside
 * each row giving the time it was found at.
 */
export const PatchworkRecord = ({
  terns,
  foundAtMs,
  width,
  height,
}: RecordProps) => {
  const frame = 2 * (RECORD_PAD + RECORD_BINDING);
  const block = Math.min(
    RECORD_MAX_BLOCK,
    Math.floor((height - frame) / TERNS_PER_BOARD),
    Math.floor((width - frame - RECORD_GAP - RECORD_TAG_WIDTH) / 3)
  );
  if (block <= 0) return null;
  return (
    <div className="record-mat" style={{ gap: RECORD_GAP }}>
      <Quilt
        found={terns}
        cols={3}
        block={block}
        binding={RECORD_BINDING}
        foundAtMs={foundAtMs}
      />
      <ol
        aria-hidden="true"
        className="record-tags"
        style={{ width: RECORD_TAG_WIDTH }}
      >
        {terns.map((tern, i) => (
          <li key={ternKey(tern)} style={{ height: block }}>
            <span className="record-tag">
              {formatSplit(foundAtMs[i] ?? null)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** The finished quilt as a small picture for the results card. */
export const PatchworkFigure = ({ terns, size }: FigureProps) => {
  const binding = 3;
  const block = Math.floor((size - 2 * binding) / TERNS_PER_BOARD);
  return (
    <div aria-hidden="true" className="flex justify-center">
      <Quilt found={terns} cols={3} block={block} binding={binding} />
    </div>
  );
};

/** A tiny picture of the look: one patch. */
export const PatchworkPreview = ({ height }: { height: number }) => (
  <span style={{ width: height, height }}>
    <QuiltBlock
      card={{ shape: 0, colour: 0, count: 0, fill: 1 }}
      className="block h-full w-full"
    />
  </span>
);
