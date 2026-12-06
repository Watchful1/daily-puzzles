import { useEffect, useState } from 'react';
import { formatTime } from '../../shared/format.ts';
import { monotonicNow } from '../clock.ts';
import { chooseTimerHidden, useTimerHidden } from '../hooks/useTimerHidden.ts';
import type { Timer } from '../logic/timer.ts';
import { elapsedMs, isRunning } from '../logic/timer.ts';

type TimerDisplayProps = { timer: Timer; className?: string };

/** An eye, or a crossed-out eye, sized by the text it sits beside. */
export const EyeIcon = ({ crossed }: { crossed: boolean }) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    className="h-[0.6em] w-[0.6em] shrink-0 text-muted"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M1.2 8S3.7 3.6 8 3.6 14.8 8 14.8 8 12.3 12.4 8 12.4 1.2 8 1.2 8Z" />
    <circle cx="8" cy="8" r="2" />
    {crossed && <path d="M2.5 13.5 13.5 2.5" />}
  </svg>
);

/**
 * The elapsed time, ticking ten times a second while the timer runs. It is a button: a tap hides
 * the time, for a player who would rather not watch it, and another tap shows it again. A small
 * eye beside the time says so, and is crossed out while the time is hidden. The time is measured
 * and ranked either way. The choice is remembered on the device and, for a logged-in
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
        className="inline-flex cursor-pointer items-center gap-[0.2em]"
        aria-pressed={hidden}
        aria-label={hidden ? 'Timer hidden. Show the timer' : 'Hide the timer'}
        title={
          hidden ? 'Show the timer' : 'Hide the timer. Your time still counts.'
        }
        onClick={() => {
          setNow(monotonicNow());
          chooseTimerHidden(!hidden);
        }}
      >
        {hidden ? (
          <span aria-hidden="true" className="text-muted">
            –:––.–
          </span>
        ) : (
          <span role="timer">{formatTime(elapsedMs(timer, now))}</span>
        )}
        <EyeIcon crossed={hidden} />
      </button>
    </span>
  );
};
