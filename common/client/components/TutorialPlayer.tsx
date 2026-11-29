import type { ReactNode } from 'react';
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useApp } from '../hooks/useApp.ts';
import { useViewport } from '../hooks/useViewport.ts';
import { useLook } from '../hooks/useLook.ts';
import { usePalette } from '../hooks/usePalette.ts';
import { clockFor, initialClock } from '../logic/tutorialClock.ts';
import type {
  ExampleScene,
  Property,
  Relation,
} from '../logic/tutorialStory.ts';
import {
  checkLine,
  oddOneOut,
  propertyLabel,
  relationOf,
  sceneHeading,
  sceneName,
  sceneSummary,
  stepCaption,
  storyFor,
  timelineIndexAt,
  RULE_TEXT,
} from '../logic/tutorialStory.ts';
import { shownProperties, valueName } from '../logic/looks.ts';
import { Button } from './Button.tsx';
import { ItemView } from './ItemView.tsx';

/** Height of an item in the tutorial for a look whose items are not wide cards, in pixels. */
const ROUND_ITEM_HEIGHT = 92;
const ROUND_ITEM_COMPACT = 62;
const TICK_MS = 50;
const MAX_TICK_MS = 1000;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const subscribeReducedMotion = (onChange: () => void): (() => void) => {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const reducedMotionNow = (): boolean =>
  window.matchMedia(REDUCED_MOTION_QUERY).matches;

/** True when the player asks the system for less motion. */
const useReducedMotion = (): boolean =>
  useSyncExternalStore(subscribeReducedMotion, reducedMotionNow);

type IconName = 'pause' | 'play' | 'replay' | 'end' | 'prev' | 'next';

const ICON_PATHS: Record<IconName, ReactNode> = {
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />,
  play: <path d="M8 5v14l11-7z" fill="currentColor" />,
  replay: (
    <path
      d="M12 5V2L7.5 6.5 12 11V8a5 5 0 1 1-5 5H5a7 7 0 1 0 7-8z"
      fill="currentColor"
    />
  ),
  end: <path d="M5 5v14l9-7zM16 5h3v14h-3z" fill="currentColor" />,
  prev: (
    <path
      d="M15 5l-7 7 7 7"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  next: (
    <path
      d="M9 5l7 7-7 7"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
};

const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
    {ICON_PATHS[name]}
  </svg>
);

type MarkState = 'none' | 'focus' | 'ok' | 'agree' | 'odd';

/** Which cards are marked, and how, for a step of an example scene. */
const marksFor = (
  scene: ExampleScene,
  property: Property | null,
  isVerdict: boolean,
  isCheckAll: boolean
): readonly [MarkState, MarkState, MarkState] => {
  if (isCheckAll) return ['focus', 'focus', 'focus'];
  if (property !== null) {
    const relation: Relation = relationOf(scene.cards, property);
    if (relation === 'mixed') {
      const odd = oddOneOut(scene.cards, property);
      const mark = (i: number): MarkState => (i === odd ? 'odd' : 'agree');
      return [mark(0), mark(1), mark(2)];
    }
    if (!isVerdict) return ['focus', 'focus', 'focus'];
  }
  if (isVerdict && scene.isTern) return ['ok', 'ok', 'ok'];
  return ['none', 'none', 'none'];
};

export type TutorialPlayerProps = {
  /** Label of the button in the controls that leaves the tutorial early ("Skip" or "Close"). */
  exitLabel: string;
  onExit: () => void;
  /** The primary button on the closing card. */
  doneLabel: string;
  onDone: () => void;
  /** An optional extra way on from the closing card, such as the written rules. */
  more?: { label: string; onClick: () => void };
};

/** The index of the step that checks the property: its own check, or the one for every property. */
const stepIndexInScene = (scene: ExampleScene, property: Property): number =>
  scene.steps.findIndex(
    (step) =>
      step.kind === 'checkAll' ||
      (step.kind === 'check' && step.property === property)
  );

/**
 * The animated tutorial. One clock drives it: it plays through the three examples and rests on the
 * closing card, a scene picked by hand loops until the player moves on, and with reduced motion it
 * is a row of still frames stepped with the arrows.
 */
export const TutorialPlayer = ({
  exitLabel,
  onExit,
  doneLabel,
  onDone,
  more,
}: TutorialPlayerProps) => {
  const app = useApp();
  const { look } = useLook();
  const { palette } = usePalette();
  const { width, height } = useViewport();
  const compact = height < 400;
  const reduced = useReducedMotion();
  const story = storyFor(app);
  const { reducer, currentSceneIndex, isFinished } = useMemo(
    () => clockFor(story),
    [story]
  );
  const [clock, dispatch] = useReducer(reducer, reduced, initialClock);
  const rootRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dispatch({ type: 'setReducedMotion', reducedMotion: reduced });
  }, [reduced]);

  // One timer advances the clock while it runs, by the real time since its last tick. A long gap
  // (a frozen tab) counts for at most a second, and nothing counts while the tab is hidden.
  useEffect(() => {
    if (!clock.running) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dtMs = Math.min(now - last, MAX_TICK_MS);
      last = now;
      if (document.hidden) return;
      dispatch({ type: 'tick', dtMs });
    }, TICK_MS);
    const onVisibility = () => {
      last = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clock.running]);

  const timelineIndex = timelineIndexAt(story, clock.elapsedMs);
  const item = story.timeline[timelineIndex];
  const sceneIndex = currentSceneIndex(clock);
  const scene = story.scenes[sceneIndex];
  const lastSceneIndex = story.scenes.length - 1;
  const closingScene = story.scenes[lastSceneIndex];
  const onClosing = sceneIndex === lastSceneIndex;
  const finished = isFinished(clock);
  const wide = width >= 380;

  // The closing card's primary button takes focus when the player was already using the controls.
  useEffect(() => {
    if (!onClosing) return;
    const root = rootRef.current;
    if (root?.contains(document.activeElement)) {
      closingRef.current?.querySelector('button')?.focus();
    }
  }, [onClosing]);

  if (item === undefined || scene === undefined) return null;

  const lastExample = story.scenes[lastSceneIndex - 1];
  const shown: ExampleScene | undefined =
    scene.kind === 'example'
      ? scene
      : lastExample?.kind === 'example'
        ? lastExample
        : undefined;
  if (shown === undefined) return null;

  const step = item.step;
  const activeProperty: Property | null =
    step.kind === 'check'
      ? step.property
      : step.kind === 'verdict'
        ? (step.hold ?? null)
        : null;
  const marks = marksFor(
    shown,
    activeProperty,
    step.kind === 'verdict',
    step.kind === 'checkAll'
  );
  const caption = stepCaption(app, scene, step, look, palette);
  const captionPasses =
    step.kind === 'check'
      ? checkLine(shown.cards, step.property, look, palette).passes
      : step.kind === 'verdict'
        ? shown.isTern
        : true;
  const sceneStep = item.stepIndex;
  const progress = Math.min(1, clock.elapsedMs / story.totalMs);

  const prevDisabled = reduced ? timelineIndex === 0 : sceneIndex === 0;
  const nextDisabled = reduced
    ? timelineIndex === story.timeline.length - 1
    : sceneIndex === lastSceneIndex;
  const prevLabel = reduced ? 'Previous step' : 'Previous scene';
  const nextLabel = reduced ? 'Next step' : 'Next scene';

  const sizeText = compact ? 'text-xs' : 'text-sm';
  // Cards fill the row; other looks are limited in height so the dialog never overflows.
  const itemMaxWidth = look.fillsRow
    ? undefined
    : (compact ? ROUND_ITEM_COMPACT : ROUND_ITEM_HEIGHT) * look.itemAspect;
  const rowHeight = compact ? 'min-h-9 h-9' : '';

  return (
    <div
      ref={rootRef}
      className={`flex min-h-0 flex-col ${compact ? 'gap-1' : 'gap-2'}`}
    >
      <p className="sr-only" aria-live="polite">
        {sceneSummary(app, scene, look, palette)}
      </p>

      <div
        className="relative grid cursor-pointer"
        onClick={() => {
          if (!reduced && !onClosing) dispatch({ type: 'toggle' });
        }}
      >
        <div
          className={`col-start-1 row-start-1 flex flex-col ${compact ? 'gap-1' : 'gap-1.5'} ${onClosing ? 'invisible' : ''}`}
          aria-hidden={onClosing ? true : undefined}
        >
          <div
            key={`scene-${sceneIndex}`}
            className="mx-auto grid w-full max-w-md grid-cols-3 gap-2"
          >
            {shown.cards.map((card, i) => {
              const mark = marks[i] ?? 'none';
              const showValue = activeProperty !== null;
              const value = valueName(
                look,
                card,
                activeProperty ?? 'shape',
                palette
              );
              return (
                <div
                  key={i}
                  className="flex min-w-0 flex-col items-center gap-1"
                >
                  <div
                    className="tut-card w-full"
                    data-mark={mark}
                    data-round={look.round}
                    style={{
                      animationDelay: `${i * 120}ms`,
                      maxWidth: itemMaxWidth,
                    }}
                  >
                    <ItemView card={card} className="block w-full" />
                    {mark === 'ok' && (
                      <span className="tut-badge" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <span
                    className={`tut-chip ${sizeText}`}
                    data-mark={mark}
                    data-shown={showValue}
                  >
                    {activeProperty === 'colour' && (
                      <span
                        className="inline-block size-2.5 shrink-0 rounded-full border border-ink/40"
                        style={{
                          background: look.colourHex(palette)[card.colour],
                        }}
                        aria-hidden="true"
                      />
                    )}
                    {mark === 'agree' ? '= ' : mark === 'odd' ? '≠ ' : ''}
                    {value}
                  </span>
                </div>
              );
            })}
          </div>

          <h3
            className={`text-center font-bold ${compact ? 'text-sm' : 'text-lg'} leading-tight`}
          >
            {sceneHeading(shown, app)}
          </h3>
          <p
            key={`step-${timelineIndex}`}
            className={`tut-caption text-center font-semibold ${sizeText} ${compact ? 'min-h-8' : 'min-h-10'} leading-snug ${captionPasses ? '' : 'text-bad'}`}
            data-kind={step.kind}
            data-good={captionPasses}
          >
            {caption}
          </p>
          {!compact && (
            <ul
              className="m-0 flex list-none flex-wrap justify-center gap-x-3 gap-y-0.5 p-0 text-xs"
              aria-hidden="true"
            >
              {shownProperties(app).map((property) => {
                const reached =
                  stepIndexInScene(shown, property) <= sceneStep && !onClosing;
                const passes = checkLine(
                  shown.cards,
                  property,
                  look,
                  palette
                ).passes;
                return (
                  <li
                    key={property}
                    className={`tut-check ${reached ? 'font-semibold' : ''} ${passes ? 'text-ok' : 'text-bad'}`}
                    style={{ visibility: reached ? 'visible' : 'hidden' }}
                  >
                    {propertyLabel(look, property)} {passes ? '✓' : '✗'}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div
          className={`col-start-1 row-start-1 flex flex-col items-center justify-center gap-2 text-center ${onClosing ? '' : 'invisible'}`}
          aria-hidden={onClosing ? undefined : true}
        >
          <h3 className={`font-bold ${compact ? 'text-base' : 'text-xl'}`}>
            {closingScene === undefined
              ? null
              : sceneHeading(closingScene, app)}
          </h3>
          <p
            className={`max-w-xs font-semibold ${compact ? 'text-sm' : 'text-lg'} leading-snug`}
          >
            {RULE_TEXT}
          </p>
          <div ref={closingRef} className="flex flex-wrap justify-center gap-2">
            <Button size="compact" variant="primary" onClick={onDone}>
              {doneLabel}
            </Button>
            <Button size="compact" onClick={() => dispatch({ type: 'replay' })}>
              Replay
            </Button>
            {more !== undefined && (
              <Button size="compact" onClick={more.onClick}>
                {more.label}
              </Button>
            )}
          </div>
        </div>

        {!clock.running && !reduced && !finished && (
          <span className="tut-paused" aria-hidden="true">
            Paused
          </span>
        )}
      </div>

      <div
        className="h-1 overflow-hidden rounded-full bg-line"
        aria-hidden="true"
      >
        <div
          className="tut-progress h-full bg-accent"
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      <div className={`flex items-center justify-center gap-1 ${rowHeight}`}>
        <Button
          size="tight"
          aria-label={prevLabel}
          disabled={prevDisabled}
          onClick={() => dispatch({ type: reduced ? 'prevStep' : 'prevScene' })}
        >
          <Icon name="prev" />
        </Button>
        <div className="flex items-center">
          {story.scenes.map((s, i) => (
            <button
              key={sceneName(s, app)}
              type="button"
              aria-label={`${sceneName(s, app)}, scene ${i + 1} of ${story.scenes.length}`}
              aria-current={i === sceneIndex ? 'step' : undefined}
              className="tut-dot"
              data-current={i === sceneIndex}
              onClick={() => dispatch({ type: 'seekScene', sceneIndex: i })}
            />
          ))}
        </div>
        <Button
          size="tight"
          aria-label={nextLabel}
          disabled={nextDisabled}
          onClick={() => dispatch({ type: reduced ? 'nextStep' : 'nextScene' })}
        >
          <Icon name="next" />
        </Button>
      </div>

      <div className={`flex items-center justify-between gap-1 ${rowHeight}`}>
        <div className="flex gap-1">
          {!reduced && (
            <Button
              size="tight"
              aria-label={clock.running ? 'Pause' : 'Resume'}
              onClick={() => dispatch({ type: 'toggle' })}
            >
              <Icon name={clock.running ? 'pause' : 'play'} />
            </Button>
          )}
          <Button
            size="tight"
            aria-label="Replay from the start"
            onClick={() => dispatch({ type: 'replay' })}
          >
            <Icon name="replay" />
          </Button>
          <Button
            size="tight"
            aria-label="Skip to the end"
            onClick={() => dispatch({ type: 'finish' })}
          >
            <Icon name="end" />
          </Button>
        </div>
        <div className="flex gap-1">
          {more !== undefined && wide && !onClosing && (
            <Button size="compact" onClick={more.onClick}>
              {more.label}
            </Button>
          )}
          <Button size="compact" onClick={onExit}>
            {exitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
