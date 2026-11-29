import { useEffect, useState } from 'react';
import { monotonicNow } from '../clock.ts';

/**
 * The local monotonic clock, re-read every `intervalMs` and whenever the view becomes visible
 * again, so a countdown shown from it stays right after the post was in the background.
 */
export const useNow = (intervalMs: number): number => {
  const [now, setNow] = useState(monotonicNow);
  useEffect(() => {
    const update = () => setNow(monotonicNow());
    const id = setInterval(update, intervalMs);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', update);
    };
  }, [intervalMs]);
  return now;
};
