import type { CardId } from '../../../../common/shared/api.ts';
import { cardFromId } from '../../../../common/shared/cards.ts';
import { hintedCards } from '../../../../common/shared/hints.ts';
import { describeCard } from '../../../../common/client/logic/cardText.ts';
import type { GameState } from '../../../../common/client/logic/gameState.ts';
import { BOARD_GAP } from '../../../../common/client/logic/layout.ts';
import { CardView } from './CardView.tsx';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';

type BoardGridProps = {
  state: GameState;
  cols: number;
  cardWidth: number;
  cardHeight: number;
  onTap: (card: CardId) => void;
  /** Cards that are not out yet: their places in the grid are left empty. */
  hidden?: readonly CardId[] | undefined;
  /** Cards drawn dimmed. */
  dimmed?: readonly CardId[] | undefined;
  /** Items to draw blinking, because the walkthrough's coach is pointing at them. */
  pulsing?: readonly CardId[] | undefined;
};

/** The twelve cards as real buttons, at a size the caller has already worked out. */
export const BoardGrid = ({
  state,
  cols,
  cardWidth,
  cardHeight,
  onTap,
  hidden,
  dimmed,
  pulsing,
}: BoardGridProps) => {
  const { palette } = usePalette();
  const hintedIds = hintedCards(state.hint, state.found);
  return (
    <div
      role="group"
      aria-label="Cards"
      className="grid shrink-0"
      style={{
        gridTemplateColumns: `repeat(${cols}, ${cardWidth}px)`,
        gridAutoRows: `${cardHeight}px`,
        gap: BOARD_GAP,
      }}
    >
      {state.board.map((id) => {
        if (hidden?.includes(id)) return <div key={id} />;
        const selected = state.selected.includes(id);
        const hinted = hintedIds.includes(id);
        return (
          <button
            key={id}
            type="button"
            className={`card-btn ${hidden === undefined ? '' : 'dealt-in'}`}
            aria-label={`${describeCard(cardFromId(id), palette)}${hinted ? ', hinted' : ''}`}
            aria-pressed={selected}
            data-selected={selected}
            data-hint={hinted}
            data-dim={dimmed?.includes(id) ?? false}
            data-pulse={pulsing?.includes(id) ?? false}
            data-flash={state.flash?.includes(id) ?? false}
            data-shake={state.shaking?.includes(id) ?? false}
            data-repeat={state.noticeTern?.includes(id) ?? false}
            onClick={() => onTap(id)}
          >
            <CardView card={cardFromId(id)} decorative />
          </button>
        );
      })}
    </div>
  );
};
