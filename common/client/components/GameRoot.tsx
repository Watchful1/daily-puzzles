import { useEffect, useState } from 'react';
import type { InitResponse } from '../../shared/api.ts';
import { TERNS_PER_BOARD } from '../../shared/cards.ts';
import { hintPenaltyMs } from '../../shared/hints.ts';
import { formatPuzzleDate, formatTime } from '../../shared/format.ts';
import { useApp } from '../hooks/useApp.ts';
import { errorMessage, getInit, startAttempt } from '../api.ts';
import { monotonicNow } from '../clock.ts';
import { promptLogin } from '../devvit.ts';
import {
  clearLoggedOutResult,
  readLoggedOutResult,
  saveLoggedOutResult,
} from '../logic/loggedOutResult.ts';
import type { Screen } from '../logic/screen.ts';
import { initialScreen, reconcileScreen } from '../logic/screen.ts';
import { timerFromServer } from '../logic/timer.ts';
import { setMuted } from '../sound.ts';
import { setTimerHidden } from '../timerChoice.ts';
import {
  markWalkthroughDone,
  readWalkthroughDone,
} from '../logic/walkthroughDone.ts';
import { reportAppReady, reportJourneyEvent } from '../telemetry.ts';
import { AdminPanel } from './AdminPanel.tsx';
import { HowToPlay } from './HowToPlay.tsx';
import { Modal } from './Modal.tsx';
import { PlaySession } from './PlaySession.tsx';
import { ReadyScreen } from './ReadyScreen.tsx';
import { ResultsFlow } from './ResultsFlow.tsx';
import { Walkthrough } from './Walkthrough.tsx';

type GameRootProps = {
  init: InitResponse;
  /** Monotonic local clock reading when `init` arrived. */
  receivedAt: number;
  /** Loads the state from the server again at once. */
  onRefresh: () => void;
  /** Loads everything again and starts from the first screen, after an admin tool changed it. */
  onRestart: () => void;
};

/**
 * Chooses between the ready, playing and results screens and hosts the rules dialog. The ready
 * screen can give way to the walkthrough, which leads back to it or on to the puzzle. A newer
 * `init` (from a refresh when the view becomes visible again) moves a player who has not started,
 * or who finished on another device, to what the server says, and leaves every other screen alone.
 *
 * A puzzle finished while logged out is kept on the device. A visitor who is still logged out
 * comes back to that result; once logged in, the ready screen names the unranked time until the
 * ranked attempt starts.
 */
