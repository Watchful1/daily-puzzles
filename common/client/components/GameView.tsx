import type { ReactNode } from 'react';
import type { CardId } from '../../shared/api.ts';
import { TERNS_PER_BOARD } from '../../shared/cards.ts';
import { useElementSize } from '../hooks/useElementSize.ts';
import { useApp } from '../hooks/useApp.ts';
import { useFocusOnMount } from '../hooks/useFocusOnMount.ts';
import { useLook } from '../hooks/useLook.ts';
import type { GameState } from '../logic/gameState.ts';
import type { StatusMessage } from '../logic/status.ts';
import type { Timer } from '../logic/timer.ts';
import { lookKitById, useKit } from '../kit.ts';
import { Button } from './Button.tsx';
import type { HintControl } from './HintButton.tsx';
import { HintButton } from './HintButton.tsx';
import { MuteButton } from './MuteButton.tsx';
import { TimerDisplay } from './TimerDisplay.tsx';

export type StatusAction = { label: string; onClick: () => void };

type GameViewProps = {
  title: string;
  state: GameState;
  timer: Timer;
  status: StatusMessage;
  onTap: (card: CardId) => void;
  onHowTo: () => void;
  /** A button shown beside the status, such as "Retry now" or "Try again". */
  action?: StatusAction | undefined;
  /** Extra content between the header and the board, such as a practice label. */
  banner?: ReactNode;
  /** A button in the header beside the rules button, such as "Back" from practice. */
  headerAction?: ReactNode;
  /** The hint a player can take, while the puzzle is being played. */
  hint?: HintControl | undefined;
};

const TONES: Record<StatusMessage['tone'], string> = {
  info: 'text-muted',
  good: 'text-ok',
  bad: 'text-bad',
};

/** "Same" is a filled label and "different" an outlined one, so the two never look alike. */
const RELATIONS = {
  same: 'border-accent bg-accent text-accent-ink',
  different: 'border-ink bg-transparent text-ink',
};

type PlayAreaProps = {
  state: GameState;
  onTap: (card: CardId) => void;
  timer: Timer;
  /** Items of the board that are not out yet (the walkthrough deals its board in parts). */
  hidden?: readonly CardId[] | undefined;
  /** Items the walkthrough's coach has ruled out, drawn dimmed. */
  dimmed?: readonly CardId[] | undefined;
  /** Items to draw blinking, because the walkthrough's coach is pointing at them. */
  pulsing?: readonly CardId[] | undefined;
};

/**
 * The space left below the status line, measured and handed to the active look, which draws the
 * board and the found record in it. The game state is the same whichever look is showing.
 */
export const PlayArea = ({
  state,
  timer,
  onTap,
  hidden,
  dimmed,
  pulsing,
}: PlayAreaProps) => {
  const { look } = useLook();
  const { PlayArea: LookPlayArea } = lookKitById(useKit(), look.id);
  const [setArea, area] = useElementSize();
  return (
    <div ref={setArea} className="flex min-h-0 flex-1 p-1.5">
      {area.width > 0 && area.height > 0 && (
        <LookPlayArea
          state={state}
          timer={timer}
          onTap={onTap}
          hidden={hidden}
          dimmed={dimmed}
          pulsing={pulsing}
          width={area.width}
          height={area.height}
        />
      )}
    </div>
  );
};

/**
 * The playing screen: header, status line, and the look's board and found record. A look that
 * shows the timer and the count itself has them left out of the header.
 */
export const GameView = ({
  title,
  state,
  timer,
  status,
  onTap,
  onHowTo,
  action,
  banner,
  headerAction,
  hint,
}: GameViewProps) => {
  const app = useApp();
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { look } = useLook();
  const { showsOwnTimer } = lookKitById(useKit(), look.id);
  const foundCount = Math.min(state.found.length, TERNS_PER_BOARD);
  // Four buttons leave no room for the count in the narrowest view; the play area shows it too.
  const crowded = hint !== undefined && headerAction !== undefined;
  // A guess is shown one property at a time, as the walkthrough shows it.
  const lines = status.lines ?? [];
  const verdict = lines.length > 0 && status.head !== undefined;

  return (
    <div className="flex h-full flex-col gap-0.5 p-2">
      <header className="relative flex min-h-11 items-center justify-between gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="sr-only text-lg font-extrabold tracking-tight whitespace-nowrap outline-none min-[520px]:not-sr-only"
        >
          {title}
        </h1>
        {!showsOwnTimer && (
          <div className="flex items-baseline gap-3">
            <TimerDisplay timer={timer} className="text-2xl font-bold" />
            <span className="text-lg font-semibold whitespace-nowrap text-muted tabular-nums">
              <span
                aria-hidden="true"
                className={crowded ? 'max-[359px]:hidden' : ''}
              >
                {foundCount} / {TERNS_PER_BOARD}
              </span>
              <span className="sr-only">
                {foundCount} of {TERNS_PER_BOARD} {app.matches} found
              </span>
            </span>
          </div>
        )}
        <div
          className={`flex items-center gap-1 ${showsOwnTimer ? 'ml-auto' : ''}`}
        >
          {headerAction}
          {hint !== undefined && !state.finished && <HintButton {...hint} />}
          <MuteButton />
          <Button size="compact" onClick={onHowTo} aria-label="How to play">
            <span className="flex items-center gap-1">
              <span aria-hidden="true" className="text-lg leading-none">
                ?
              </span>
              <span
                className="hidden whitespace-nowrap min-[640px]:inline"
                aria-hidden="true"
              >
                How to play
              </span>
            </span>
          </Button>
        </div>
      </header>

      {banner}

      <div className="flex min-h-10 items-center justify-center gap-2 min-[560px]:min-h-5 [@media(max-height:399px)]:min-h-5">
        {verdict && (
          <p
            aria-hidden="true"
            className="flex flex-wrap items-baseline justify-center gap-x-3 text-sm leading-5 [@media(max-height:399px)]:hidden"
          >
            <span className={`font-bold ${TONES[status.tone]}`}>
              {status.head}
            </span>
            {lines.map((line) => (
              <span key={line.label} className="whitespace-nowrap">
                <span className="text-muted">{line.label}</span>{' '}
                {line.relation === null ? (
                  <span className="font-bold text-bad">{line.text} ✗</span>
                ) : (
                  <span
                    className={`inline-block rounded border px-1 align-[0.08em] text-[0.625rem] leading-[1.3] font-bold tracking-wide uppercase ${RELATIONS[line.relation]}`}
                  >
                    {line.relation}
                  </span>
                )}
              </span>
            ))}
          </p>
        )}
        <p
          className={`text-center text-sm font-semibold ${TONES[status.tone]} ${verdict ? '[@media(min-height:400px)]:hidden' : ''}`}
        >
          {status.text}
        </p>
        {action !== undefined && (
          <Button size="compact" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </div>
      {/* Announces events only, so the resting hint above is never read out again. */}
      <p role="status" aria-live="polite" className="sr-only">
        {status.announce ? status.text : ''}
      </p>

      <PlayArea state={state} timer={timer} onTap={onTap} />
    </div>
  );
};
