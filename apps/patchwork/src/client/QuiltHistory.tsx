// The player's quilts on the results screen: the finished quilt with its neighbours stacked
// behind it (the Strips tab), and every puzzle's quilt on the cutting mat (the Quilts tab).
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { AppInfo } from '../../../../common/shared/apps.ts';
import {
  formatPuzzleDate,
  formatTime,
} from '../../../../common/shared/format.ts';
import { TERNS_PER_BOARD, ternKey } from '../../../../common/shared/cards.ts';
import { useApp } from '../../../../common/client/hooks/useApp.ts';
import type {
  CollectedPuzzle,
  CollectionProps,
  RecordProps,
} from '../../../../common/client/kit.ts';
import { formatSplit } from '../../../../common/client/logic/splits.ts';
import { Quilt } from './PatchworkPlayArea.tsx';

/** "Patchwork #4, Monday, November 30, 2026: 0:41.2", or "...: not finished". */
const puzzleLabel = (app: AppInfo, puzzle: CollectedPuzzle): string => {
  const day = formatPuzzleDate(puzzle.date);
  const name =
    puzzle.number > 0 ? `${app.name} #${puzzle.number}, ${day}` : day;
  if (!puzzle.finished) return `${name}: not finished`;
  return puzzle.result === null
    ? `${name}: finished`
    : `${name}: ${formatTime(puzzle.result.timeMs)}`;
};

/**
 * Asks for the results of the finished puzzles among these that are not loaded yet. Called by
 * whatever is about to draw them, so that only the quilts looked at are loaded.
 */
const useResults = (
  puzzles: readonly CollectedPuzzle[],
  onNeed: (dates: readonly string[]) => void
): void => {
  const wanted = puzzles
    .filter((puzzle) => puzzle.finished && puzzle.result === null)
    .map((puzzle) => puzzle.date)
    .join(',');
  useEffect(() => {
    if (wanted !== '') onNeed(wanted.split(','));
  }, [wanted, onNeed]);
};

type HistoryQuiltProps = {
  puzzle: CollectedPuzzle;
  block: number;
  binding: number;
  /** True for the puzzle on screen, which is marked and cannot be opened. */
  here: boolean;
  /** Writes the puzzle's number on the quilt: across a bare one, as a corner tag on a sewn one. */
  numbered?: boolean;
  onOpen: (puzzle: CollectedPuzzle) => void;
  className?: string;
  style?: CSSProperties;
};

/**
 * One puzzle's quilt, small: the strips the player sewed, or the bare backing for a puzzle they
 * have not finished (and, faintly, for a finished one whose strips are still loading). A button
 * over it opens the puzzle's post, unless it is the puzzle on screen or has no post.
 */
const HistoryQuilt = ({
  puzzle,
  block,
  binding,
  here,
  numbered = false,
  onOpen,
  className = '',
  style,
}: HistoryQuiltProps) => {
  const app = useApp();
  const label = puzzleLabel(app, puzzle);
  const opens = !here && puzzle.postId !== null;
  return (
    <div
      className={`history-quilt ${className}`}
      style={style}
      data-today={here}
      data-loading={puzzle.finished && puzzle.result === null}
      role={opens ? undefined : 'img'}
      aria-label={opens ? undefined : label}
      title={label}
    >
      <div aria-hidden="true">
        <Quilt
          found={puzzle.result?.found ?? []}
          cols={3}
          block={block}
          binding={binding}
        />
        {numbered && puzzle.number > 0 && (
          <span className={puzzle.finished ? 'history-tag' : 'history-number'}>
            #{puzzle.number}
          </span>
        )}
      </div>
      {opens && (
        <button
          type="button"
          className="history-open"
          aria-label={`${label}. Open this puzzle`}
          onClick={() => onOpen(puzzle)}
        />
      )}
    </div>
  );
};

const RECORD_PAD = 10;
const RECORD_BINDING = 8;
const RECORD_GAP = 8;
const RECORD_TAG_WIDTH = 58;
const RECORD_MAX_BLOCK = 64;

/** The most quilts stacked on one side of the finished quilt. */
const STACK_MAX = 5;
/**
 * The least of each stacked quilt that shows beyond the one in front of it, in px: a narrow
 * space holds fewer quilts rather than thinner slivers.
 */
const STACK_MIN_SHOWING = 18;
/** The most of the smallest stacked quilt's width that shows, so that the quilts still overlap. */
const STACK_MAX_SHOWN = 0.75;
/** The width kept free on each side for the stack when there are quilts to stack, in px. */
const STACK_RESERVE = 36;
/** How far each stacked quilt leans away from the one in front of it, in degrees. */
const STACK_LEAN = 3.5;
/**
 * How far the stacked quilts drop, as a part of the finished quilt's height: the first by this
 * much, and each one by more than the last (the square of its place), so the fan curves down.
 */
