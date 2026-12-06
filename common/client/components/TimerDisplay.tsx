import { useEffect, useState } from 'react';
import { formatTime } from '../../shared/format.ts';
import { saveTimerChoice } from '../api.ts';
import { monotonicNow } from '../clock.ts';
import { useTimerHidden } from '../hooks/useTimerHidden.ts';
import type { Timer } from '../logic/timer.ts';
import { elapsedMs, isRunning } from '../logic/timer.ts';
import { setTimerHidden } from '../timerChoice.ts';

type TimerDisplayProps = { timer: Timer; className?: string };

/**
 * The elapsed time, ticking ten times a second while the timer runs. It is a button: a tap hides
 * the time, for a player who would rather not watch it, and another tap shows it again. The time
 * is measured and ranked either way. The choice is remembered on the device and, for a logged-in
 * player, on the server, so it follows them to their other devices.
 */
export const TimerDisplay = ({ timer, className = '' }: TimerDisplayProps) => {
  const [now, setNow] = useState(monotonicNow);
  const running = isRunning(timer);
  const hidden = useTimerHidden();

  useEffect(() => {
    if (!running || hidden) return;
    const id = setInterval(() => setNow(monotonicNow()), 100);
    return () => clearInterval(id);
  }, [running, hidden]);

  return (
    <span className={`tabular-nums ${className}`}>
      <button
        type="button"
        className="cursor-pointer"
        aria-pressed={hidden}
        aria-label={hidden ? 'Timer hidden. Show the timer' : 'Hide the timer'}
        title={
          hidden ? 'Show the timer' : 'Hide the timer. Your time still counts.'
        }
        onClick={() => {
          setNow(monotonicNow());
          setTimerHidden(!hidden);
          // The server refuses a logged-out visitor; the device still remembers.
          saveTimerChoice(!hidden).catch(() => undefined);
        }}
      >
        {hidden ? (
          <span aria-hidden="true" className="text-muted">
            –:––.–
          </span>
        ) : (
          <span role="timer">{formatTime(elapsedMs(timer, now))}</span>
        )}
      </button>
    </span>
  );
};
