import { useState } from 'react';
import type { CardId, PuzzleInfo } from '../../shared/api.ts';
import { formatTime } from '../../shared/format.ts';
import { hintedCards } from '../../shared/hints.ts';
import { monotonicNow } from '../clock.ts';
import { useApp } from '../hooks/useApp.ts';
import { useGame } from '../hooks/useGame.ts';
import { useLook } from '../hooks/useLook.ts';
import { usePalette } from '../hooks/usePalette.ts';
import { gameStatus } from '../logic/status.ts';
import { elapsedMs, startTimer } from '../logic/timer.ts';
import { Button } from './Button.tsx';
import { GameView } from './GameView.tsx';

type PracticeSessionProps = {
  board: readonly CardId[];
  puzzle: PuzzleInfo;
  onBack: () => void;
  onHowTo: () => void;
};

type RoundProps = PracticeSessionProps & { onAgain: () => void };

// Each round makes no server calls: it has a local timer and starts from an empty found list.
const Round = ({ board, puzzle, onBack, onHowTo, onAgain }: RoundProps) => {
  const app = useApp();
  const { look } = useLook();
  const { palette } = usePalette();
  const [start] = useState(() => startTimer(0, monotonicNow()));
  const game = useGame({
    board,
    found: [],
    foundAtMs: [],
    timer: start,
    ranked: false,
  });

  const banner = (
    <p className="text-center text-xs font-semibold">
      Unranked practice
      {game.result && (
        <span className="tabular-nums">
          {' · '}
          {formatTime(elapsedMs(game.timer, 0))}
        </span>
      )}
      <span className="font-normal text-muted"> (not saved)</span>
    </p>
  );

  return (
    <GameView
      title={`${app.name} #${puzzle.number}`}
      state={game.state}
      timer={game.timer}
      status={gameStatus(
        app,
        game.state,
        game.queueStatus,
        false,
        false,
        look.nouns,
        { look, palette }
      )}
      onTap={game.tap}
      onHowTo={onHowTo}
      action={
        game.result ? { label: 'Practice again', onClick: onAgain } : undefined
      }
      banner={banner}
      headerAction={
        <Button size="compact" onClick={onBack} aria-label="Back to results">
          Back
        </Button>
      }
      hint={{
        status: game.hintStatus,
        marked: hintedCards(game.state.hint, game.state.found).length,
        progress: game.state.found.length + game.hints,
        onTake: game.takeHint,
      }}
    />
  );
};

/** A local replay of the same board. Never talks to the server. */
export const PracticeSession = (props: PracticeSessionProps) => {
  const [round, setRound] = useState(0);
  return (
    <Round key={round} {...props} onAgain={() => setRound((n) => n + 1)} />
  );
};
