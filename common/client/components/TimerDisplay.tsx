import { useEffect, useState } from 'react';
import { formatTime } from '../../shared/format.ts';
import { monotonicNow } from '../clock.ts';
import type { Timer } from '../logic/timer.ts';
import { elapsedMs, isRunning } from '../logic/timer.ts';

type TimerDisplayProps = { timer: Timer; className?: string };

/** Shows the elapsed time, ticking ten times a second while the timer runs. */
export const TimerDisplay = ({ timer, className = '' }: TimerDisplayProps) => {
  const [now, setNow] = useState(monotonicNow);
  const running = isRunning(timer);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(monotonicNow()), 100);
    return () => clearInterval(id);
  }, [running]);

  return (
    <span className={`tabular-nums ${className}`} role="timer">
      {formatTime(elapsedMs(timer, now))}
    </span>
  );
};
