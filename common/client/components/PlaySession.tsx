import { useEffect, useRef } from 'react';
import type { CardId, Hint, InitResponse, TernIds } from '../../shared/api.ts';
import { hintedCards } from '../../shared/hints.ts';
import { findTerns, ternKey } from '../../shared/cards.ts';
import { useApp } from '../hooks/useApp.ts';
import { useFinishShown } from '../hooks/useFinishShown.ts';
import { useGame } from '../hooks/useGame.ts';
import { useLook } from '../hooks/useLook.ts';
import { usePalette } from '../hooks/usePalette.ts';
import { lookKitById, useKit } from '../kit.ts';
import type { ResultData } from '../logic/result.ts';
import { gameStatus } from '../logic/status.ts';
import type { Timer } from '../logic/timer.ts';
import type { StatusAction } from './GameView.tsx';
import { GameView } from './GameView.tsx';
import { ResultsFlow } from './ResultsFlow.tsx';

type PlaySessionProps = {
  /** The latest state from the server; the results screen keeps its numbers up to date from it. */
  init: InitResponse;
  /** The local clock when `init` arrived. */
  receivedAt: number;
  onRefresh: () => void;
  /** Called once the attempt is over, so the root can show the results from its own tree. */
  onFinished: (finished: {
    terns: TernIds[];
    foundAtMs: (number | null)[];
    result: ResultData;
  }) => void;
  board: readonly CardId[];
  found: readonly TernIds[];
  foundAtMs: readonly (number | null)[];
  timer: Timer;
  /** How many hints the attempt has already taken, and the one showing. */
  hints: number;
  hint: Hint | null;
  /** Each increase has the matches still missing found one after another (an admin tool). */
  solveRequests?: number;
  onHowTo: () => void;
  onLogin: () => void;
};

/** The pace of the admin's solver: between two taps, and between two matches. */
const SOLVE_TAP_MS = 140;
const SOLVE_TERN_MS = 950;

/**
 * The player's first attempt: ranked when logged in, local-only otherwise. When the look has
 * something to show for a finished puzzle, the results wait until the play area has shown it.
 */
export const PlaySession = ({
  init,
  receivedAt,
  onRefresh,
  onFinished,
  board,
  found,
  foundAtMs,
  timer,
  hints,
  hint,
  solveRequests = 0,
  onHowTo,
  onLogin,
}: PlaySessionProps) => {
  const { puzzle, username } = init;
  const ranked = username !== null;
  const app = useApp();
  const { look } = useLook();
  const { palette } = usePalette();
  const game = useGame({
    board,
    found,
    foundAtMs,
    timer,
    hints,
    hint,
    ranked,
  });
  const { finishMs = 0 } = lookKitById(useKit(), look.id);
  const finishShown = useFinishShown(game.state.finished, finishMs);

  const { terns, foundAtMs: finalSplits } = game;
  const result = finishShown ? game.result : null;
  useEffect(() => {
    if (result !== null) {
      onFinished({ terns, foundAtMs: finalSplits, result });
    }
  }, [result, terns, finalSplits, onFinished]);

  // The solver taps as a player would, so the sounds, the animations and the server see a
  // normal game. It first puts back anything picked up.
  const latest = useRef(game.state);
  useEffect(() => {
    latest.current = game.state;
  });
  const { tap } = game;
  useEffect(() => {
    if (solveRequests === 0) return;
    const { found: have, selected } = latest.current;
    const missing = findTerns(board).filter(
      (tern) => !have.some((other) => ternKey(other) === ternKey(tern))
    );
    const timeouts = selected.map((card) => setTimeout(() => tap(card), 0));
    missing.forEach((tern, index) => {
      tern.forEach((card, i) => {
        timeouts.push(
          setTimeout(
            () => tap(card),
            100 + index * SOLVE_TERN_MS + i * SOLVE_TAP_MS
          )
        );
      });
    });
    return () => timeouts.forEach(clearTimeout);
  }, [solveRequests, board, tap]);

  let action: StatusAction | undefined;
  if (game.queueStatus === 'failed') {
    action = { label: 'Try again', onClick: game.restartQueue };
  } else if (game.confirmLost) {
    action = { label: 'Retry now', onClick: game.retryNow };
  }

  if (result !== null) {
    return (
      <ResultsFlow
        board={board}
        terns={game.terns}
        foundAtMs={game.foundAtMs}
        result={result}
        init={init}
        receivedAt={receivedAt}
        onRefresh={onRefresh}
        onHowTo={onHowTo}
        onLogin={onLogin}
      />
    );
  }
  return (
    <GameView
      title={`${app.name} #${puzzle.number}`}
      state={game.state}
      timer={game.timer}
      status={gameStatus(
        app,
        game.state,
        game.queueStatus,
        ranked,
        game.confirmLost,
        look.nouns,
        { look, palette }
      )}
      onTap={game.tap}
      onHowTo={onHowTo}
      action={action}
      hint={{
        status: game.hintStatus,
        marked: hintedCards(game.state.hint, game.state.found).length,
        progress: game.state.found.length + game.hints,
        onTake: game.takeHint,
      }}
    />
  );
};
