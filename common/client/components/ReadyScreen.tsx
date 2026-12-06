import type { IncomingChallenge } from '../../shared/api.ts';
import { useFocusOnMount } from '../hooks/useFocusOnMount.ts';
import { useApp } from '../hooks/useApp.ts';
import { useLook } from '../hooks/useLook.ts';
import { chooseTimerHidden, useTimerHidden } from '../hooks/useTimerHidden.ts';
import { lookKitById, useKit } from '../kit.ts';
import { useViewport } from '../hooks/useViewport.ts';
import { incomingReadyLine } from '../logic/challenges.ts';
import { ternDefinition, playersLine } from '../logic/copy.ts';
import { EXAMPLE_TERN } from '../logic/examples.ts';
import { asDealt } from '../logic/looks.ts';
import { Button } from './Button.tsx';
import { ItemView } from './ItemView.tsx';
import { MuteButton } from './MuteButton.tsx';
import { EyeIcon } from './TimerDisplay.tsx';
import { LookSwitch } from './LookSwitch.tsx';

type ReadyScreenProps = {
  title: string;
  dateLabel: string;
  totalPlayers: number;
  loggedOut: boolean;
  /** The time the viewer finished this puzzle in while logged out, when this device holds one. */
  unrankedTime: string | null;
  /** Opens Reddit's login prompt. */
  onLogin: () => void;
  /** False for an older puzzle, which gets a note that it will not change the streak. */
  isCurrent: boolean;
  /** True for a new player who has not done the walkthrough: it is the main button, above Play. */
  offerWalkthrough: boolean;
  /** Opens the walkthrough. */
  onWalkthrough: () => void;
  /** The viewer's streak of daily puzzles, shown for the current puzzle; 0 for none. */
  streak: number;
  /** Players who challenged the viewer; the fastest is called out above the rules. */
  challengedBy: readonly IncomingChallenge[];
  starting: boolean;
  error: string | null;
  onStart: () => void;
  onHowTo: () => void;
};

/** Each note takes about this much height, which the optional extras make room for. */
const NOTE_HEIGHT = 60;
/** Height the page needs with only its essentials, before notes. */
const BASE_HEIGHT = 300;
/** The extra height of the walkthrough's button and line when it is offered above Play. */
const OFFER_HEIGHT = 64;
/** Height of the Look control, of the card colours under it, and of the example tern. */
const LOOK_HEIGHT = 72;
const PALETTE_HEIGHT = 68;
const EXAMPLE_HEIGHT = 60;
/** Height of the look's picture of the game, and the space it takes with the gap under it. */
const HERO_HEIGHT = 92;
const HERO_SPACE = HERO_HEIGHT + 8;
/** Height of one example item in a look whose items are not wide cards, in pixels. */
const ROUND_EXAMPLE_HEIGHT = 56;

/**
 * The first screen, which is also what the post shows in a feed: what the puzzle is, a short
 * how-to and a Play button. It never scrolls, so the look's picture of the game, the Look switch
 * (with the colours under it), the example and the longer rules (behind "How to play") appear
 * only when the web view is tall enough. The board stays hidden until Play is pressed. A new
 * player is offered the walkthrough first, with Play under it.
 */
