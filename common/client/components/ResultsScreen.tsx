import { useState } from 'react';
import type {
  CardId,
  ChallengeInfo,
  IncomingChallenge,
  PuzzleInfo,
  TernIds,
} from '../../shared/api.ts';
import { formatPuzzleDate } from '../../shared/format.ts';
import { errorMessage, joinSubreddit, saveHiddenChoice } from '../api.ts';
import { openPost } from '../devvit.ts';
import { useApp } from '../hooks/useApp.ts';
import { useElementSize } from '../hooks/useElementSize.ts';
import { useFocusOnMount } from '../hooks/useFocusOnMount.ts';
import { useCollection } from '../hooks/useCollection.ts';
import { useLeaderboard } from '../hooks/useLeaderboard.ts';
import { useLook } from '../hooks/useLook.ts';
import { useNow } from '../hooks/useNow.ts';
import { useViewport } from '../hooks/useViewport.ts';
import type { CollectedPuzzle } from '../kit.ts';
import { lookKitById, useKit } from '../kit.ts';
import { splitsLayout } from '../logic/layout.ts';
import type { ChallengeList } from '../logic/live.ts';
import type { ResultData } from '../logic/result.ts';
import { nextTernText } from '../logic/resultCard.ts';
import { longestSplit } from '../logic/splits.ts';
import { Button } from './Button.tsx';
import { ChallengeDialog } from './ChallengeDialog.tsx';
import { ChallengesDialog } from './ChallengesDialog.tsx';
import { CollectionPanel } from './CollectionPanel.tsx';
import { LeaderboardPanel } from './Leaderboard.tsx';
import { FIGURE_HEIGHT, ResultCard } from './ResultCard.tsx';
import { ShareDialog } from './ShareDialog.tsx';
import { SplitRows } from './SplitRows.tsx';
import type { Tab } from './Tabs.tsx';
import { Tabs } from './Tabs.tsx';
import type { AppInfo } from '../../shared/apps.ts';
import { upperFirst } from '../../shared/apps.ts';

/** Width from which the result sits beside the terns and the leaderboard. */
const WIDE_WIDTH = 640;
/** Height below which the screen is drawn more tightly. */
const COMPACT_HEIGHT = 420;
/** How often the countdown is read again, in milliseconds. */
const COUNTDOWN_TICK_MS = 15_000;

type TernsPanelProps = {
  terns: readonly TernIds[];
  foundAtMs: readonly (number | null)[];
  /** The player's collection, the date of the puzzle on screen and how another is opened. */
  puzzles: readonly CollectedPuzzle[];
  today: string;
  onOpen: (puzzle: CollectedPuzzle) => void;
  onNeed: (dates: readonly string[]) => void;
};

const NO_PUZZLES: readonly CollectedPuzzle[] = [];

const openPuzzle = (puzzle: CollectedPuzzle): void => {
  if (puzzle.postId !== null) openPost(puzzle.postId);
};

/**
 * The six terns the player found in the order found, each with the time it was found at, centred
 * in the panel at up to the results card size. The rows are sized to fit the measured panel. A
 * look with its own record draws it in the whole panel instead.
 */
const TernsPanel = ({
  terns,
  foundAtMs,
  puzzles,
  today,
  onOpen,
  onNeed,
}: TernsPanelProps) => {
  const { look } = useLook();
  const { Record } = lookKitById(useKit(), look.id);
  const [setArea, area] = useElementSize();
  const layout = splitsLayout(
    area.width,
    area.height,
    longestSplit(terns.map((_, i) => foundAtMs[i] ?? null)),
    look.itemAspect
  );
  if (Record !== undefined) {
    return (
      <div ref={setArea} className="h-full">
        {area.width > 0 && area.height > 0 && (
          <Record
            terns={terns}
            foundAtMs={foundAtMs}
            puzzles={puzzles}
            today={today}
            onOpen={onOpen}
            onNeed={onNeed}
            width={area.width}
            height={area.height}
          />
        )}
      </div>
    );
  }
  return (
    <div
      ref={setArea}
      className="flex h-full items-center justify-center p-1.5"
    >
      {layout.miniWidth > 0 && (
        <SplitRows
          terns={terns}
          foundAtMs={foundAtMs}
          columns={layout.columns}
          cardWidth={layout.miniWidth}
          cardHeight={layout.miniHeight}
          timeWidth={layout.timeWidth}
        />
      )}
    </div>
  );
};

