// Elapsed-time maths for one attempt. Pure: the caller supplies the current local clock.

export type Timer = {
  /** Elapsed milliseconds at `startedAt`. */
  baseMs: number;
  /** Local clock reading that `baseMs` corresponds to. */
  startedAt: number;
  /** Local clock reading when the timer was frozen, or null while running. */
  stoppedAt: number | null;
};

export const startTimer = (baseMs: number, localNow: number): Timer => ({
  baseMs: Math.max(0, baseMs),
  startedAt: localNow,
  stoppedAt: null,
});

/**
 * Resumes from the server's clocks: elapsed at response time is serverNow - startedAt, plus
 * `penaltyMs`, the time the hints taken so far have added.
 */
export const timerFromServer = (
  serverStartedAt: number,
  serverNow: number,
  localNow: number,
  penaltyMs = 0
): Timer => startTimer(serverNow - serverStartedAt + penaltyMs, localNow);

/** The timer with `penaltyMs` more on it, running or stopped. */
export const addPenalty = (timer: Timer, penaltyMs: number): Timer => ({
  ...timer,
  baseMs: timer.baseMs + Math.max(0, penaltyMs),
});

export const elapsedMs = (timer: Timer, localNow: number): number =>
  timer.baseMs + Math.max(0, (timer.stoppedAt ?? localNow) - timer.startedAt);

export const isRunning = (timer: Timer): boolean => timer.stoppedAt === null;

export const stopTimer = (timer: Timer, localNow: number): Timer =>
  timer.stoppedAt === null ? { ...timer, stoppedAt: localNow } : timer;

/** Continues a stopped timer as if it had never stopped. */
export const resumeTimer = (timer: Timer): Timer => ({
  ...timer,
  stoppedAt: null,
});
