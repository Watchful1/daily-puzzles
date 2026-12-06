import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { TernIds } from '../../../../common/shared/api.ts';
import { upperFirst } from '../../../../common/shared/apps.ts';
import {
  TERNS_PER_BOARD,
  cardFromId,
  ternKey,
} from '../../../../common/shared/cards.ts';
import { hintedCards } from '../../../../common/shared/hints.ts';
import { useApp } from '../../../../common/client/hooks/useApp.ts';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';
import type {
  FigureProps,
  ItemProps,
  PlayAreaProps,
} from '../../../../common/client/kit.ts';
import {
  QUILT_LOOK,
  describeItem,
  describeItems,
} from '../../../../common/client/logic/looks.ts';
import { describeSplitRow } from '../../../../common/client/logic/splits.ts';
import {
  FINISH_RUN,
  FINISH_WAVE,
  FOUND_RUN,
} from '../../../../common/client/sound.ts';
import { QuiltBlock } from './QuiltBlock.tsx';
import {
  QUILT_BINDING,
  areaPlaces,
  patchPlace,
  quiltLayout,
  quiltSize,
  rowPlace,
  tableSize,
} from './quiltLayout.ts';
import { QuiltWave } from './QuiltWave.tsx';
import { quiltingThreads, quiltingPattern } from './quilting.ts';

/**
 * How long the play area takes to show a finished quilt: the last strip is sewn in, the quilting
 * runs over the whole quilt while the finish sound waits, and the quilt is
 * flicked so that a wave runs through it.
 */
export const QUILT_FINISH_MS =
  (FINISH_RUN.delay + FINISH_RUN.length + FINISH_WAVE) * 1000 + 250;

/** One patch drawn on its own, for mini items, the tutorial and the examples. */
export const PatchItem = ({
  card,
  className,
  decorative = false,
  only,
}: ItemProps) => {
  const { palette } = usePalette();
  return (
    <QuiltBlock
      card={card}
      {...(only === undefined ? {} : { only })}
      {...(className === undefined ? {} : { className })}
      label={decorative ? undefined : describeItem(QUILT_LOOK, card, palette)}
    />
  );
};

/** How far each patch on the table is turned, in degrees, by its place on the board. */
const TILTS: readonly number[] = [-4, 3, -2, 5, 2, -5, 4, -3, -1, 3, -4, 2];

/** When the quilting is sewn, from the moment it is drawn, in seconds. */
type Run = { delay: number; length: number };

type QuiltingProps = {
  strips: readonly TernIds[];
  /** The size of the quilt's blocks together, and of one block, in px. */
  width: number;
  height: number;
  block: number;
  /** Where the quilt's blocks start, from the corner of the box the stitches are drawn in. */
  left: number;
  top: number;
  /** Given, the stitches are sewn across the quilt over this time; without it they are there. */
  run?: Run | undefined;
};

/**
 * The quilting over a quilt: the stitches of the quilt's pattern, with a faint shadow where the
 * thread pulls the cloth in. When it is sewn, a mask uncovers its two threads from their starts
 * at the same time and the stitches are bright; afterwards, and on a quilt shown finished, they
 * are only a hint.
 */
const Quilting = ({
  strips,
  width,
  height,
  block,
  left,
  top,
  run,
}: QuiltingProps) => {
  const maskId = `quilting-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const threads = quiltingThreads(
    quiltingPattern(strips),
    width,
    height,
    block
  );
  const path = threads.join('');
  const sewn = run;
  const thread = Math.max(0.6, block / 40);
  return (
    <svg
      aria-hidden="true"
      className="quilting"
      viewBox={`0 0 ${width} ${height}`}
      style={{ left, top, width, height }}
    >
      {sewn !== undefined && (
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={width}
          height={height}
        >
          {threads.map((d, i) => (
            <path
              key={i}
              className="quilting-run"
              d={d}
              pathLength={1}
              fill="none"
              stroke="#fff"
              strokeWidth={thread * 5}
              style={{
                animationDelay: `${sewn.delay}s`,
                animationDuration: `${sewn.length}s`,
              }}
            />
          ))}
        </mask>
      )}
      <g
        className="quilting-thread"
        data-sewn={sewn !== undefined}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        mask={sewn === undefined ? undefined : `url(#${maskId})`}
        style={
          sewn === undefined
            ? undefined
            : { animationDelay: `${sewn.delay + sewn.length + 0.3}s` }
        }
      >
        <path
          d={path}
          stroke="rgba(50, 32, 16, 0.3)"
          strokeWidth={thread * 1.5}
          transform={`translate(0 ${(thread * 0.7).toFixed(2)})`}
        />
        <path
          d={path}
          stroke="rgba(255, 250, 240, 0.9)"
          strokeWidth={thread}
          strokeDasharray={`${(thread * 2.6).toFixed(2)} ${(thread * 2).toFixed(2)}`}
        />
      </g>
    </svg>
  );
};

