import { useEffect, useState } from 'react';
import { stopFinishSound } from '../sound.ts';

/**
 * True once the play area has had `ms` to show the finished puzzle, so the results can take its
 * place. A tap or a key ends the wait early and cuts the finish sound short. There is no wait
 * for a board that was already finished when it appeared, for a look with nothing to show
 * (`ms` of 0), or for a player who asks the system for less motion.
 */
export const useFinishShown = (finished: boolean, ms: number): boolean => {
  const [shown, setShown] = useState(finished || ms <= 0);
  useEffect(() => {
    if (!finished || shown) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timeout = setTimeout(() => setShown(true), still ? 0 : ms);
    const skip = () => {
      stopFinishSound();
      setShown(true);
    };
    window.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', skip);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', skip);
    };
  }, [finished, shown, ms]);
  return shown;
};