export const ReadyScreen = ({
  title,
  dateLabel,
  totalPlayers,
  loggedOut,
  unrankedTime,
  onLogin,
  isCurrent,
  offerWalkthrough,
  onWalkthrough,
  streak,
  challengedBy,
  starting,
  error,
  onStart,
  onHowTo,
}: ReadyScreenProps) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const app = useApp();
  const kit = useKit();
  const { look } = useLook();
  const { height } = useViewport();
  const timerHidden = useTimerHidden();
  const challengeLine = incomingReadyLine(challengedBy);
  const notes =
    (loggedOut || unrankedTime !== null ? 1 : 0) +
    (isCurrent ? 0 : 1) +
    (error ? 1 : 0) +
    (challengeLine === null ? 0 : 1);
  const spare =
    height -
    BASE_HEIGHT -
    notes * NOTE_HEIGHT -
    (offerWalkthrough ? OFFER_HEIGHT : 0);
  const showDefinition = spare >= -20;
  // In order of priority: the Look control, the colours under it, the picture, then the example.
  const { Hero } = lookKitById(kit, look.id);
  const lookHeight = kit.looks.length > 1 ? LOOK_HEIGHT : 0;
  const paletteHeight = look.usesPalette ? PALETTE_HEIGHT : 0;
  const showLook = lookHeight + paletteHeight > 0 && spare >= lookHeight;
  const showColours = spare >= lookHeight + paletteHeight;
  const heroSpace = Hero === undefined ? 0 : HERO_SPACE;
  const showHero = spare >= lookHeight + paletteHeight + heroSpace;
  const showExample =
    spare >= lookHeight + paletteHeight + heroSpace + EXAMPLE_HEIGHT;
  return (
    <div className="mx-auto flex h-full max-w-lg flex-col gap-2 p-3">
      <header className="text-center">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl leading-tight font-extrabold tracking-tight outline-none"
        >
          {title}
        </h1>
        <p className="text-xs text-muted">
          {dateLabel} · {playersLine(totalPlayers, isCurrent)}
        </p>
      </header>

      {challengeLine !== null && (
        <p
          role="note"
          className="rounded-lg border-2 border-accent bg-panel p-2 text-center text-sm font-bold"
        >
          {challengeLine}
        </p>
      )}
      {loggedOut && (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-panel p-2 text-xs text-muted">
          <p className="min-w-0 flex-1">
            You are not logged in, so you can play but your time will not be
            ranked.
          </p>
          <Button size="compact" className="shrink-0" onClick={onLogin}>
            Log in
          </Button>
        </div>
      )}
      {!loggedOut && unrankedTime !== null && (
        <p
          role="note"
          className="rounded-lg border border-line bg-panel p-2 text-xs text-muted"
        >
          You finished this puzzle in {unrankedTime} before logging in. That
          time was not ranked; press Play for a ranked attempt.
        </p>
      )}
      {!isCurrent && (
        <p
          role="note"
          className="rounded-lg border border-line bg-panel p-2 text-xs text-muted"
        >
          This is an older puzzle. It still has its own leaderboard, but it
          won't change your streak.
        </p>
      )}

      {Hero !== undefined && showHero && <Hero height={HERO_HEIGHT} />}
      {showDefinition && (
        <p className="text-center text-sm">
          {ternDefinition(app, look.nouns)
            .split('**')
            .map((part, i) =>
              i % 2 === 1 ? <strong key={i}>{part}</strong> : part
            )}
        </p>
      )}
      {showExample && (
        <div
          aria-hidden="true"
          className={`mx-auto flex gap-2 ${look.fillsRow ? 'w-[min(60%,240px)]' : 'justify-center'}`}
        >
          {EXAMPLE_TERN.map((card, i) => (
            <div
              key={i}
              className={`overflow-hidden border border-line ${look.round ? 'rounded-full' : 'rounded-md'} ${look.fillsRow ? 'min-w-0 flex-1' : ''}`}
              style={
                look.fillsRow
                  ? undefined
                  : { width: ROUND_EXAMPLE_HEIGHT * look.itemAspect }
              }
            >
              <ItemView
                card={asDealt(app, card)}
                decorative
                className="block w-full"
              />
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-center gap-2">
        {!offerWalkthrough && (
          <Button size="compact" onClick={onWalkthrough}>
            Learn to play
          </Button>
        )}
        <Button size="compact" onClick={onHowTo}>
          How to play
        </Button>
        <MuteButton />
      </div>
      {showLook && <LookSwitch compact withPalette={showColours} />}

      <div className="mt-auto flex flex-col gap-1">
        {error !== null && (
          <p
            role="alert"
            className="text-center text-sm font-semibold text-bad"
          >
            {error}
          </p>
        )}
        {offerWalkthrough && (
          <>
            <Button
              variant="primary"
              className="text-lg"
              onClick={onWalkthrough}
              disabled={starting}
            >
              Learn to play
            </Button>
            <p className="text-center text-xs text-muted">
              New here? Try a practice puzzle first. It goes one step at a time
              and has no timer.
            </p>
          </>
        )}
        <Button
          variant={offerWalkthrough ? 'secondary' : 'primary'}
          className={offerWalkthrough ? '' : 'text-lg'}
          onClick={onStart}
          disabled={starting}
        >
          {starting
            ? 'Starting…'
            : error !== null
              ? 'Try again'
              : offerWalkthrough
                ? `Skip to the puzzle`
                : 'Play'}
        </Button>
        <p className="text-center text-xs text-muted">
          {isCurrent && streak > 0 && (
            <span className="font-bold text-ink">Streak {streak}. </span>
          )}
          The timer starts when you press Play and keeps running if you leave.{' '}
          <button
            type="button"
            aria-pressed={timerHidden}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold whitespace-nowrap text-ink underline underline-offset-2"
            onClick={() => chooseTimerHidden(!timerHidden)}
          >
            <span className="text-sm leading-none">
              <EyeIcon crossed={timerHidden} />
            </span>
            {timerHidden ? 'Timer hidden. Show it' : 'Hide the timer'}
          </button>
        </p>
      </div>
    </div>
  );
};
