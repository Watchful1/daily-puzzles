import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardId, Hint, TernIds } from '../../shared/api.ts';
import { HINT_PENALTY_MS, nextHint } from '../../shared/hints.ts';
import {
  getInit,
  isInternalError,
  isRetryableError,
  sendGuesses,
  takeHint as requestHint,
} from '../api.ts';
import { monotonicNow } from '../clock.ts';
import type { FoundList, GameAction, GameState } from '../logic/gameState.ts';
import { SHAKE_MS, initialGameState, step } from '../logic/gameState.ts';
import type { GuessQueue, QueueStatus } from '../logic/guessQueue.ts';
import { createGuessQueue } from '../logic/guessQueue.ts';
import { addConfirmed, decideRefresh } from '../logic/refresh.ts';
import type { RankedOutcome, ResultData } from '../logic/result.ts';
import { resultFromCompletion, resultFromLocalTime } from '../logic/result.ts';
import type { Timer } from '../logic/timer.ts';
import {
  addPenalty,
  elapsedMs,
  resumeTimer,
  stopTimer,
} from '../logic/timer.ts';
import { lookKitById, useKit } from '../kit.ts';
import type { SoundName } from '../sound.ts';
import { playSound } from '../sound.ts';
import { reportJourneyEvent } from '../telemetry.ts';
import { useConfirmation } from './useConfirmation.ts';
import { useLook } from './useLook.ts';

const FLASH_MS = 800;
const NOTICE_MS = 1600;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** The server's recorded completion, with the six terns it recorded and their split times. */
type Outcome = {
  completion: RankedOutcome;
  found: TernIds[];
  foundAtMs: (number | null)[];
};

export type UseGameOptions = {
  board: readonly CardId[];
  found: readonly TernIds[];
  /** The split time of each tern in `found`, or null if unknown. */
  foundAtMs: readonly (number | null)[];
  /** The attempt's clock, with the penalties of the hints already taken on it. */
  timer: Timer;
  /** How many hints the attempt has already taken, and the one showing. None when left out. */
  hints?: number;
  hint?: Hint | null;
  /** Ranked games send each tern to the server. Others (practice, logged-out) stay local. */
  ranked: boolean;
};

/** Whether a hint can be asked for, and what became of the last request. */
export type HintStatus =
  /** A hint can be taken. */
  | 'ready'
  /** A request is on its way to the server. */
  | 'busy'
  /** The last request failed; another can be made. */
  | 'failed'
  /** Nothing more to give: the tern being hinted has all its hints, or the game is over. */
  | 'none';

export type GameHandle = {
  state: GameState;
  timer: Timer;
  queueStatus: QueueStatus;
  tap: (card: CardId) => void;
  /** How many hints have been taken. Each has added HINT_PENALTY_MS to the timer. */
  hints: number;
  hintStatus: HintStatus;
  /** Takes a hint: marks one more item and adds the penalty to the timer. */
  takeHint: () => void;
  /** Marks these items of a match, or none, at no cost (the walkthrough's guidance). */
  showHint: (hint: Hint | null) => void;
  /** Set once the attempt is over: the server's ranked result, or the local time if unranked. */
  result: ResultData | null;
  /** The terns to show on the results screen: the server's list once it has recorded the win. */
  terns: TernIds[];
  /** The split time of each tern in `terns`: the server's for a ranked game, else local readings. */
  foundAtMs: (number | null)[];
  /** True when a finished ranked game cannot reach the server to confirm its time. */
  confirmLost: boolean;
  /** Asks the server about a finished game straight away. */
  retryNow: () => void;
  /** Starts sending terns again after the queue gave up on repeated server errors. */
  restartQueue: () => void;
};

/** The sound a tap makes, from what it changed; null when it changed nothing to hear. */
const tapSound = (previous: GameState, next: GameState): SoundName | null => {
  if (next.finished && !previous.finished) return 'finish';
  if (next.found.length > previous.found.length) return 'found';
  if (next.shaking !== null && previous.shaking === null) return 'wrong';
  if (next.notice !== null && next.seq !== previous.seq) return 'repeat';
  if (next.selected.length > previous.selected.length) return 'tap';
  if (next.selected.length < previous.selected.length) return 'untap';
  return null;
};

