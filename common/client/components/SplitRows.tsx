import { TERNS_PER_BOARD, ternKey } from '../../shared/cards.ts';
import type { TernIds } from '../../shared/api.ts';
import { upperFirst } from '../../shared/apps.ts';
import { useApp } from '../hooks/useApp.ts';
import { useLook } from '../hooks/useLook.ts';
import { usePalette } from '../hooks/usePalette.ts';
import { MINI_GAP, SPLIT_COLUMN_GAP, SPLIT_TIME_GAP } from '../logic/layout.ts';
import { describeSplitRow, formatSplit } from '../logic/splits.ts';
import { MiniCard } from './FoundPanel.tsx';

type SplitRowsProps = {
  terns: readonly TernIds[];
  /** The time each tern was found at, in the same order; null where it is not known. */
  foundAtMs: readonly (number | null)[];
  /** One column of six rows, or two columns of three. */
  columns: 1 | 2;
  cardWidth: number;
  cardHeight: number;
  /** Width reserved for each time, which is right-aligned in it. */
  timeWidth: number;
};

/** The found terns in the order found, each with its three cards and the time it was found at. */
export const SplitRows = ({
  terns,
  foundAtMs,
  columns,
  cardWidth,
  cardHeight,
  timeWidth,
}: SplitRowsProps) => {
  const app = useApp();
  const { look } = useLook();
  const { palette } = usePalette();
  const single = columns === 1;
  return (
    <ol
      aria-label={`${upperFirst(app.matches)} found, with the time each was found`}
      className="grid shrink-0"
      style={{
        gridTemplateColumns: single ? 'auto' : 'repeat(2, auto)',
        gap: single ? MINI_GAP : `${MINI_GAP}px ${SPLIT_COLUMN_GAP}px`,
        gridAutoFlow: single ? 'row' : 'column',
        gridTemplateRows: single
          ? undefined
          : `repeat(${TERNS_PER_BOARD / 2}, auto)`,
      }}
    >
      {terns.map((tern, i) => {
        const ms = foundAtMs[i] ?? null;
        return (
          <li
            key={ternKey(tern)}
            className="flex items-center"
            style={{ gap: SPLIT_TIME_GAP }}
            aria-label={describeSplitRow(app, i, ms, tern, look, palette)}
          >
            <span className="flex" style={{ gap: MINI_GAP }}>
              {tern.map((id) => (
                <MiniCard
                  key={id}
                  id={id}
                  width={cardWidth}
                  height={cardHeight}
                />
              ))}
            </span>
            <span
              aria-hidden="true"
              className="shrink-0 text-right text-[13px] leading-none font-semibold whitespace-nowrap tabular-nums"
              style={{ width: timeWidth }}
            >
              {formatSplit(ms)}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
