import { useId } from 'react';
import type { Card } from '../../../../common/shared/cards.ts';
import { describeCard } from '../../../../common/client/logic/cardText.ts';
import {
  FACE_RADIUS,
  SYMBOL_SCALE,
  SYMBOL_STROKE,
  symbolCentres,
} from './wheel.ts';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';
import { SymbolShape } from './CardView.tsx';

/** Height and spacing of the stripes of a striped symbol, in view-box units. */
const STRIPE_PERIOD = 7;
const STRIPE_THICKNESS = 3;

type NodeViewProps = {
  card: Card;
  className?: string;
  /** Hide from assistive tech, for nodes that sit inside a labelled button or list. */
  decorative?: boolean;
};

/**
 * One node face as an SVG on a 100 x 100 view box centred on 0,0: a light square (the frame
 * around it clips it to a circle) with the card's symbols on it. Scales to any size.
 */
export const NodeView = ({
  card,
  className,
  decorative = false,
}: NodeViewProps) => {
  const patternId = `stripes-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const { palette } = usePalette();
  const colour = palette.hex[card.colour];
  const fill =
    card.fill === 0 ? colour : card.fill === 1 ? 'none' : `url(#${patternId})`;

  return (
    <svg
      viewBox={`${-FACE_RADIUS} ${-FACE_RADIUS} ${2 * FACE_RADIUS} ${2 * FACE_RADIUS}`}
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : describeCard(card, palette)}
    >
      {card.fill === 2 && (
        <defs>
          <pattern
            id={patternId}
            width={STRIPE_PERIOD}
            height={STRIPE_PERIOD}
            patternUnits="userSpaceOnUse"
            patternTransform={`scale(${1 / SYMBOL_SCALE})`}
          >
            <rect
              width={STRIPE_PERIOD}
              height={STRIPE_THICKNESS}
              fill={colour}
            />
          </pattern>
        </defs>
      )}
      <rect
        x={-FACE_RADIUS}
        y={-FACE_RADIUS}
        width={2 * FACE_RADIUS}
        height={2 * FACE_RADIUS}
        fill="#fffdf8"
      />
      {symbolCentres(card.count).map((x) => (
        <g
          key={x}
          transform={`translate(${x} 0) scale(${SYMBOL_SCALE})`}
          fill={fill}
          stroke={colour}
          strokeWidth={SYMBOL_STROKE / SYMBOL_SCALE}
          strokeLinejoin="round"
        >
          <SymbolShape shape={card.shape} />
        </g>
      ))}
    </svg>
  );
};
