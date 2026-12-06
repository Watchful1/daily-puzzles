import { useEffect, useRef, useState } from 'react';
import { HINT_PENALTY_MS } from '../../shared/hints.ts';
import { useApp } from '../hooks/useApp.ts';
import type { HintStatus } from '../hooks/useGame.ts';
import { useLook } from '../hooks/useLook.ts';
import { Button } from './Button.tsx';

/** How long a player goes without finding a match before the hint is offered to them. */
export const HINT_NUDGE_MS = 5 * 60 * 1000;

export type HintControl = {
  status: HintStatus;
  /** How many items the hint on the board marks now: 0, 1 or 2. */
  marked: number;
  /** Changes whenever the player finds a match or takes a hint, which restarts the wait. */
  progress: number;
  onTake: () => void;
};

const PENALTY = `+${HINT_PENALTY_MS / 1000}s`;

/**
 * The Hint button of the playing screen and the small panel it opens, which says what a hint
 * costs before the player takes one. The panel sits under the header (its nearest positioned
 * ancestor) and does not stop play. After HINT_NUDGE_MS without a match found or a hint taken
 * the panel opens by itself and the button pulses.
 */
export const HintButton = ({
  status,
  marked,
  progress,
  onTake,
}: HintControl) => {
  const app = useApp();
  const { look } = useLook();
  const [open, setOpen] = useState(false);
  const [nudged, setNudged] = useState(false);
  const buttonRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Progress closes the panel and starts the wait again.
  const [seen, setSeen] = useState(progress);
  if (seen !== progress) {
    setSeen(progress);
    setOpen(false);
    setNudged(false);
  }
  const canTake = status !== 'none';
  useEffect(() => {
    if (!canTake) return;
    const id = setTimeout(() => {
      setNudged(true);
      setOpen(true);
    }, HINT_NUDGE_MS);
    return () => clearTimeout(id);
  }, [progress, canTake]);

  // Escape, or a press anywhere outside the panel and its button, closes the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPress = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !panelRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);

  let text: string;
  if (status === 'none') {
    text = `Both hints for this ${app.match} are showing: one more ${look.noun} completes it.`;
  } else if (marked === 0) {
    text = `A hint marks one ${look.noun} of a ${app.match} you haven't found. It adds ${HINT_PENALTY_MS / 1000} seconds to your time.`;
  } else {
    text = `Another hint marks a second ${look.noun} of the same ${app.match}. It adds another ${HINT_PENALTY_MS / 1000} seconds.`;
  }

  return (
    <>
      <span ref={buttonRef} className="flex">
        <Button
          size="compact"
          className={nudged && !open ? 'hint-nudge' : ''}
          aria-expanded={open}
          aria-label={`Hint (${PENALTY})`}
          onClick={() => setOpen((was) => !was)}
        >
          Hint
        </Button>
      </span>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Hint"
          className="absolute top-full right-0 z-20 mt-1 flex w-72 max-w-full flex-col gap-2 rounded-lg border border-line bg-panel p-3 text-left shadow-lg"
        >
          <p className="text-sm font-bold">{nudged ? 'Stuck?' : 'Hint'}</p>
          <p className="text-sm">{text}</p>
          {status === 'failed' && (
            <p role="alert" className="text-sm font-semibold text-bad">
              The hint didn&apos;t arrive. Try again.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              size="compact"
              variant="text"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            {status !== 'none' && (
              <Button
                size="compact"
                variant="primary"
                disabled={status === 'busy'}
                onClick={onTake}
              >
                {status === 'busy' ? 'Getting it…' : `Show hint (${PENALTY})`}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
