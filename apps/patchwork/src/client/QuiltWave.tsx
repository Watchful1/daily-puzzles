import { useId } from 'react';
import type { TernIds } from '../../../../common/shared/api.ts';
import { cardFromId } from '../../../../common/shared/cards.ts';
import { FINISH_WAVE } from '../../../../common/client/sound.ts';
import { QuiltBlock } from './QuiltBlock.tsx';
import { rowPlace } from './quiltLayout.ts';
import { usePatternChoice } from './patternChoice.ts';
import { quiltingPattern, quiltingThreads } from './quilting.ts';

/** How tall one slice of the quilt is, in px: thin enough that the wave reads as cloth. */
const SLICE = 3;
/** The width of the band of light on the crest, as a percentage of the quilt's height. */
const LIGHT = 40;
/** How long one slice takes to rise and settle as the wave passes, in seconds. */
const RISE = 0.38;

type QuiltWaveProps = {
  rows: readonly TernIds[];
  /** Blocks per line of the quilt, the side of one block and the width of the binding, in px. */
  cols: 3 | 6;
  block: number;
  binding: number;
  /** When the wave starts, in seconds from the moment this is drawn. */
  start: number;
};

/**
 * The finished quilt flicked like a blanket. The whole quilt (binding, patches and stitches) is
 * drawn once and shown again in thin slices across it; each slice rises and settles a moment
 * after the one above it, so a smooth wave runs through the cloth from the top to the bottom,
 * with a band of light on its crest. It lies over the real quilt and shows only while the wave runs.
 */
export const QuiltWave = ({
  rows,
  cols,
  block,
  binding,
  start,
}: QuiltWaveProps) => {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const chosen = usePatternChoice();
  const lines = rows.length / (cols / 3);
  const inner = { width: cols * block, height: lines * block };
  const width = inner.width + 2 * binding;
  const height = inner.height + 2 * binding;
  const stitches = quiltingThreads(
    chosen.pattern ?? quiltingPattern(rows),
    inner.width,
    inner.height,
    block
  ).join('');
  const thread = Math.max(0.6, block / 40);
  const slices = Math.ceil(height / SLICE);
  return (
    <svg
      aria-hidden="true"
      className="quilt-flick"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      style={{
        fontSize: block,
        animationDelay: `${start}s`,
        animationDuration: `${FINISH_WAVE}s`,
      }}
    >
      <defs>
        <g id={`cloth-${id}`}>
          <rect width={width} height={height} rx={5} fill="#55789c" />
          <rect
            x={2}
            y={2}
            width={width - 4}
            height={height - 4}
            rx={3}
            fill="none"
            stroke="rgba(248, 240, 224, 0.75)"
            strokeDasharray="3 3"
          />
          {rows.map((row, i) => {
            const place = rowPlace(i, cols, block);
            return row.map((card, j) => (
              <g
                key={`${i}:${card}`}
                transform={`translate(${binding + place.x + j * block} ${binding + place.y})`}
              >
                <QuiltBlock card={cardFromId(card)} sewn size={block} />
              </g>
            ));
          })}
          <path
            d={stitches}
            transform={`translate(${binding} ${binding})`}
            fill="none"
            stroke="rgba(255, 250, 240, 0.8)"
            strokeWidth={thread}
            strokeLinecap="round"
            strokeDasharray={`${(thread * 2.6).toFixed(2)} ${(thread * 2).toFixed(2)}`}
          />
        </g>
        <linearGradient id={`light-${id}`} x1={0} y1={0} x2={0} y2={1}>
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="0.3" stopColor="#000" stopOpacity="0.16" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {Array.from({ length: slices }, (_, slice) => (
        <g
          key={slice}
          className="quilt-flick-slice"
          style={{
            animationDelay: `${start + (slice / slices) * (FINISH_WAVE - RISE)}s`,
            animationDuration: `${RISE}s`,
          }}
        >
          <svg
            x={0}
            y={slice * SLICE}
            width={width}
            height={SLICE + 1}
            viewBox={`0 ${slice * SLICE} ${width} ${SLICE + 1}`}
          >
            <use href={`#cloth-${id}`} />
          </svg>
        </g>
      ))}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        width={width}
        height={height}
      >
        <rect
          className="quilt-flick-light"
          y={-LIGHT}
          width={100}
          height={LIGHT}
          fill={`url(#light-${id})`}
          style={{
            animationDelay: `${start}s`,
            animationDuration: `${FINISH_WAVE}s`,
          }}
        />
      </svg>
    </svg>
  );
};
