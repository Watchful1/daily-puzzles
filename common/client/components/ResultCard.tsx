import type { ReactNode } from 'react';
import type { ChallengeInfo, IncomingChallenge } from '../../shared/api.ts';
import { formatTime } from '../../shared/format.ts';
import { hintsText } from '../../shared/hints.ts';
import { useApp } from '../hooks/useApp.ts';
import { useElementSize } from '../hooks/useElementSize.ts';
import { incomingSummary, outgoingSummary } from '../logic/challenges.ts';
import type { CardRow } from '../logic/resultCard.ts';
import {
  fitRows,
  rankLine,
  SQUARES_KEY,
  squaresRow,
  statsLine,
} from '../logic/resultCard.ts';
import type { ResultData } from '../logic/result.ts';

/** Space between the rows of the card, in pixels. */
const GAP = 4;
const RANK_HEIGHT = 20;
/** Height of the day's figure, when the look has one, in pixels. */
export const FIGURE_HEIGHT = 84;

type ResultCardProps = {
  result: ResultData;
  /** When each tern was found, for the squares. */
  splits: readonly (number | null)[];
  incoming: readonly IncomingChallenge[];
  challenges: readonly ChallengeInfo[];
  /** The "Next Tern in ..." (with the app's name) line, or the note for an older puzzle. Null to leave it out. */
  nextText: string | null;
  /** True for a short view: the time is drawn smaller. */
  compact: boolean;
  /** A picture of the day (the Wheel figure), shown only where it fits; null for none. */
  figure?: ReactNode;
  onShowChallenges: () => void;
};

/**
 * The one result card: the time, a "New best!" badge, the hints the time includes, the rank, the six split squares, the
 * streak, how the player did against the challenges they got and sent, and when the next Tern
 * comes, and a key to the squares' colours where there is room to spare. It never scrolls: the
 * optional rows, in priority order, appear only while they fit.
 * Where even the time and the rank do not fit one above the other, they share one line: the
 * time smaller, the rank without its percentile, and no badge.
 */
export const ResultCard = ({
  result,
  splits,
  incoming,
  challenges,
  nextText,
  compact,
  figure = null,
  onShowChallenges,
}: ResultCardProps) => {
  const app = useApp();
  const [setArea, area] = useElementSize();
  const rank = result.ranked
    ? rankLine(result.rank, result.totalPlayers, result.percentile)
    : null;
  const squares = squaresRow(app, splits);
  const stats = statsLine(result.stats);
  const incomingText = result.ranked
    ? incomingSummary(incoming, result.timeMs)
    : null;
  const outgoingText = result.ranked
    ? outgoingSummary(challenges, result.timeMs)
    : null;
  const big =
    !compact && ((!result.newBest && result.hints === 0) || area.width >= 360);
  const timeHeight = big ? 48 : 36;

  const candidates: (CardRow & { present: boolean })[] = [
    { id: 'unranked', height: 52, present: !result.ranked },
    { id: 'squares', height: 20, present: squares !== null },
    { id: 'stats', height: 18, present: stats !== null },
    { id: 'next', height: 18, present: nextText !== null },
    { id: 'incoming', height: 32, present: incomingText !== null },
    { id: 'figure', height: FIGURE_HEIGHT, present: figure !== null },
    { id: 'outgoing', height: 32, present: outgoingText !== null },
    { id: 'key', height: 16, present: squares !== null },
  ];
  const coreHeight = timeHeight + (rank === null ? 0 : GAP + RANK_HEIGHT);
  // The section's padding is 4 px above and below.
  const oneLine =
    rank !== null && area.height > 0 && area.height < coreHeight + 8;
  const shortRank = result.ranked
    ? rankLine(result.rank, result.totalPlayers, null)
    : null;
  const shown = fitRows(
    area.height - coreHeight,
    candidates.filter((row) => row.present),
    GAP
  );

  return (
    <section
      ref={setArea}
      aria-label="Your result"
      data-part="result-card"
      className="flex h-full min-h-0 flex-col items-center justify-center overflow-hidden px-2 py-1 text-center"
      style={{ gap: GAP }}
    >
      <div
        className="flex items-center justify-center gap-2"
        style={{ height: oneLine ? undefined : timeHeight }}
      >
        <p
          style={{ lineHeight: 1 }}
          className={`font-extrabold tabular-nums text-accent dark:text-ink ${oneLine ? 'text-3xl' : big ? 'text-5xl' : 'text-4xl'}`}
        >
          <span className="sr-only">
            {result.ranked ? 'Your time ' : 'Your time, not ranked '}
          </span>
          {formatTime(result.timeMs)}
        </p>
        {(result.newBest || result.hints > 0) && !oneLine && (
          <span className="flex flex-col items-start gap-0.5">
            {result.newBest && (
              <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-ink">
                New best!
              </span>
            )}
            {result.hints > 0 && (
              <span className="text-xs font-semibold text-muted">
                with {hintsText(result.hints)}
              </span>
            )}
          </span>
        )}
        {oneLine && shortRank !== null && (
          <p className="truncate text-sm font-bold">
            <span className="sr-only">Rank </span>
            {shortRank}
          </p>
        )}
      </div>
      {rank !== null && !oneLine && (
        <p
          className="max-w-full truncate text-sm leading-5 font-bold"
          style={{ height: RANK_HEIGHT }}
        >
          <span className="sr-only">Rank </span>
          {rank}
        </p>
      )}
      {shown.has('unranked') && (
        <p role="note" className="text-xs text-muted" style={{ height: 52 }}>
          This time is not ranked. It is kept on this device; log in to Reddit
          to play for a rank and a streak.
        </p>
      )}
      {shown.has('squares') && squares !== null && (
        <p
          role="img"
          aria-label={squares.label}
          className="text-base leading-5 tracking-wide"
          style={{ height: 20 }}
        >
          {squares.text}
        </p>
      )}
      {shown.has('squares') && shown.has('key') && (
        <p
          aria-hidden="true"
          className="max-w-full truncate text-[11px] leading-4 text-muted"
          style={{ height: 16 }}
        >
          {SQUARES_KEY}
        </p>
      )}
      {shown.has('incoming') && incomingText !== null && (
        <button
          type="button"
          onClick={onShowChallenges}
          className="max-w-full cursor-pointer truncate rounded-lg px-2 text-sm font-semibold text-ink underline decoration-dotted underline-offset-2"
          style={{ height: 32 }}
        >
          {incomingText} ›
        </button>
      )}
      {shown.has('figure') && figure}
      {shown.has('stats') && stats !== null && (
        <p className="text-xs leading-[18px] text-muted" style={{ height: 18 }}>
          {stats}
        </p>
      )}
      {shown.has('next') && nextText !== null && (
        <p
          className="max-w-full truncate text-xs leading-[18px] text-muted"
          style={{ height: 18 }}
        >
          {nextText}
        </p>
      )}
      {shown.has('outgoing') && outgoingText !== null && (
        <button
          type="button"
          onClick={onShowChallenges}
          className="max-w-full cursor-pointer truncate rounded-lg px-2 text-xs font-semibold text-muted underline decoration-dotted underline-offset-2"
          style={{ height: 32 }}
        >
          {outgoingText} ›
        </button>
      )}
    </section>
  );
};