export const GameRoot = ({
  init,
  receivedAt,
  onRefresh,
  onRestart,
}: GameRootProps) => {
  const app = useApp();
  const [kept, setKept] = useState(() => readLoggedOutResult(init.puzzle.date));
  const [screen, setScreen] = useState<Screen>(() =>
    initialScreen(init, receivedAt, kept)
  );
  const [seenAt, setSeenAt] = useState(receivedAt);
  if (seenAt !== receivedAt) {
    setSeenAt(receivedAt);
    setScreen((current) => reconcileScreen(current, init, receivedAt));
  }
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [howTo, setHowTo] = useState(false);
  const [walkthrough, setWalkthrough] = useState(false);
  // False until the player has finished the walkthrough or pressed Play without it.
  const [walkthroughDone, setWalkthroughDone] = useState(readWalkthroughDone);
  const finishWalkthrough = () => {
    markWalkthroughDone();
    setWalkthroughDone(true);
  };
  // Counts the admin's requests to have the puzzle solved; the play session acts on each.
  const [solveRequests, setSolveRequests] = useState(0);
  const { puzzle, username } = init;

  // A sound choice the player made on any device applies here too.
  const { muted } = init;
  useEffect(() => {
    if (muted !== null) setMuted(muted);
  }, [muted]);
  const { timerHidden } = init;
  useEffect(() => {
    if (timerHidden !== null) setTimerHidden(timerHidden);
  }, [timerHidden]);

  // The first screen is up and playable.
  useEffect(() => {
    reportAppReady();
  }, []);

  const start = async () => {
    setStarting(true);
    setStartError(null);
    try {
      const response = await startAttempt();
      if (response.found.length >= TERNS_PER_BOARD) {
        // The puzzle was already completed elsewhere: show the results, not a frozen board.
        const fresh = await getInit();
        setScreen(initialScreen(fresh, monotonicNow()));
        return;
      }
      reportJourneyEvent({ type: 'play', ranked: username !== null });
      if (username !== null) {
        clearLoggedOutResult();
        setKept(null);
      }
      setScreen({
        kind: 'play',
        session: {
          board: response.board,
          found: response.found,
          foundAtMs: response.foundAtMs,
          timer: timerFromServer(
            response.startedAt,
            response.serverNow,
            monotonicNow(),
            hintPenaltyMs(response.hints)
          ),
          hints: response.hints,
          hint: response.hint,
        },
      });
    } catch (error) {
      setStartError(errorMessage(error));
    } finally {
      setStarting(false);
    }
  };

  const openHowTo = () => {
    reportJourneyEvent({ type: 'tutorial_opened' });
    setHowTo(true);
  };

  let content;
  if (screen.kind === 'ready' && walkthrough) {
    content = (
      <Walkthrough
        onExit={() => setWalkthrough(false)}
        onFinished={finishWalkthrough}
        onPlay={() => {
          setWalkthrough(false);
          void start();
        }}
      />
    );
  } else if (screen.kind === 'ready') {
    content = (
      <ReadyScreen
        title={`${app.name} #${puzzle.number}`}
        dateLabel={formatPuzzleDate(puzzle.date)}
        totalPlayers={init.totalPlayers}
        loggedOut={username === null}
        unrankedTime={kept === null ? null : formatTime(kept.timeMs)}
        onLogin={promptLogin}
        isCurrent={puzzle.isCurrent}
        streak={init.stats?.currentStreak ?? 0}
        challengedBy={init.challengedBy}
        starting={starting}
        error={startError}
        onStart={() => {
          finishWalkthrough();
          void start();
        }}
        offerWalkthrough={!walkthroughDone && (init.stats?.played ?? 0) === 0}
        onWalkthrough={() => {
          reportJourneyEvent({ type: 'tutorial_opened' });
          setWalkthrough(true);
        }}
        onHowTo={openHowTo}
      />
    );
  } else if (screen.kind === 'play') {
    content = (
      <PlaySession
        init={init}
        receivedAt={receivedAt}
        onRefresh={onRefresh}
        onFinished={(finished) => {
          if (!finished.result.ranked) {
            saveLoggedOutResult({
              date: puzzle.date,
              timeMs: finished.result.timeMs,
              hints: finished.result.hints,
              board: screen.session.board,
              terns: finished.terns,
              foundAtMs: finished.foundAtMs,
            });
          }
          setScreen({
            kind: 'results',
            board: screen.session.board,
            found: finished.terns,
            foundAtMs: finished.foundAtMs,
            result: finished.result,
          });
        }}
        board={screen.session.board}
        found={screen.session.found}
        foundAtMs={screen.session.foundAtMs}
        timer={screen.session.timer}
        hints={screen.session.hints}
        hint={screen.session.hint}
        solveRequests={solveRequests}
        onHowTo={openHowTo}
        onLogin={promptLogin}
      />
    );
  } else {
    content = (
      <ResultsFlow
        board={screen.board}
        terns={screen.found}
        foundAtMs={screen.foundAtMs}
        result={screen.result}
        init={init}
        receivedAt={receivedAt}
        onRefresh={onRefresh}
        onHowTo={openHowTo}
        onLogin={promptLogin}
      />
    );
  }

  return (
    <>
      {content}
      {init.admin && (
        <AdminPanel
          onSolve={
            screen.kind === 'play'
              ? () => setSolveRequests((count) => count + 1)
              : null
          }
          onRestart={onRestart}
        />
      )}
      {howTo && (
        <Modal title="How to play" onClose={() => setHowTo(false)}>
          <HowToPlay onClose={() => setHowTo(false)} />
        </Modal>
      )}
    </>
  );
};
