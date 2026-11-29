// The local clock for measuring elapsed time. It does not jump when the system time changes, so
// it is only for display; the ranked time is the server's.

export const monotonicNow = (): number => performance.now();
