import { useState } from 'react';
import type { LeaderboardEntry } from '../../shared/api.ts';
import { formatTime } from '../../shared/format.ts';
import type { LeaderboardState } from '../hooks/useLeaderboard.ts';
import { useElementSize } from '../hooks/useElementSize.ts';
import {
  HISTOGRAM_TOP_HEIGHT,
  histogramPlacement,
} from '../logic/histogram.ts';
import {
  LEADERBOARD_PAGER_HEIGHT,
  leaderboardPages,
  pageOfMe,
  showsMe,
} from '../logic/leaderboard.ts';
import { Avatar } from './Avatar.tsx';
import { Button } from './Button.tsx';
import { HistogramChart } from './HistogramChart.tsx';

const Row = ({ entry }: { entry: LeaderboardEntry }) => (
  <li
    className={`flex h-7 items-center gap-2 px-3 text-sm ${entry.isMe ? 'bg-accent/15 font-bold' : ''}`}
  >
    <span className="w-9 shrink-0 text-right text-muted tabular-nums">
      #{entry.rank}
    </span>
    <Avatar url={entry.avatarUrl} name={entry.username} />
    <span className="flex min-w-0 flex-1 gap-1">
      <span className="min-w-0 truncate">{entry.username}</span>
      {entry.isMe && <span className="shrink-0">(you)</span>}
    </span>
    <span className="shrink-0 tabular-nums">{formatTime(entry.timeMs)}</span>
  </li>
);

type LeaderboardPanelProps = { load: LeaderboardState; onRetry: () => void };

/**
 * The fastest players with the player's own row pinned. It fills the space it is given and
 * never scrolls: when the rows do not fit, Prev and Next page through them, starting on the
 * page that lists the player. The pager says how many are listed when there are more finishers.
 */
export const LeaderboardPanel = ({ load, onRetry }: LeaderboardPanelProps) => {
  const [setArea, area] = useElementSize();
  // Null until the player turns a page: the page that lists them shows first.
  const [page, setPage] = useState<number | null>(null);

  const histogram =
    load.status === 'ready' ? load.board.standing.histogram : null;
  const placement =
    histogram === null ? 'hidden' : histogramPlacement(area.width, area.height);
  const listHeight =
    placement === 'top' ? area.height - HISTOGRAM_TOP_HEIGHT : area.height;
  const paged =
    load.status === 'ready' ? leaderboardPages(load.board, listHeight) : null;
  const pageCount = paged?.pages.length ?? 0;
  const current = Math.min(
    page ?? (paged === null ? 0 : pageOfMe(paged)),
    Math.max(0, pageCount - 1)
  );
  const listed = load.status === 'ready' ? load.board.top.length : 0;
  const more = load.status === 'ready' && load.board.totalPlayers > listed;

  let body;
  if (load.status === 'loading') {
    body = <p className="p-3 text-muted">Loading the leaderboard…</p>;
  } else if (load.status === 'error') {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2 p-3">
        <p className="text-sm text-muted">{load.message}</p>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    );
  } else if (paged !== null) {
    const rows = paged.pages[current] ?? [];
    const pinned =
      paged.me !== null && !showsMe(rows, paged.me) ? paged.me : null;
    body =
      rows.length === 0 && pinned === null ? (
        <p className="p-3 text-muted">No times yet.</p>
      ) : (
        <>
          <ol>
            {rows.map((entry) => (
              <Row key={entry.rank} entry={entry} />
            ))}
          </ol>
          {pinned !== null && (
            <ol className="border-t border-line">
              <Row entry={pinned} />
            </ol>
          )}
          {pageCount > 1 && (
            <div
              className="mt-auto flex items-center justify-between gap-2 px-2"
              style={{ height: LEADERBOARD_PAGER_HEIGHT }}
            >
              <Button
                size="compact"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Prev
              </Button>
              <span className="text-xs text-muted" aria-live="polite">
                Page {current + 1} of {pageCount}
                {more ? ` · top ${listed}` : ''}
              </span>
              <Button
                size="compact"
                disabled={current >= pageCount - 1}
                onClick={() => setPage(current + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      );
  }

  return (
    <section
      ref={setArea}
      aria-label="Leaderboard"
      className={`flex h-full min-h-0 overflow-hidden ${placement === 'side' ? 'flex-row' : 'flex-col'}`}
    >
      {histogram !== null && placement === 'top' && (
        <div
          className="shrink-0 border-b border-line"
          style={{ height: HISTOGRAM_TOP_HEIGHT }}
        >
          <HistogramChart histogram={histogram} visible />
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{body}</div>
      {histogram !== null && placement === 'side' && (
        <div className="flex w-[45%] shrink-0 items-center border-l border-line">
          <HistogramChart histogram={histogram} visible />
        </div>
      )}
      {histogram !== null && placement === 'hidden' && (
        <HistogramChart histogram={histogram} visible={false} />
      )}
    </section>
  );
};
