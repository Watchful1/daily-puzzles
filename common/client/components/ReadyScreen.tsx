import { useEffect, useState } from 'react';
import type { IncomingChallenge } from '../../shared/api.ts';
import { useFocusOnMount } from '../hooks/useFocusOnMount.ts';
import { useApp } from '../hooks/useApp.ts';
import { useLook } from '../hooks/useLook.ts';
import { lookKitById, useKit } from '../kit.ts';
import { useViewport } from '../hooks/useViewport.ts';
import { incomingReadyLine } from '../logic/challenges.ts';
import { ternDefinition, playersLine } from '../logic/copy.ts';
import { EXAMPLE_TERN } from '../logic/examples.ts';
import { asDealt } from '../logic/looks.ts';
import { markTutorialSeen, readTutorialSeen } from '../logic/tutorialSeen.ts';
import { Button } from './Button.tsx';
import { ItemView } from './ItemView.tsx';
import { Modal } from './Modal.tsx';
import { MuteButton } from './MuteButton.tsx';
import { LookSwitch } from './LookSwitch.tsx';
import { TutorialPlayer } from './TutorialPlayer.tsx';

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
  /** True for a player who has finished a puzzle before: the tutorial stays out of their way. */
  returning: boolean;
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
 * only when the web view is tall enough. The board stays hidden until Play is pressed.
 */
export const ReadyScreen = ({
  title,
  dateLabel,
  totalPlayers,
  loggedOut,
  unrankedTime,
  onLogin,
  isCurrent,
  returning,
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
  // The tutorial opens by itself the first time this device reaches this screen, unless the
  // player has finished a puzzle before. Opening it never starts the game; the board stays hidden
  // until Play is pressed.
  const [tutorial, setTutorial] = useState<'closed' | 'first' | 'chosen'>(() =>
    readTutorialSeen() || returning ? 'closed' : 'first'
  );
  useEffect(() => {
    if (tutorial === 'first') markTutorialSeen();
  }, [tutorial]);
  const closeTutorial = () => setTutorial('closed');
  const { height } = useViewport();
  const challengeLine = incomingReadyLine(challengedBy);
  const notes =
    (loggedOut || unrankedTime !== null ? 1 : 0) +
    (isCurrent ? 0 : 1) +
    (error ? 1 : 0) +
    (challengeLine === null ? 0 : 1);
  const spare = height - BASE_HEIGHT - notes * NOTE_HEIGHT;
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
        <p className="text-center text-sm">{ternDefinition(app, look.nouns)}</p>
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
        <Button
          size="compact"
          variant={returning ? 'secondary' : 'primary'}
          onClick={() => setTutorial('chosen')}
        >
          ▶ Watch the tutorial
        </Button>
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
        <Button
          variant="primary"
          className="text-lg"
          onClick={onStart}
          disabled={starting}
        >
          {starting ? 'Starting…' : error !== null ? 'Try again' : 'Play'}
        </Button>
        <p className="text-center text-xs text-muted">
          {isCurrent && streak > 0 && (
            <span className="font-bold text-ink">Streak {streak}. </span>
          )}
          The timer starts when you press Play and keeps running if you leave.
        </p>
      </div>
      {tutorial !== 'closed' && (
        <Modal title="Quick tutorial" onClose={closeTutorial}>
          <TutorialPlayer
            exitLabel={tutorial === 'first' ? 'Skip' : 'Close'}
            onExit={closeTutorial}
            doneLabel="Got it"
            onDone={closeTutorial}
          />
        </Modal>
      )}
    </div>
  );
};
