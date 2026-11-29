import { TERNS_PER_BOARD, cardFromId, ternKey } from '../../shared/cards.ts';
import type { TernIds } from '../../shared/api.ts';
import { upperFirst } from '../../shared/apps.ts';
import { useApp } from '../hooks/useApp.ts';
import { useLook } from '../hooks/useLook.ts';
import { usePalette } from '../hooks/usePalette.ts';
import { MINI_GAP, MINI_GROUP_GAP } from '../logic/layout.ts';
import { describeItems } from '../logic/looks.ts';
import { ItemView } from './ItemView.tsx';

type FoundGridProps = {
  found: readonly TernIds[];
  /** How many terns sit side by side: one column of six, two columns of three, and so on. */
  columns: 1 | 2 | 3 | 6;
  cardWidth: number;
  cardHeight: number;
};

export const MiniCard = ({
  id,
  width,
  height,
}: {
  id: number;
  width: number;
  height: number;
}) => {
  const { look } = useLook();
  return (
    <div
      className={`overflow-hidden border border-line ${look.round ? 'rounded-full' : 'rounded-[3px]'}`}
      style={{ width, height }}
    >
      <ItemView
        card={cardFromId(id)}
        decorative
        className="block h-full w-full"
      />
    </div>
  );
};

/** Six terns of three mini items each: the terns found so far, then empty slots. */
export const FoundGrid = ({
  found,
  columns,
  cardWidth,
  cardHeight,
}: FoundGridProps) => {
  const app = useApp();
  const single = columns === 1;
  const { look } = useLook();
  const { palette } = usePalette();
  const slots = Array.from({ length: TERNS_PER_BOARD }, (_, i) => found[i]);

  return (
    <ol
      aria-label={`${upperFirst(app.matches)} found`}
      className="grid shrink-0"
      style={{
        gridTemplateColumns: single ? '1fr' : `repeat(${columns}, auto)`,
        gap: single ? MINI_GAP : `${MINI_GAP}px ${MINI_GROUP_GAP}px`,
        gridAutoFlow: single ? 'row' : 'column',
        gridTemplateRows: single
          ? undefined
          : `repeat(${TERNS_PER_BOARD / columns}, auto)`,
      }}
    >
      {slots.map((tern, i) => (
        <li
          key={tern ? ternKey(tern) : `empty-${i}`}
          className={`flex ${tern ? 'slot-in' : ''}`}
          style={{ gap: MINI_GAP }}
          aria-label={
            tern
              ? `${upperFirst(app.match)} ${i + 1}: ${describeItems(look, tern.map(cardFromId), palette)}`
              : `${upperFirst(app.match)} ${i + 1}: not found yet`
          }
        >
          {tern
            ? tern.map((id) => (
                <MiniCard
                  key={id}
                  id={id}
                  width={cardWidth}
                  height={cardHeight}
                />
              ))
            : [0, 1, 2].map((n) => (
                <div
                  key={n}
                  className={`border border-dashed border-slot ${look.round ? 'rounded-full' : 'rounded-[3px]'}`}
                  style={{ width: cardWidth, height: cardHeight }}
                />
              ))}
        </li>
      ))}
    </ol>
  );
};
