// Timing for the "all six found, waiting for the server to confirm" state.

/** Consecutive failed polls after which the connection is reported as lost. */
export const CONFIRM_LOST_AFTER = 3;

const BASE_MS = 3000;
const CAP_MS = 15000;

/** The wait after the n-th completed poll (n from 0): 3 s, 6 s, 12 s, then 15 s. */
export const confirmDelayMs = (completedPolls: number): number =>
  Math.min(BASE_MS * 2 ** Math.max(0, completedPolls), CAP_MS);

export const isConnectionLost = (consecutiveFailures: number): boolean =>
  consecutiveFailures >= CONFIRM_LOST_AFTER;