type QuiltProps = {
  found: readonly TernIds[];
  /** How many strips the quilt has room for; the six of a puzzle unless given. */
  slots?: number;
  /** Blocks per line: 3 puts the six strips under each other, 6 puts them two to a line. */
  cols: 3 | 6;
  block: number;
  binding: number;
  /** A strip to draw attention to, because it was guessed again. */
  repeated?: TernIds | null;
  /** The time each strip was found at; given, each strip's name says its time. */
  foundAtMs?: readonly (number | null)[];
  /**
   * True on the play area, where a new strip waits for its patches to arrive from the table.
   */
  live?: boolean;
  /** Given, the quilting of a full quilt is sewn over this time instead of being there at once. */
  quiltingRun?: Run | undefined;
};

/**
 * The quilt: six strips of three blocks. A strip found is sewn in with its three patches, each
 * drawn to its block's edges so that neighbours touch; the rest is bare backing. Each strip is a
 * list item that says what it holds. Once every strip is in, the quilt is quilted: stitches run
 * over the whole of it. (The play area's flick of a finished quilt is `QuiltWave`, drawn over
 * this one.)
 */
export const Quilt = ({
  found,
  cols,
  block,
  binding,
  repeated = null,
  foundAtMs,
  slots = TERNS_PER_BOARD,
  live = false,
  quiltingRun,
}: QuiltProps) => {
  const app = useApp();
  const { palette } = usePalette();
  const strips = Array.from({ length: slots }, (_, i) => found[i]);
  const lines = (slots * 3) / cols;
  const full = found.length >= slots;
  const name = upperFirst(app.match);
  const repeatedKey = repeated === null ? null : ternKey(repeated);
  const stripName = (strip: TernIds, i: number): string =>
    foundAtMs === undefined
      ? `${name} ${i + 1}: ${describeItems(QUILT_LOOK, strip.map(cardFromId), palette)}`
      : describeSplitRow(
          app,
          i,
          foundAtMs[i] ?? null,
          strip,
          QUILT_LOOK,
          palette
        );
  return (
    <ol
      aria-label={`${upperFirst(app.matches)} sewn into the quilt`}
      className="quilt"
      data-live={live}
      style={{
        padding: binding,
        gridTemplateColumns: `repeat(${cols / 3}, auto)`,
      }}
    >
      {strips.map((strip, i) => (
        <li
          key={strip ? ternKey(strip) : `empty-${i}`}
          className={`quilt-strip ${strip ? 'slot-in' : ''}`}
          data-repeat={strip !== undefined && ternKey(strip) === repeatedKey}
          aria-label={
            strip ? stripName(strip, i) : `${name} ${i + 1}: not found yet`
          }
        >
          {strip
            ? strip.map((id) => (
                <div
                  key={id}
                  className="quilt-block"
                  style={{ width: block, height: block }}
                >
                  <QuiltBlock card={cardFromId(id)} sewn />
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
      {full && (
        <li aria-hidden="true" className="contents">
          <Quilting
            strips={found}
            width={cols * block}
            height={lines * block}
            block={block}
            left={binding}
            top={binding}
            run={quiltingRun}
          />
        </li>
      )}
    </ol>
  );
};

/**
 * Twelve loose patches on a cutting mat, as real buttons, and the quilt that each strip found is
 * sewn into. A patch stays on the mat after it is used, since it can be in more than one strip.
 */
export const PatchworkPlayArea = ({
  state,
  onTap,
  hidden,
  dimmed,
  pulsing,
  width,
  height,
}: PlayAreaProps) => {
  const { palette } = usePalette();
  const layout = quiltLayout(width, height);
  if (layout.patch <= 0) return null;
  const table = tableSize(layout);
  const quilt = quiltSize(layout);
  const places = areaPlaces(layout);
  const finished = state.found.length >= TERNS_PER_BOARD;
  const waveStart = FINISH_RUN.delay + FINISH_RUN.length;
  const place = (index: number): CSSProperties => {
    const { x, y } = patchPlace(index, layout.patch);
    return {
      left: x,
      top: y,
      width: layout.patch,
      height: layout.patch,
      rotate: `${TILTS[index % TILTS.length] ?? 0}deg`,
    };
  };
  const hintedIds = hintedCards(state.hint, state.found);
  // The strip found last, while its patches are on their way to the quilt.
  const newest = state.found.at(-1);
  const sewing =
    state.flash !== null &&
    newest !== undefined &&
    state.flash.every((id) => newest.includes(id))
      ? newest
      : null;
  const slot = rowPlace(state.found.length - 1, layout.quiltCols, layout.block);
  // A copy of each patch starts where the patch lies on the table and ends as a block of the strip.
  const flight = (id: number, block: number): CSSProperties => {
    const index = state.board.indexOf(id);
    const from = patchPlace(index, layout.patch);
    const left = places.quilt.x + QUILT_BINDING + slot.x + block * layout.block;
    const top = places.quilt.y + QUILT_BINDING + slot.y;
    const across =
      places.table.x + from.x + layout.patch / 2 - (left + layout.block / 2);
    const down =
      places.table.y + from.y + layout.patch / 2 - (top + layout.block / 2);
    return {
      left,
      top,
      width: layout.block,
      height: layout.block,
      translate: `${across}px ${down}px`,
      scale: `${layout.patch / layout.block}`,
      rotate: `${TILTS[index % TILTS.length] ?? 0}deg`,
      animationDuration: `${FOUND_RUN.delay}s`,
    };
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center">
      <div
        className="relative flex-none"
        style={{ width: places.width, height: places.height }}
      >
        <div
          role="group"
          aria-label="Patches on the table"
          className="sewing-table"
          style={{
            left: places.table.x,
            top: places.table.y,
            width: table.width,
            height: table.height,
          }}
        >
          {state.board.map((id, index) => {
            if (hidden?.includes(id)) return null;
            const selected = state.selected.includes(id);
            const hinted = hintedIds.includes(id);
            return (
              <button
                key={id}
                type="button"
                className={`patch-btn ${hidden === undefined ? '' : 'dealt-in'}`}
                style={
                  selected ? { ...place(index), rotate: '0deg' } : place(index)
                }
                aria-label={`${describeItem(QUILT_LOOK, cardFromId(id), palette)}${hinted ? ', hinted' : ''}`}
                aria-pressed={selected}
                data-selected={selected}
                data-hint={hinted}
                data-dim={dimmed?.includes(id) ?? false}
                data-pulse={pulsing?.includes(id) ?? false}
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
        <div
          className={`absolute ${finished ? 'quilt-under-flick' : ''}`}
          style={{
            left: places.quilt.x,
            top: places.quilt.y,
            ...quilt,
            animationDelay: finished ? `${waveStart}s` : undefined,
            animationDuration: finished ? `${FINISH_WAVE}s` : undefined,
          }}
        >
          <Quilt
            found={state.found}
            cols={layout.quiltCols}
            block={layout.block}
            binding={QUILT_BINDING}
            repeated={state.noticeTern}
            live
            quiltingRun={FINISH_RUN}
          />
        </div>
        {finished && (
          <div
            className="absolute"
            style={{ left: places.quilt.x, top: places.quilt.y, ...quilt }}
          >
            <QuiltWave
              strips={state.found}
              cols={layout.quiltCols}
              block={layout.block}
              binding={QUILT_BINDING}
              start={waveStart}
            />
          </div>
        )}
        {sewing?.map((id, block) => (
          <div
            key={`${ternKey(sewing)}:${id}`}
            aria-hidden="true"
            className="patch-flyer"
            style={flight(id, block)}
          >
            <QuiltBlock card={cardFromId(id)} />
          </div>
        ))}
      </div>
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

/** Four strips that show the game without giving away any day's board. */
const HERO_ROWS: readonly TernIds[] = [
  [0, 31, 62],
  [5, 32, 59],
  [4, 34, 55],
  [2, 3, 7],
];
const HERO_BINDING = 6;

/**
 * A picture of the game for the ready screen: a small quilt of four strips, quilted as it appears.
 */
export const PatchworkHero = ({ height }: { height: number }) => {
  const block = Math.floor((height - 2 * HERO_BINDING) / 2);
  if (block <= 0) return null;
  return (
    <div aria-hidden="true" className="flex justify-center">
      <Quilt
        found={HERO_ROWS}
        slots={HERO_ROWS.length}
        cols={6}
        block={block}
        binding={HERO_BINDING}
        quiltingRun={{ delay: 0.5, length: 1.8 }}
      />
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
