import type { CardId } from '../../../../common/shared/api.ts';
import { cardFromId } from '../../../../common/shared/cards.ts';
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
};

/** The twelve cards as real buttons, at a size the caller has already worked out. */
export const BoardGrid = ({
  state,
  cols,
  cardWidth,
  cardHeight,
  onTap,
}: BoardGridProps) => {
  const { palette } = usePalette();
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
        const selected = state.selected.includes(id);
        return (
          <button
            key={id}
            type="button"
            className="card-btn"
            aria-label={describeCard(cardFromId(id), palette)}
            aria-pressed={selected}
            data-selected={selected}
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