const STACK_DROP = 0.014;
/** Each stacked quilt is this much the size of the one in front of it. */
const STACK_SHRINK = 0.88;

type StackProps = {
  /** The quilts to stack, nearest first. */
  puzzles: readonly CollectedPuzzle[];
  side: 'older' | 'newer';
  /**
   * How far beyond the finished quilt's edge the stack starts, in px (the newer quilts start
   * beyond the time tags), and the width there is for it from there.
   */
  skip: number;
  space: number;
  /** The finished quilt's block, width and height, in px. */
  block: number;
  width: number;
  height: number;
  onOpen: (puzzle: CollectedPuzzle) => void;
};

/**
 * The quilts next to the finished one, stacked behind it and fanned out to one side like a hand
 * of cards: each is a little smaller and darker than the one in front of it, leans further
 * away and sits lower, so the far ones dip out of the bottom of the mat. They spread to fill the space there is, up to most of a quilt showing each; a narrow
 * space holds fewer of them. Older quilts fan out to the left and newer ones to the right, where
 * they are cut off at the start of the stack so that none shows behind the time tags.
 */
const Stack = ({
  puzzles,
  side,
  skip,
  space,
  block,
  width,
  height,
  onOpen,
}: StackProps) => {
  const count = Math.min(
    STACK_MAX,
    puzzles.length,
    Math.floor(space / STACK_MIN_SHOWING)
  );
  if (count <= 0) return null;
  const smallest = 3 * block * STACK_SHRINK ** count;
  const showing = Math.min(STACK_MAX_SHOWN * smallest, space / count);
  const away = side === 'older' ? -1 : 1;
  return puzzles.slice(0, count).map((puzzle, i) => {
    const depth = i + 1;
    const scale = STACK_SHRINK ** depth;
    const size = Math.max(3, Math.round(block * scale));
    const binding = Math.max(2, Math.round(RECORD_BINDING * scale));
    const quilt = {
      width: 3 * size + 2 * binding,
      height: TERNS_PER_BOARD * size + 2 * binding,
    };
    const shows = Math.round(depth * showing);
    const reach = skip + shows;
    return (
      <HistoryQuilt
        key={puzzle.date}
        puzzle={puzzle}
        block={size}
        binding={binding}
        here={false}
        onOpen={onOpen}
        className="stack-quilt"
        style={{
          left: side === 'older' ? 0 - reach : width + reach - quilt.width,
          top: Math.round(
            (height - quilt.height) / 2 + STACK_DROP * depth * depth * height
          ),
          zIndex: STACK_MAX - depth,
          rotate: `${(away * depth * STACK_LEAN).toFixed(1)}deg`,
          transformOrigin: '50% 100%',
          clipPath:
            skip > 0
              ? `inset(-8px -8px -8px ${Math.max(-8, quilt.width - shows)}px)`
              : undefined,
          filter: `brightness(${(1 - 0.05 * depth).toFixed(2)})`,
        }}
      />
    );
  });
};

/**
 * The results record: the finished quilt laid out on the cutting mat, with a cloth tag beside
 * each strip giving the time it was found at. The quilts of the puzzles before it are stacked
 * behind its left edge and those after it behind its right edge, a blank one for a puzzle not
 * finished; each opens its puzzle.
 */
