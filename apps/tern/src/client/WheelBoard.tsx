import type { CardId, TernIds } from '../../../../common/shared/api.ts';
import {
  TERNS_PER_BOARD,
  cardFromId,
  ternKey,
} from '../../../../common/shared/cards.ts';
import { hintedCards } from '../../../../common/shared/hints.ts';
import { useApp } from '../../../../common/client/hooks/useApp.ts';
import { useLook } from '../../../../common/client/hooks/useLook.ts';
import { usePalette } from '../../../../common/client/hooks/usePalette.ts';
import type { GameState } from '../../../../common/client/logic/gameState.ts';
import type { Timer } from '../../../../common/client/logic/timer.ts';
import type { Point, WheelLayout } from './wheel.ts';
import { triangleTint, wheelPositions } from './wheel.ts';
import { NodeView } from './NodeView.tsx';
import { TimerDisplay } from '../../../../common/client/components/TimerDisplay.tsx';

type Triple = readonly [Point, Point, Point];

const pointsOf = (points: readonly Point[]): string =>
  points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

type WheelBoardProps = {
  state: GameState;
  timer: Timer;
  layout: WheelLayout;
  onTap: (card: CardId) => void;
  /** Tokens that are not out yet: their places on the ring are left empty, and no timer shows. */
  hidden?: readonly CardId[] | undefined;
  /** Tokens drawn dimmed. */
  dimmed?: readonly CardId[] | undefined;
  /** Items to draw blinking, because the walkthrough's coach is pointing at them. */
  pulsing?: readonly CardId[] | undefined;
};

/**
 * The wheel: twelve round nodes as real buttons on a ring, in fixed positions, with the timer
 * and the count of terns found in the middle. Every tern found stays on the board as a triangle
 * between its three nodes, behind the nodes; nodes being chosen are joined by a dashed line, and
 * a wrong guess turns its triangle red and shakes it with its nodes.
 */
export const WheelBoard = ({
  state,
  timer,
  layout,
  onTap,
  hidden,
  dimmed,
  pulsing,
}: WheelBoardProps) => {
  const app = useApp();
  const { look } = useLook();
  const { palette } = usePalette();
  const { size, ringRadius, nodeRadius, timerFont, progressFont } = layout;
  const positions = wheelPositions(size, ringRadius);
  const foundCount = Math.min(state.found.length, TERNS_PER_BOARD);

  const locate = (ids: readonly CardId[]): Point[] =>
    ids.flatMap((id) => {
      const point = positions[state.board.indexOf(id)];
      return point === undefined ? [] : [point];
    });
  const triple = (ids: readonly CardId[]): Triple | null => {
    const [a, b, c] = locate(ids);
    return a !== undefined && b !== undefined && c !== undefined
      ? [a, b, c]
      : null;
  };
  // The flash loses a node when the player taps it, so it only matches a tern while all three remain.
  const isFresh = (tern: TernIds): boolean =>
    state.flash !== null && tern.every((id) => state.flash?.includes(id));
  const repeatKey =
    state.noticeTern === null ? null : ternKey(state.noticeTern);
  const wrong = state.shaking === null ? null : triple(state.shaking);
  const hintedIds = hintedCards(state.hint, state.found);
  const pending = locate(state.selected);
  const [pendingFirst] = pending;
  // Three chosen nodes close into a triangle; two are a single line.
  const pendingPath =
    pendingFirst !== undefined && pending.length === 3
      ? [...pending, pendingFirst]
      : pending;

  return (
    <div
      role="group"
      aria-label="Tokens"
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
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
          strokeWidth={1.5}
        />
        {state.found.map((tern, index) => {
          const points = triple(tern);
          if (points === null) return null;
          const key = ternKey(tern);
          const repeated = key === repeatKey;
          return (
            <polygon
              // A repeated guess gets a new key so its pulse starts again.
              key={repeated ? `${key}-${state.seq}` : key}
              className={
                repeated ? 'tri-pulse' : isFresh(tern) ? 'tri-new' : undefined
              }
              points={pointsOf(points)}
              fill={triangleTint(index)}
              fillOpacity={0.06}
              stroke={triangleTint(index)}
              strokeOpacity={0.8}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          );
        })}
        {wrong === null && pending.length >= 2 && (
          <polyline
            points={pointsOf(pendingPath)}
            fill="none"
            stroke="var(--select)"
            strokeWidth={2}
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {wrong !== null && (
          <polygon
            key={state.seq}
            className="tri-shake"
            points={pointsOf(wrong)}
            fill="var(--bad)"
            fillOpacity={0.14}
            stroke="var(--bad)"
            strokeWidth={3}
            strokeLinejoin="round"
          />
        )}
      </svg>
      <div className="wheel-centre pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        {/* The walkthrough, which deals the board in parts, is not timed. */}
        {hidden === undefined && (
          <div
            className="font-bold"
            style={{ fontSize: timerFont, lineHeight: 1.1 }}
          >
            <TimerDisplay timer={timer} />
          </div>
        )}
        <span
          className="font-semibold text-muted tabular-nums"
          style={{ fontSize: progressFont }}
        >
          <span aria-hidden="true">
            {foundCount} / {TERNS_PER_BOARD}
          </span>
          <span className="sr-only">
            {foundCount} of {TERNS_PER_BOARD} {app.matches} found
          </span>
        </span>
      </div>
      {state.board.map((id, i) => {
        const centre = positions[i];
        if (centre === undefined || hidden?.includes(id)) return null;
        const card = cardFromId(id);
        const selected = state.selected.includes(id);
        const hinted = hintedIds.includes(id);
        return (
          <button
            key={id}
            type="button"
            className={`node-btn absolute ${hidden === undefined ? '' : 'dealt-in'}`}
            style={{
              left: centre.x - nodeRadius,
              top: centre.y - nodeRadius,
              width: 2 * nodeRadius,
              height: 2 * nodeRadius,
            }}
            aria-label={`${look.describe(card, palette)}${hinted ? ', hinted' : ''}`}
            aria-pressed={selected}
            data-selected={selected}
            data-hint={hinted}
            data-dim={dimmed?.includes(id) ?? false}
            data-pulse={pulsing?.includes(id) ?? false}
            data-flash={state.flash?.includes(id) ?? false}
            data-shake={state.shaking?.includes(id) ?? false}
            onClick={() => onTap(id)}
          >
            <NodeView card={card} decorative />
          </button>
        );
      })}
    </div>
  );
};
