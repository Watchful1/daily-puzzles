// Which screen the game shows, decided from the server's view of the attempt.
import type { CardId, Hint, InitResponse, TernIds } from '../../shared/api.ts';
import { hintPenaltyMs } from '../../shared/hints.ts';
import type { LoggedOutResult } from './loggedOutResult.ts';
import type { ResultData } from './result.ts';
import { resultFromInit, resultFromLocalTime } from './result.ts';
import type { Timer } from './timer.ts';
import { timerFromServer } from './timer.ts';

export type Session = {
  board: CardId[];
  found: TernIds[];
  foundAtMs: (number | null)[];
  /** The attempt's clock, with the penalties of the hints taken so far on it. */
  timer: Timer;
  /** How many hints have been taken, and the one showing. */
  hints: number;
  hint: Hint | null;
};

export type Screen =
  | { kind: 'ready' }
  | { kind: 'play'; session: Session }
  | {
      kind: 'results';
      board: CardId[];
      found: TernIds[];
      foundAtMs: (number | null)[];
      result: ResultData;
    };

/**
 * `receivedAt` is the local clock when `init` arrived, so a resumed timer can keep ticking.
 * `kept` is the result this device holds from finishing this puzzle logged out: a visitor who is
 * still logged out sees it again in place of the ready screen.
 */
export const initialScreen = (
  init: InitResponse,
  receivedAt: number,
  kept: LoggedOutResult | null = null
): Screen => {
  const { attempt } = init;
  if (init.username === null && kept !== null) {
    return {
      kind: 'results',
      board: kept.board,
      found: kept.terns,
      foundAtMs: kept.foundAtMs,
      result: resultFromLocalTime(kept.timeMs, kept.hints),
    };
  }
  if (attempt.status === 'in_progress') {
    return {
      kind: 'play',
      session: {
        board: attempt.board,
        found: attempt.found,
        foundAtMs: attempt.foundAtMs,
        timer: timerFromServer(
          attempt.startedAt,
          attempt.serverNow,
          receivedAt,
          hintPenaltyMs(attempt.hints)
        ),
        hints: attempt.hints,
        hint: attempt.hint,
      },
    };
  }
  const result = resultFromInit(init);
  if (attempt.status === 'completed' && result !== null) {
    return {
      kind: 'results',
      board: attempt.board,
      found: attempt.found,
      foundAtMs: attempt.foundAtMs,
      result,
    };
  }
  return { kind: 'ready' };
};

/**
 * Applies a newer `init` to the screen being shown. A player who has not started, or who is
 * mid-game while the server says the puzzle is already finished (for example on another device),
 * moves to what the server says; every other screen is kept so a refresh never disturbs play.
 */
export const reconcileScreen = (
  screen: Screen,
  init: InitResponse,
  receivedAt: number
): Screen => {
  if (screen.kind === 'ready') return initialScreen(init, receivedAt);
  if (screen.kind === 'play' && init.attempt.status === 'completed') {
    return initialScreen(init, receivedAt);
  }
  return screen;
};