type ResultsScreenProps = {
  result: ResultData;
  /** The twelve items of the board, in order; the Wheel figure places the nodes by it. */
  board: readonly CardId[];
  terns: readonly TernIds[];
  /** The time each tern in `terns` was found at, or null if unknown. */
  foundAtMs: readonly (number | null)[];
  puzzle: PuzzleInfo;
  username: string | null;
  shared: boolean;
  shareAvailable: boolean;
  joined: boolean;
  /** The challenges the player sent, and how many more they may send. */
  challenges: readonly ChallengeInfo[];
  challengesLeft: number;
  /** Players who challenged the viewer. */
  incoming: readonly IncomingChallenge[];
  /** The server's clock and the next puzzle's time, from the init response received at `receivedAt`. */
  serverNow: number;
  nextPuzzleAt: number;
  receivedAt: number;
  onShared: () => void;
  onJoined: () => void;
  onChallengesChanged: (list: ChallengeList) => void;
  /** Loads the state from the server again, because something on screen is out of date. */
  onRefresh: () => void;
  onPractice: () => void;
  onHowTo: () => void;
  /** Opens Reddit's login prompt; offered to a visitor who is logged out. */
  onLogin: () => void;
};

type NarrowView = 'result' | 'terns' | 'leaderboard' | 'collection';
type WideView = 'terns' | 'leaderboard' | 'collection';
type DialogKind = 'share' | 'challenge' | 'challenges';
type JoinState = 'idle' | 'joining' | 'error';

/**
 * The tabs beside the card. `collection` is the name of the look's tab of finished puzzles, or
 * null when there is none. `short` is for four tabs across a narrow view, where "Leaderboard"
 * does not fit.
 */
const wideTabs = (
  app: AppInfo,
  collection: string | null,
  short = false
): readonly Tab<WideView>[] => [
  { id: 'terns', label: upperFirst(app.matches) },
  { id: 'leaderboard', label: short ? 'Ranks' : 'Leaderboard' },
  ...(collection === null
    ? []
    : [{ id: 'collection', label: collection } as const]),
];

const narrowTabs = (
  app: AppInfo,
  collection: string | null
): readonly Tab<NarrowView>[] => [
  { id: 'result', label: 'Result' },
  ...wideTabs(app, collection, collection !== null),
];

/**
 * The results screen. It never scrolls. One card shows the result, and the one main action is
 * "Share my result"; "Challenge a friend" and "Join" are quieter, "Practice" and "How to play"
 * quieter still. A logged-out visitor's main action is to log in instead. The six terns and the leaderboard are tabs next to the card, and a wide web
 * view keeps the card beside them.
 */
