import { useSyncExternalStore } from 'react';
import { isMuted, subscribeMuted } from '../sound.ts';

/** Whether the player has turned the sounds off; follows the choice wherever it is made. */
export const useMuted = (): boolean =>
  useSyncExternalStore(subscribeMuted, isMuted, () => false);
