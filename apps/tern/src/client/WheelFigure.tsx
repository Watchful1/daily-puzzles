import type { CardId, TernIds } from '../../../../common/shared/api.ts';
import { cardFromId } from '../../../../common/shared/cards.ts';
import { useLook } from '../../../../common/client/hooks/useLook.ts';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';
import { triangleTint, wheelGeometry, wheelPositions } from './wheel.ts';

/** Radius of the dot that stands for a node, in pixels. */
const DOT_RADIUS = 2.6;

type WheelFigureProps = {
  board: readonly CardId[];
  terns: readonly TernIds[];
  /** Side of the square the figure fills, in pixels. */
  size: number;
};

/**
 * The day's finished figure: the ring, the found terns as triangles and a small dot in the
 * colour of each node. It is a picture, so it is hidden from assistive tech; the terns are
 * listed elsewhere on the screen.
 */
export const WheelFigure = ({ board, terns, size }: WheelFigureProps) => {
  const { look } = useLook();
  const { palette } = usePalette();
  const { ringRadius } = wheelGeometry(size);
  const positions = wheelPositions(size, ringRadius);
  const colours = look.colourHex(palette);
  return (
    <svg
      aria-hidden="true"
      className="shrink-0"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={ringRadius}
        fill="none"
        stroke="var(--slot)"
        strokeOpacity={0.55}
        strokeWidth={1}
      />
      {terns.map((tern, index) => {
        const points = tern.flatMap((id) => {
          const point = positions[board.indexOf(id)];
          return point === undefined ? [] : [`${point.x},${point.y}`];
        });
        return (
          <polygon
            key={tern.join('-')}
            points={points.join(' ')}
            fill={triangleTint(index)}
            fillOpacity={0.06}
            stroke={triangleTint(index)}
            strokeOpacity={0.8}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        );
      })}
      {board.map((id, i) => {
        const point = positions[i];
        if (point === undefined) return null;
        return (
          <circle
            key={id}
            cx={point.x}
            cy={point.y}
            r={DOT_RADIUS}
            fill={colours[cardFromId(id).colour]}
          />
        );
      })}
    </svg>
  );
};
