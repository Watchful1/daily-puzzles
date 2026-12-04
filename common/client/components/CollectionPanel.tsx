import type { ComponentType } from 'react';
import type { CollectionState } from '../hooks/useCollection.ts';
import { useElementSize } from '../hooks/useElementSize.ts';
import type { CollectedPuzzle, CollectionProps } from '../kit.ts';
import { Button } from './Button.tsx';

type CollectionPanelProps = {
  load: CollectionState;
  onRetry: () => void;
  /** The date of the puzzle on screen, which the look may mark. */
  today: string;
  /** Opens another puzzle's post. */
  onOpen: (puzzle: CollectedPuzzle) => void;
  /** Asks for the results of the puzzles of these dates to be loaded. */
  onNeed: (dates: readonly string[]) => void;
  /** How the look draws the collection. */
  View: ComponentType<CollectionProps>;
};

/**
 * The player's collection of puzzles, drawn by the look in the whole panel. It never scrolls:
 * the look fits what it can into the measured space.
 */
export const CollectionPanel = ({
  load,
  onRetry,
  today,
  onOpen,
  onNeed,
  View,
}: CollectionPanelProps) => {
  const [setArea, area] = useElementSize();
  let body = null;
  if (load.status === 'loading') {
    body = <p className="p-3 text-muted">Loading…</p>;
  } else if (load.status === 'error') {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2 p-3">
        <p className="text-sm text-muted">{load.message}</p>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    );
  } else if (area.width > 0 && area.height > 0) {
    body = (
      <View
        puzzles={load.puzzles}
        today={today}
        onOpen={onOpen}
        onNeed={onNeed}
        width={area.width}
        height={area.height}
      />
    );
  }
  return (
    <div ref={setArea} className="h-full">
      {body}
    </div>
  );
};
