import { useSyncExternalStore } from 'react';
import { saveTimerChoice } from '../api.ts';
import {
  isTimerHidden,
  setTimerHidden,
  subscribeTimerHidden,
} from '../timerChoice.ts';

/** Whether the player has hidden the timer; follows the choice wherever it is made. */
export const useTimerHidden = (): boolean =>
  useSyncExternalStore(subscribeTimerHidden, isTimerHidden, () => false);

/** Hides or shows the timer, on this device and, for a logged-in player, on the server. */
export const chooseTimerHidden = (hidden: boolean): void => {
  setTimerHidden(hidden);
  // The server refuses a logged-out visitor; the device still remembers.
  saveTimerChoice(hidden).catch(() => undefined);
};