export const ResultsScreen = ({
  result,
  board,
  terns,
  foundAtMs,
  puzzle,
  username,
  shared,
  shareAvailable,
  joined,
  challenges,
  challengesLeft,
  incoming,
  serverNow,
  nextPuzzleAt,
  receivedAt,
  onShared,
  onJoined,
  onChallengesChanged,
  onRefresh,
  onPractice,
  onHowTo,
  onLogin,
}: ResultsScreenProps) => {
  const app = useApp();
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { look } = useLook();
  const { Figure, collection } = lookKitById(useKit(), look.id);
  // Only a logged-in player has finished puzzles kept for them.
  const collected = username === null ? undefined : collection;
  const collectionName = collected?.name ?? null;
  const {
    state: collectionLoad,
    retry: retryCollection,
    need: needResults,
  } = useCollection(collected !== undefined);
  const { width, height } = useViewport();
  const wide = width >= WIDE_WIDTH;
  const compact = height < COMPACT_HEIGHT;
  const [narrowView, setNarrowView] = useState<NarrowView>('result');
  const [wideView, setWideView] = useState<WideView>('terns');
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [shareRefused, setShareRefused] = useState(false);
  const [join, setJoin] = useState<JoinState>('idle');
  const [announcement, setAnnouncement] = useState('');
  const [leaderboard, retryLeaderboard, refreshLeaderboard] = useLeaderboard(
    result,
    username,
    result.totalPlayers ?? 0
  );
  const now = useNow(COUNTDOWN_TICK_MS);

  const countdown = puzzle.isCurrent
    ? nextTernText(app, nextPuzzleAt, serverNow, receivedAt, now)
    : null;
  let cardNote: string | null = null;
  if (!compact) {
    cardNote =
      countdown ??
      (result.ranked ? 'Older puzzle: does not change your streak' : null);
  }

  const social = result.ranked && username !== null;
  const shareBlocked = !shareAvailable || shareRefused;

  const doJoin = async () => {
    setJoin('joining');
    try {
      await joinSubreddit();
      setJoin('idle');
      onJoined();
      setAnnouncement('You joined the community.');
    } catch {
      setJoin('error');
    }
  };

  let shareLabel = 'Share my result';
  if (shared) shareLabel = 'Shared ✓';
  else if (shareBlocked) shareLabel = 'Sharing unavailable';

  let joinLabel = 'Join the community';
  if (joined) joinLabel = 'Joined ✓';
  else if (join === 'joining') joinLabel = 'Joining…';

  const challengeLabel =
    challengesLeft > 0 ? 'Challenge a friend' : 'No challenges left';

  const actions = (
    <div className="flex shrink-0 flex-col gap-1.5">
      {social && (
        <>
          <Button
            variant="primary"
            className="w-full"
            aria-disabled={shared || shareBlocked}
            aria-describedby={shareBlocked ? 'share-note' : undefined}
            onClick={() => {
              if (!shared && !shareBlocked) setDialog('share');
            }}
          >
            {shareLabel}
          </Button>
          {shareBlocked && !shared && (
            <span id="share-note" className="sr-only">
              Sharing isn&apos;t available for this puzzle.
            </span>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="narrow"
              className="w-full"
              aria-disabled={challengesLeft <= 0}
              onClick={() => {
                if (challengesLeft > 0) setDialog('challenge');
              }}
            >
              {challengeLabel}
            </Button>
            <Button
              size="narrow"
              className="w-full"
              aria-disabled={joined || join === 'joining'}
              onClick={() => {
                if (!joined && join !== 'joining') void doJoin();
              }}
            >
              {joinLabel}
            </Button>
          </div>
          {join === 'error' && !joined && (
            <p role="alert" className="text-center text-xs text-bad">
              Could not join. Try again.
            </p>
          )}
        </>
      )}
      {username === null && (
        <Button variant="primary" className="w-full" onClick={onLogin}>
          Log in to play ranked
        </Button>
      )}
      <div className="flex justify-center gap-1">
        <Button variant="text" size="text" onClick={onPractice}>
          Practice (unranked)
        </Button>
        <Button variant="text" size="text" onClick={onHowTo}>
          How to play
        </Button>
      </div>
    </div>
  );

  const card = (
    <ResultCard
      result={result}
      splits={foundAtMs}
      incoming={incoming}
      challenges={challenges}
      nextText={cardNote}
      compact={compact}
      figure={
        Figure !== undefined && terns.length > 0 ? (
          <Figure board={board} terns={terns} size={FIGURE_HEIGHT} />
        ) : null
      }
      onShowChallenges={() => setDialog('challenges')}
    />
  );
  const ternsView = (
    <TernsPanel
      terns={terns}
      foundAtMs={foundAtMs}
      puzzles={
        collectionLoad.status === 'ready' ? collectionLoad.puzzles : NO_PUZZLES
      }
      today={puzzle.date}
      onOpen={openPuzzle}
      onNeed={needResults}
    />
  );
  const hideOnLeaderboard = (hidden: boolean) => {
    saveHiddenChoice(hidden).then(
      () => {
        setAnnouncement(
          hidden
            ? 'Your name is hidden on the leaderboards. Others see Hidden player.'
            : 'You are shown on the leaderboards again.'
        );
        refreshLeaderboard();
      },
      (error: unknown) => setAnnouncement(errorMessage(error))
    );
  };
  const leaderboardView = (
    <LeaderboardPanel
      load={leaderboard}
      onRetry={retryLeaderboard}
      onHide={username === null ? undefined : hideOnLeaderboard}
    />
  );
  const collectionView =
    collected === undefined ? null : (
      <CollectionPanel
        load={collectionLoad}
        onRetry={retryCollection}
        today={puzzle.date}
        onOpen={openPuzzle}
        onNeed={needResults}
        View={collected.View}
      />
    );
  const panelFor = (view: WideView) => {
    if (view === 'terns') return ternsView;
    if (view === 'leaderboard') return leaderboardView;
    return collectionView;
  };

  const header = (
    <header className="flex shrink-0 items-baseline justify-between gap-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="shrink-0 text-xl font-extrabold tracking-tight outline-none"
        >
          {app.name} #{puzzle.number}
        </h1>
        {!compact && (
          <p className="truncate text-xs text-muted">
            {formatPuzzleDate(puzzle.date)}
          </p>
        )}
      </div>
      {compact && countdown !== null && (
        <p className="shrink-0 text-xs text-muted">{countdown}</p>
      )}
    </header>
  );

  const dialogs = (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {dialog === 'share' && username !== null && (
        <ShareDialog
          username={username}
          input={{
            puzzleNumber: puzzle.number,
            timeMs: result.timeMs,
            hints: result.hints,
            rank: result.rank ?? 1,
            totalPlayers: result.totalPlayers ?? 1,
            percentile: result.percentile,
            splits: foundAtMs,
          }}
          onClose={() => setDialog(null)}
          onShared={() => {
            onShared();
            setDialog(null);
            setAnnouncement('Your result was posted as a comment.');
          }}
          onUnavailable={() => {
            setShareRefused(true);
            setDialog(null);
          }}
          onStale={onRefresh}
        />
      )}
      {dialog === 'challenge' && username !== null && (
        <ChallengeDialog
          username={username}
          puzzleNumber={puzzle.number}
          timeMs={result.timeMs}
          hints={result.hints}
          challenges={challenges}
          challengesLeft={challengesLeft}
          onClose={() => setDialog(null)}
          onSent={(list, left, friend) => {
            onChallengesChanged({ challenges: list, challengesLeft: left });
            setDialog(null);
            setAnnouncement(`Challenge posted to u/${friend}.`);
          }}
          onStale={onRefresh}
        />
      )}
      {dialog === 'challenges' && (
        <ChallengesDialog
          timeMs={result.timeMs}
          incoming={incoming}
          challenges={challenges}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );

  if (wide) {
    return (
      <div
        className={`flex h-full flex-col gap-1.5 ${compact ? 'p-2' : 'p-2.5'}`}
      >
        {header}
        <div className="flex min-h-0 flex-1 gap-3">
          <div className="flex w-[min(280px,40%)] shrink-0 flex-col gap-2">
            <div className="min-h-0 flex-1 rounded-xl border border-line bg-panel">
              {card}
            </div>
            {actions}
          </div>
          <Tabs
            tabs={wideTabs(app, collectionName)}
            value={wideView}
            onChange={setWideView}
            dense={compact}
            label={`${upperFirst(app.matches)} and leaderboard`}
          >
            {panelFor(wideView)}
          </Tabs>
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div
      className={`flex h-full flex-col gap-1.5 ${compact ? 'p-2' : 'p-2.5'}`}
    >
      {header}
      <Tabs
        tabs={narrowTabs(app, collectionName)}
        value={narrowView}
        onChange={setNarrowView}
        dense={compact}
        label="Result views"
      >
        {narrowView === 'result' ? card : panelFor(narrowView)}
      </Tabs>
      {(!compact || narrowView === 'result') && actions}
      {dialogs}
    </div>
  );
};
