// The player's choice to play without seeing the timer. The time is still measured and ranked;
// only the running clock is kept off the screen.

export const TIMER_HIDDEN_KEY = 'tern.timerHidden';

const readHidden = (): boolean => {
  try {
    return localStorage.getItem(TIMER_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
};

let hidden: boolean | null = null;
const listeners = new Set<() => void>();

/** True when the player has hidden the timer on this device. */
export const isTimerHidden = (): boolean => {
  hidden ??= readHidden();
  return hidden;
};

/** Calls `listener` whenever the timer is hidden or shown. Returns the function that stops it. */
export const subscribeTimerHidden = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Hides or shows the timer and remembers the choice on this device. */
export const setTimerHidden = (value: boolean): void => {
  hidden = value;
  try {
    localStorage.setItem(TIMER_HIDDEN_KEY, value ? '1' : '0');
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
  for (const listener of listeners) listener();
};