export const useGame = (options: UseGameOptions): GameHandle => {
  const { board, found, foundAtMs, ranked } = options;
  const { look } = useLook();
  const { sewnSounds = false } = lookKitById(useKit(), look.id);
  const [state, setState] = useState(() =>
    initialGameState(board, found, foundAtMs, options.hint ?? null)
  );
  const [hints, setHints] = useState(options.hints ?? 0);
  const hintsRef = useRef(hints);
  const [hintRequest, setHintRequest] = useState<'idle' | 'busy' | 'failed'>(
    'idle'
  );
  const hintBusyRef = useRef(false);
  const [timer, setTimer] = useState(options.timer);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [queueStatus, setQueueStatus] = useState<QueueStatus>('idle');
  const stateRef = useRef(state);
  const timerRef = useRef(timer);
  const queueRef = useRef<GuessQueue | null>(null);
  /** How many guess responses have been applied; a refresh that started earlier is stale. */
  const appliedRef = useRef(0);
  /** Every tern a guess response has confirmed, with its split time. */
  const confirmedRef = useRef<FoundList>({ found: [], foundAtMs: [] });

  // A board that arrives already finished has a frozen timer from the start.
  const startedFinished = useRef(state.finished);
  useEffect(() => {
    if (startedFinished.current && timerRef.current.stoppedAt === null) {
      const stopped = stopTimer(timerRef.current, monotonicNow());
      timerRef.current = stopped;
      setTimer(stopped);
    }
  }, []);

  // `now` is the local clock reading the action happened at, so the timer stops at exactly the
  // reading recorded for the last tern.
  const apply = useCallback(
    (action: GameAction, now: number = monotonicNow()) => {
      const previous = stateRef.current;
      const { state: next, effect } = step(previous, action);
      if (next === previous) return;
      stateRef.current = next;
      setState(next);
      if (next.finished !== previous.finished) {
        const updated = next.finished
          ? stopTimer(timerRef.current, now)
          : resumeTimer(timerRef.current);
        timerRef.current = updated;
        setTimer(updated);
      }
      if (effect && ranked) queueRef.current?.push(effect.tern, effect.atMs);
      if (action.type === 'tap') {
        const sound = tapSound(previous, next);
        if (sound !== null) playSound(sound, sewnSounds);
      }
      if (ranked && action.type === 'tap') {
        if (next.found.length > previous.found.length) {
          reportJourneyEvent({ type: 'tern_found', found: next.found.length });
        } else if (next.shaking !== null && previous.shaking === null) {
          reportJourneyEvent({ type: 'wrong_guess' });
        }
      }
    },
    [ranked, sewnSounds]
  );

  // Adopts a count of hints and the hint showing. Hints the timer has not counted yet (taken
  // just now, or on another device) add their penalty to it.
  const adoptHints = useCallback(
    (count: number, hint: Hint | null) => {
      const added = count - hintsRef.current;
      if (added > 0) {
        hintsRef.current = count;
        setHints(count);
        const updated = addPenalty(timerRef.current, added * HINT_PENALTY_MS);
        timerRef.current = updated;
        setTimer(updated);
      }
      if (added >= 0) apply({ type: 'hint', hint });
    },
    [apply]
  );

  // Asks the server what it has recorded and adopts it. Resolves false if the server could not
  // be reached.
  const refreshFromServer = useCallback(async (): Promise<boolean> => {
    const appliedAtStart = appliedRef.current;
    let init;
    try {
      init = await getInit();
    } catch {
      return false;
    }
    const { attempt } = init;
    if (attempt.status === 'completed') {
      // A recorded completion never goes away, so it is adopted even if a guess response landed
      // while the request was in flight.
      setOutcome({
        completion: {
          timeMs: attempt.timeMs,
          rank: attempt.rank,
          totalPlayers: init.totalPlayers,
          hints: attempt.hints,
          percentile: attempt.percentile,
          newBest: attempt.newBest,
          stats: init.stats,
        },
        found: attempt.found,
        foundAtMs: attempt.foundAtMs,
      });
      apply({
        type: 'sync',
        server: attempt,
        pending: queueRef.current?.pending() ?? [],
      });
      return true;
    }
    const decision = decideRefresh({
      appliedAtStart,
      appliedNow: appliedRef.current,
      refresh:
        attempt.status === 'in_progress'
          ? attempt
          : { found: [], foundAtMs: [] },
      confirmed: confirmedRef.current,
    });
    if (decision.kind === 'apply') {
      apply({
        type: 'sync',
        server: decision.server,
        pending: queueRef.current?.pending() ?? [],
      });
    }
    if (attempt.status === 'in_progress' && attempt.hints > hintsRef.current) {
      adoptHints(attempt.hints, attempt.hint);
    }
    return true;
  }, [apply, adoptHints]);

  useEffect(() => {
    if (!ranked) return;
    const queue = createGuessQueue({
      send: sendGuesses,
      isRetryable: isRetryableError,
      isInternal: isInternalError,
      sleep,
      onStatus: setQueueStatus,
      onResponse: (response) => {
        appliedRef.current += 1;
        confirmedRef.current = addConfirmed(confirmedRef.current, response);
        apply({
          type: 'sync',
          server: response,
          pending: queue.pending(),
        });
        if (response.completed) {
          setOutcome({
            completion: response.completed,
            found: response.found,
            foundAtMs: response.foundAtMs,
          });
        }
      },
      onDropped: () => {
        void refreshFromServer();
      },
    });
    queueRef.current = queue;
    return () => {
      queue.stop();
      queueRef.current = null;
    };
  }, [ranked, apply, refreshFromServer]);

  // The server's recorded completion ends the journey.
  const completedMs = outcome?.completion.timeMs;
  useEffect(() => {
    if (ranked && completedMs !== undefined) {
      reportJourneyEvent({ type: 'completed', timeMs: completedMs });
    }
  }, [ranked, completedMs]);

  // A finished ranked attempt with nothing left to send should have a result by now: ask the
  // server straight away, then keep asking with growing waits.
  const awaitingConfirmation =
    ranked && state.finished && outcome === null && queueStatus === 'idle';
  const confirmation = useConfirmation(awaitingConfirmation, refreshFromServer);

  useEffect(() => {
    if (state.shaking === null) return;
    const id = setTimeout(() => apply({ type: 'shakeDone' }), SHAKE_MS);
    return () => clearTimeout(id);
  }, [state.shaking, state.seq, apply]);

  useEffect(() => {
    if (state.flash === null) return;
    const id = setTimeout(() => apply({ type: 'flashDone' }), FLASH_MS);
    return () => clearTimeout(id);
  }, [state.flash, state.seq, apply]);

  useEffect(() => {
    if (state.notice === null) return;
    const id = setTimeout(() => apply({ type: 'noticeDone' }), NOTICE_MS);
    return () => clearTimeout(id);
  }, [state.notice, state.seq, apply]);

  const restartQueue = useCallback(() => {
    queueRef.current?.restart();
  }, []);

  // The stopwatch reading is taken from the same clock reading that stops the timer.
  const tap = useCallback(
    (card: CardId) => {
      const now = monotonicNow();
      const atMs = Math.floor(elapsedMs(timerRef.current, now));
      apply({ type: 'tap', card, atMs }, now);
    },
    [apply]
  );

  // A ranked hint is the server's to give, so that its penalty is on the ranked time; an
  // unranked one is worked out here by the same rule.
  const takeHint = useCallback(() => {
    const current = stateRef.current;
    if (current.finished || hintBusyRef.current) return;
    if (nextHint(current.board, current.found, current.hint) === null) return;
    if (!ranked) {
      adoptHints(
        hintsRef.current + 1,
        nextHint(current.board, current.found, current.hint)
      );
      return;
    }
    hintBusyRef.current = true;
    setHintRequest('busy');
    requestHint(current.found, hintsRef.current)
      .then((response) => {
        adoptHints(response.hints, response.hint);
        setHintRequest('idle');
      })
      .catch(() => {
        setHintRequest('failed');
      })
      .finally(() => {
        hintBusyRef.current = false;
      });
  }, [ranked, adoptHints]);

  const showHint = useCallback(
    (hint: Hint | null) => apply({ type: 'hint', hint }),
    [apply]
  );

  let hintStatus: HintStatus = hintRequest === 'idle' ? 'ready' : hintRequest;
  if (
    state.finished ||
    nextHint(state.board, state.found, state.hint) === null
  ) {
    hintStatus = 'none';
  }

  let result: ResultData | null = null;
  if (ranked) {
    if (outcome) result = resultFromCompletion(outcome.completion);
  } else if (state.finished) {
    result = resultFromLocalTime(elapsedMs(timer, 0), hints);
  }

  return {
    state,
    timer,
    queueStatus,
    tap,
    hints,
    hintStatus,
    takeHint,
    showHint,
    result,
    terns: ranked && outcome ? outcome.found : state.found,
    foundAtMs: ranked && outcome ? outcome.foundAtMs : state.foundAtMs,
    confirmLost: confirmation.lost,
    retryNow: confirmation.retryNow,
    restartQueue,
  };
};