export const PatchworkRecord = ({
  terns,
  foundAtMs,
  puzzles,
  today,
  onOpen,
  onNeed,
  width,
  height,
}: RecordProps) => {
  const at = puzzles.findIndex((puzzle) => puzzle.date === today);
  const older =
    at < 0 ? [] : puzzles.slice(Math.max(0, at - STACK_MAX), at).toReversed();
  const newer = at < 0 ? [] : puzzles.slice(at + 1, at + 1 + STACK_MAX);
  useResults(older, onNeed);
  useResults(newer, onNeed);
  const stacked = older.length > 0 || newer.length > 0;
  const frame = 2 * (RECORD_PAD + RECORD_BINDING);
  const tags = RECORD_GAP + RECORD_TAG_WIDTH;
  const block = Math.min(
    RECORD_MAX_BLOCK,
    Math.floor((height - frame) / TERNS_PER_BOARD),
    Math.floor((width - frame - tags - (stacked ? 2 * STACK_RESERVE : 0)) / 3)
  );
  if (block <= 0) return null;
  const quilt = {
    width: 3 * block + 2 * RECORD_BINDING,
    height: TERNS_PER_BOARD * block + 2 * RECORD_BINDING,
  };
  // The quilt and its tags sit in the middle, so each side has the same room beyond them.
  const margin = (width - 2 * RECORD_PAD - quilt.width - tags) / 2;
  return (
    <div className="record-mat" style={{ gap: RECORD_GAP }}>
      <div className="record-quilt" style={quilt}>
        <Stack
          puzzles={older}
          side="older"
          skip={0}
          space={margin}
          block={block}
          {...quilt}
          onOpen={onOpen}
        />
        <Stack
          puzzles={newer}
          side="newer"
          skip={tags}
          space={margin}
          block={block}
          {...quilt}
          onOpen={onOpen}
        />
        <div className="record-front">
          <Quilt
            found={terns}
            cols={3}
            block={block}
            binding={RECORD_BINDING}
            foundAtMs={foundAtMs}
          />
        </div>
      </div>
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

const COLLECTION_PAD = 8;
const COLLECTION_GAP = 8;
const COLLECTION_BINDING = 2;
const COLLECTION_HEADER = 36;
const COLLECTION_MAX_BLOCK = 14;
const COLLECTION_MIN_BLOCK = 7;

/** How many quilts of this block size fit the space: how many to a line, and how many lines. */
const collectionFit = (
  block: number,
  width: number,
  height: number
): { perLine: number; lines: number } => {
  const tileWidth = 3 * block + 2 * COLLECTION_BINDING;
  const tileHeight = TERNS_PER_BOARD * block + 2 * COLLECTION_BINDING;
  return {
    perLine: Math.max(
      0,
      Math.floor((width + COLLECTION_GAP) / (tileWidth + COLLECTION_GAP))
    ),
    lines: Math.max(
      0,
      Math.floor((height + COLLECTION_GAP) / (tileHeight + COLLECTION_GAP))
    ),
  };
};

/**
 * The player's quilts: every puzzle as its small quilt on the cutting mat, the first puzzle at
 * the top left and each later one after it, a blank quilt with its number for a puzzle not
 * finished. Each quilt opens its puzzle; the one on screen is marked. The quilts keep one size
 * (smaller only where two lines would not fit), and when there are more lines than fit, the
 * newest are shown and two buttons move through the rest. A quilt's strips are loaded when it
 * comes into view.
 */
export const PatchworkCollection = ({
  puzzles,
  today,
  onOpen,
  onNeed,
  width,
  height,
}: CollectionProps) => {
  // The line at the top, or null for the last lines, which hold the newest quilts.
  const [top, setTop] = useState<number | null>(null);
  const inner = {
    width: width - 2 * COLLECTION_PAD,
    height: height - 2 * COLLECTION_PAD - COLLECTION_HEADER,
  };
  let block = COLLECTION_MAX_BLOCK;
  let fit = collectionFit(block, inner.width, inner.height);
  while (block > COLLECTION_MIN_BLOCK && fit.lines < 2) {
    block -= 1;
    fit = collectionFit(block, inner.width, inner.height);
  }
  const perLine = Math.max(1, fit.perLine);
  const lastTop = Math.max(0, Math.ceil(puzzles.length / perLine) - fit.lines);
  const first = Math.min(top ?? lastTop, lastTop);
  const shown = puzzles.slice(first * perLine, (first + fit.lines) * perLine);
  useResults(shown, onNeed);
  if (fit.perLine <= 0 || fit.lines <= 0) return null;
  const finished = puzzles.filter((puzzle) => puzzle.finished).length;
  return (
    <div className="collection-mat" style={{ padding: COLLECTION_PAD }}>
      <div className="collection-header" style={{ height: COLLECTION_HEADER }}>
        <p className="collection-caption">
          {puzzles.length === 0
            ? 'Finish a puzzle to sew your first quilt.'
            : `${finished} of ${puzzles.length} sewn · tap one to open it`}
        </p>
        {lastTop > 0 && (
          <div className="collection-pager">
            <button
              type="button"
              aria-label="Older quilts"
              aria-disabled={first <= 0}
              onClick={() => setTop(Math.max(0, first - fit.lines))}
            >
              ▲
            </button>
            <button
              type="button"
              aria-label="Newer quilts"
              aria-disabled={first >= lastTop}
              onClick={() => setTop(Math.min(lastTop, first + fit.lines))}
            >
              ▼
            </button>
          </div>
        )}
      </div>
      <ul
        className="collection-quilts"
        style={{
          gap: COLLECTION_GAP,
          gridTemplateColumns: `repeat(${fit.perLine}, auto)`,
        }}
      >
        {shown.map((puzzle) => (
          <li key={puzzle.date}>
            <HistoryQuilt
              puzzle={puzzle}
              block={block}
              binding={COLLECTION_BINDING}
              here={puzzle.date === today}
              numbered
              onOpen={onOpen}
            />
          </li>
        ))}
      </ul>
    </div>
  );
};
