import { useSyncExternalStore } from 'react';
import { isTimerHidden, subscribeTimerHidden } from '../timerChoice.ts';

/** Whether the player has hidden the timer; follows the choice wherever it is made. */
export const useTimerHidden = (): boolean =>
  useSyncExternalStore(subscribeTimerHidden, isTimerHidden, () => false);
