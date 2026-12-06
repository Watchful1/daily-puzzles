// The play areas and look-switch previews of the two Tern looks.
import type { Card } from '../../../../common/shared/cards.ts';
import { FoundGrid } from '../../../../common/client/components/FoundPanel.tsx';
import type { PlayAreaProps } from '../../../../common/client/kit.ts';
import {
  STACK_GAP,
  playLayout,
} from '../../../../common/client/logic/layout.ts';
import { BoardGrid } from './Board.tsx';
import { CardView } from './CardView.tsx';
import { WheelBoard } from './WheelBoard.tsx';
import { wheelLayout, wheelPositions } from './wheel.ts';

const AREA = 'flex min-h-0 min-w-0 flex-1 items-center justify-center';

/** The card grid with the found terns beside or under it. */
export const CardsPlayArea = ({
  state,
  onTap,
  hidden,
  dimmed,
  pulsing,
  width,
  height,
}: PlayAreaProps) => {
  const layout = playLayout(width, height);
  if (layout.cardWidth <= 0) return null;
  const beside = layout.panel === 'beside';
  return (
    <div
      className={`${AREA} ${beside ? 'flex-row' : 'flex-col'}`}
      style={{ gap: STACK_GAP }}
    >
      <BoardGrid
        state={state}
        cols={layout.cols}
        cardWidth={layout.cardWidth}
        cardHeight={layout.cardHeight}
        onTap={onTap}
        hidden={hidden}
        dimmed={dimmed}
        pulsing={pulsing}
      />
      <FoundGrid
        found={state.found}
        columns={beside ? 1 : 2}
        cardWidth={layout.miniWidth}
        cardHeight={layout.miniHeight}
      />
    </div>
  );
};

/** The wheel, with the found terns beside it where there is room. */
export const WheelPlayArea = ({
  state,
  timer,
  onTap,
  hidden,
  dimmed,
  pulsing,
  width,
  height,
}: PlayAreaProps) => {
  const layout = wheelLayout(width, height);
  return (
    <div
      className={`${AREA} ${layout.found !== null ? 'flex-row' : 'flex-col'}`}
      style={{ gap: STACK_GAP }}
    >
      <WheelBoard
        state={state}
        timer={timer}
        layout={layout}
        onTap={onTap}
        hidden={hidden}
        dimmed={dimmed}
        pulsing={pulsing}
      />
      {layout.found !== null && (
        <FoundGrid
          found={state.found}
          columns={1}
          cardWidth={layout.found.miniSize}
          cardHeight={layout.found.miniSize}
        />
      )}
    </div>
  );
};

const SAMPLE_CARD: Card = { shape: 1, colour: 1, count: 1, fill: 0 };

/** A tiny picture of the Cards look: one card. */
export const CardsPreview = ({ height }: { height: number }) => (
  <span
    className="overflow-hidden rounded-[3px] border border-line"
    style={{ width: height * 1.5, height }}
  >
    <CardView card={SAMPLE_CARD} decorative className="block h-full w-full" />
  </span>
);

/** Side of the Wheel preview's view box, its ring radius and its node radius. */
const WHEEL_PREVIEW = { size: 36, ring: 14, node: 3.4 };
/** The nodes the preview's triangle joins: three evenly spaced ones. */
const PREVIEW_TRIANGLE: readonly number[] = [0, 4, 8];

/** A tiny picture of the Wheel: twelve light nodes on a ring with one triangle inside. */
export const WheelPreview = ({ height }: { height: number }) => {
  const { size, ring, node } = WHEEL_PREVIEW;
  const positions = wheelPositions(size, ring);
  const triangle = PREVIEW_TRIANGLE.flatMap((i) => {
    const point = positions[i];
    return point === undefined ? [] : [`${point.x},${point.y}`];
  });
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={height}
      height={height}
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={ring}
        fill="none"
        stroke="var(--slot)"
        strokeWidth={0.8}
      />
      <polygon
        points={triangle.join(' ')}
        fill="var(--ink)"
        fillOpacity={0.08}
        stroke="var(--ink)"
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      {positions.map((point, i) => (
        <circle
          key={i}
          cx={point.x}
          cy={point.y}
          r={node}
          fill="#fffdf8"
          stroke="var(--slot)"
          strokeWidth={0.7}
        />
      ))}
    </svg>
  );
};
