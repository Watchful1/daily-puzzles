import { useId } from 'react';
import type { Card, Trit } from '../../../../common/shared/cards.ts';
import { describeCard } from '../../../../common/client/logic/cardText.ts';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';

// Symbols are drawn about 24 x 50 and centred on 0,0, then scaled up and spread along the card.
const SCALE = 1.45;
const GAP = 42;

export const SymbolShape = ({ shape }: { shape: Trit }) => {
  if (shape === 0) {
    return <rect x="-9" y="-25" width="18" height="50" rx="1.5" />;
  }
  if (shape === 1) {
    return <path d="M-2-25H11L3-5H12L-7 25-3 4H-12z" />;
  }
  return <path d="M0-25 11-13V13L0 25-11 13V-13z" />;
};

type CardViewProps = {
  card: Card;
  className?: string;
  /** Hide from assistive tech, for cards that sit inside a labelled button or list. */
  decorative?: boolean;
};

/** One card face as an SVG on a 150 x 100 viewBox. Scales to any size. */
export const CardView = ({
  card,
  className,
  decorative = false,
}: CardViewProps) => {
  const patternId = `stripes-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const { palette } = usePalette();
  const colour = palette.hex[card.colour];
  const fill =
    card.fill === 0 ? colour : card.fill === 1 ? 'none' : `url(#${patternId})`;

  const symbols = [];
  for (let i = 0; i <= card.count; i++) {
    const x = 75 + (i - card.count / 2) * GAP;
    symbols.push(
      <g
        key={i}
        transform={`translate(${x} 50) scale(${SCALE})`}
        fill={fill}
        stroke={colour}
        strokeWidth={3 / SCALE}
        strokeLinejoin="round"
      >
        <SymbolShape shape={card.shape} />
      </g>
    );
  }

  return (
    <svg
      viewBox="0 0 150 100"
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : describeCard(card, palette)}
    >
      {card.fill === 2 && (
        <defs>
          <pattern
            id={patternId}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform={`scale(${1 / SCALE})`}
          >
            <rect width="5" height="2" fill={colour} />
          </pattern>
        </defs>
      )}
      <rect width="150" height="100" fill="#fffdf8" />
      {symbols}
    </svg>
  );
};
