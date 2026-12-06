import { useEffect, useState } from 'react';
import { cardFromId } from '../../shared/cards.ts';
import { HINT_PENALTY_MS, hintedCards } from '../../shared/hints.ts';
import { monotonicNow } from '../clock.ts';
import { useApp } from '../hooks/useApp.ts';
import { useFinishShown } from '../hooks/useFinishShown.ts';
import { useFocusOnMount } from '../hooks/useFocusOnMount.ts';
import { useGame } from '../hooks/useGame.ts';
import { useLook } from '../hooks/useLook.ts';
import { usePalette } from '../hooks/usePalette.ts';
import { lookKitById, useKit } from '../kit.ts';
import { startTimer } from '../logic/timer.ts';
import type { Coach, CoachLine, Progress } from '../logic/walkthrough.ts';
import {
  HINT_FROM,
  WALKTHROUGH_BOARD,
  WALKTHROUGH_STAGES,
  coachFor,
  hintMore,
  nextStage,
  onScript,
  rulesSummary,
  stageBeats,
  stageHidden,
  stageHint,
} from '../logic/walkthrough.ts';
import { Button } from './Button.tsx';
import { PlayArea } from './GameView.tsx';
import { ItemView } from './ItemView.tsx';
import { MuteButton } from './MuteButton.tsx';

type WalkthroughProps = {
  /** Leaves the walkthrough for the screen it was opened from. */
  onExit: () => void;
  /** Called when the player has found every match, before they choose where to go. */
  onFinished: () => void;
  /** Leaves the finished walkthrough to start the puzzle. */
  onPlay: () => void;
};

/** How long a finished step waits for the player before its Next button starts to pulse. */
const NEXT_NUDGE_MS = 5000;

/** The start of a step's reasoning. */
const START: Progress = { beat: 0, answered: false, wrong: null };

/** How long the coach waits before it selects each item for the player. */
const AUTO_PICK_MS = 550;

/** How long a right answer stays marked on its button before the coach goes on. */
const ANSWER_SHOWN_MS = 450;

const TONES = { info: 'text-ink', good: 'text-ok', bad: 'text-bad' };
/**
 * The coach's words, with the ones between `**` marks bold and in the colour of the coach's
 * tone.
 */
const Marked = ({ text, className }: { text: string; className: string }) =>
  text.split('**').map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className={`font-bold ${className}`}>
        {part}
      </strong>
    ) : (
      part
    )
  );

const MARKS: Record<CoachLine['kind'], string> = {
  pass: '✓',
  fail: '✗',
  clue: '',
};
/** "Same" is a filled label and "different" an outlined one, so the two never look alike. */
const RELATIONS = {
  same: 'border-accent bg-accent text-accent-ink',
  different: 'border-ink bg-transparent text-ink',
};

/** The steps as a row of pips: filled for the ones done, ringed for the one being played. */
const Steps = ({ stage, done }: { stage: number; done: boolean }) => (
  <span className="flex items-center gap-1">
    <span className="sr-only">
      Step {stage + 1} of {WALKTHROUGH_STAGES.length}
    </span>
    {WALKTHROUGH_STAGES.map((_, i) => (
      <span
        key={i}
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${
          i < stage || done
            ? 'bg-accent'
            : i === stage
              ? 'bg-panel ring-2 ring-accent'
              : 'bg-line'
        }`}
      />
    ))}
  </span>
);

type RunProps = WalkthroughProps & { onRestart: () => void };

/**
 * One play of the walkthrough, from the first deal to its last page. In each step the coach
 * reasons one thought at a time. A thought that asks something shows its answers as buttons,
 * with a picture where the answer is a shape, a colour or a fill: a wrong one is crossed out
 * and explained, and the right one is ticked for a moment, dims the items it rules out and goes
 * on. Any other thought is passed by tapping the panel, which says so. The board waits until
 * the reasoning is done (a tap on it points back at the panel). From the second step the coach
 * selects the marked items itself, one at a time, and selects them again after a wrong guess
 * while the panel keeps the explanation until the player's next tap. The items to choose from
 * blink, and the panel's button is a hint, which gives the working for
 * the item that is missing, then marks one more item, and says what a hint costs in a timed
 * puzzle. A player who has taken a hint, or found matches in another order, gets the coach's
 * plain guidance in place of the step's reasoning. When a step's match is found the button goes
 * on to the next step, and pulses once the player has waited a while. When the finished puzzle
 * has been shown, the last page takes the board's place: the written rules, and the way on to
 * the puzzle or back to the start.
 */
const WalkthroughRun = ({
  onExit,
  onFinished,
  onPlay,
  onRestart,
}: RunProps) => {
  const app = useApp();
  const { look } = useLook();
  const { palette } = usePalette();
  const kit = useKit();
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [stage, setStage] = useState(0);
  const [timer] = useState(() => startTimer(0, monotonicNow()));
  const game = useGame({
    board: WALKTHROUGH_BOARD,
    found: [],
    foundAtMs: [],
    timer,
    hint: stageHint(0, [], stageBeats(0, { app, look, palette })[0]?.shown),
    ranked: false,
  });
  const { finished } = game.state;
  useEffect(() => {
    if (finished) onFinished();
    // Told once, when the last match is found.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);
  const ended = useFinishShown(
    finished,
    lookKitById(kit, look.id).finishMs ?? 0
  );
  const words = { app, look, palette };
  // The stage in which the player last took a hint, for the note on what one costs.
  const [hintStage, setHintStage] = useState(-1);
  // Where the player is in the step's reasoning, and the wrong answers picked for its question.
  const [progress, setProgress] = useState(START);
  const [tried, setTried] = useState<readonly number[]>([]);
  // Counts the taps on the board while it waits, to point the player back at the panel.
  const [nudge, setNudge] = useState(0);
  const beats = stageBeats(stage, words);
  const scripted = onScript(stage, game.state.found) && hintStage !== stage;
  const live = coachFor(stage, game.state, words, scripted ? progress : null);
  const locked = live.options !== null || live.go !== null;
  // What the coach said about the last wrong guess, kept while it selects the items again.
  const [explained, setExplained] = useState<Coach | null>(null);
  const guessed = game.state.shaking ?? game.state.wrong;
  const [explainedGuess, setExplainedGuess] = useState(guessed);
  if (guessed !== explainedGuess) {
    setExplainedGuess(guessed);
    if (guessed !== null) setExplained(live);
  }
  const coach: Coach =
    explained !== null && guessed === null && !locked && live.next === null
      ? {
          ...live,
          tone: explained.tone,
          text: explained.text,
          detail: explained.detail,
          lines: explained.lines,
          note: explained.note,
        }
      : live;
  // The right answer just picked, shown ticked until the coach goes on.
  const [chosen, setChosen] = useState<number | null>(null);
  const marked = hintedCards(game.state.hint, game.state.found).length;
  // A match found is news: marks left on a different match would speak over it.
  const foundCount = game.state.found.length;
  const { showHint } = game;
  useEffect(() => {
    if (foundCount > 0) showHint(null);
  }, [foundCount, showHint]);
  // The count of matches found for which Next has waited long enough to pulse.
  const [nudgedAt, setNudgedAt] = useState(-1);
  const waiting = coach.next === 'step';
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setNudgedAt(foundCount), NEXT_NUDGE_MS);
    return () => clearTimeout(id);
  }, [waiting, foundCount]);
  const toBeat = (beat: number) => {
    setProgress({ ...START, beat });
    setTried([]);
    setNudge(0);
    setChosen(null);
    setExplained(null);
  };
  const goOn = () => {
    const next = nextStage(stage, foundCount);
    const { found } = game.state;
    const shown = onScript(next, found)
      ? stageBeats(next, words)[0]?.shown
      : undefined;
    showHint(stageHint(next, found, shown));
    setStage(next);
    toBeat(0);
  };
  const advance = () => {
    const next = progress.beat + 1;
    showHint(stageHint(stage, game.state.found, beats[next]?.shown));
    toBeat(next);
  };
  useEffect(() => {
    if (chosen === null) return;
    const id = setTimeout(() => {
      if (live.quick) {
        advance();
      } else {
        setChosen(null);
        setProgress({ ...progress, answered: true, wrong: null });
      }
    }, ANSWER_SHOWN_MS);
    return () => clearTimeout(id);
    // Timed from the pick alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);
  const pick = (option: number, right: boolean) => {
    if (chosen !== null) return;
    setNudge(0);
    if (right) {
      setChosen(option);
    } else {
      setProgress({ ...progress, wrong: option });
      setTried([...tried, option]);
    }
  };
  // The next item to select for the player. It waits while a wrong guess shakes.
  const { selected, shaking } = game.state;
  const nextPick =
    scripted && shaking === null
      ? live.pick.find((id) => !selected.includes(id))
      : undefined;
  const tapBoard = (card: number) => {
    setExplained(null);
    game.tap(card);
  };
  useEffect(() => {
    if (nextPick === undefined) return;
    const id = setTimeout(() => game.tap(nextPick), AUTO_PICK_MS);
    return () => clearTimeout(id);
    // Timed from when the item to select changes, whatever else has rendered since.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextPick]);
  const takeHint = () => {
    // With two items marked, the first hint is the working for the third and not another mark.
    // Either way the hint takes the place of what was said about a wrong guess.
    showHint(
      scripted && marked === 2 ? game.state.hint : hintMore(stage, game.state)
    );
    setExplained(null);
    setHintStage(stage);
  };
  const hintNote =
    hintStage === stage &&
    coach.next === null &&
    coach.note === null &&
    coach.lines.length <= 3;

  return (
    <div className="flex h-full flex-col gap-1 p-2">
      <header className="flex min-h-11 items-center justify-between gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="flex flex-wrap items-center gap-x-2 text-base leading-tight font-extrabold tracking-tight outline-none"
        >
          Learn to play
          <Steps stage={stage} done={finished} />
        </h1>
        <div className="flex items-center gap-1">
          <MuteButton />
          <Button size="compact" className="min-w-16" onClick={onExit}>
            {finished ? 'Back' : 'Skip'}
          </Button>
        </div>
      </header>

      {finished && ended ? (
        <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-2 rounded-lg border border-line bg-panel px-3 py-2">
          <p className="text-base leading-snug font-bold text-ok min-[480px]:text-lg">
            {coach.text.replaceAll('**', '')}
          </p>
          <ul className="flex min-h-0 flex-1 list-disc flex-col gap-1 overflow-y-auto pl-5 text-sm leading-snug [@media(max-height:399px)]:gap-0.5 [@media(max-height:399px)]:text-[0.6875rem] [@media(max-height:399px)]:leading-tight [@media(min-height:400px)]:gap-1.5">
            {rulesSummary(words).map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button size="compact" onClick={onRestart}>
              Start over
            </Button>
            <Button size="compact" variant="primary" onClick={onPlay}>
              Play the puzzle
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div
            className="mx-auto flex h-28 w-full max-w-xl shrink-0 flex-col gap-0.5 rounded-lg border border-line bg-panel px-3 py-1 [@media(min-height:400px)]:h-32 [@media(min-height:400px)]:gap-1 [@media(min-height:400px)]:py-2"
            aria-live="polite"
            onClick={coach.go === null ? undefined : advance}
          >
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-sm leading-snug text-ink min-[480px]:text-lg [@media(max-height:399px)]:text-[0.8125rem] [@media(max-height:399px)]:leading-tight">
                <Marked
                  text={
                    coach.detail === null
                      ? coach.text
                      : `${coach.text} ${coach.detail}`
                  }
                  className={TONES[coach.tone]}
                />
              </p>
              {coach.next === 'step' && (
                <Button
                  size="compact"
                  variant="primary"
                  className={`min-w-24 shrink-0 ${nudgedAt === foundCount ? 'hint-nudge' : ''}`}
                  onClick={goOn}
                >
                  Next {app.match}
                </Button>
              )}
              {!locked &&
                coach.next === null &&
                stage >= HINT_FROM &&
                marked < 3 && (
                  <Button
                    size="compact"
                    variant={coach.tone === 'bad' ? 'primary' : 'secondary'}
                    className="min-w-24 shrink-0 whitespace-nowrap"
                    onClick={takeHint}
                  >
                    Hint
                  </Button>
                )}
            </div>
            {coach.options !== null && (
              <div
                key={`${stage}-${progress.beat}-${nudge}`}
                className={`mt-auto flex gap-1.5 ${nudge > 0 ? 'coach-nudge' : 'coach-in'}`}
              >
                {coach.options.map((option, i) => (
                  <Button
                    key={option.label}
                    size="narrow"
                    className={`min-w-0 flex-1 leading-tight [@media(max-height:399px)]:min-h-8 [@media(max-height:399px)]:py-0 [@media(max-height:399px)]:text-xs ${option.card === null ? '' : 'py-0.5'} ${tried.includes(i) ? 'text-bad line-through opacity-60' : ''} ${chosen === i ? 'coach-right' : ''}`}
                    disabled={tried.includes(i)}
                    aria-label={option.label}
                    onClick={() => pick(i, option.right)}
                  >
                    {option.card === null ? (
                      option.label
                    ) : (
                      <span className="flex flex-col items-center gap-0.5">
                        <span
                          className={`block ${option.named ? 'h-7 [@media(max-height:399px)]:h-5' : 'h-11 [@media(max-height:399px)]:h-8'}`}
                          style={{ aspectRatio: look.itemAspect }}
                        >
                          <ItemView
                            card={cardFromId(option.card)}
                            {...(option.only === null
                              ? {}
                              : { only: option.only })}
                            decorative
                            className="block h-full w-full"
                          />
                        </span>
                        {option.named && (
                          <span className="text-xs leading-none [@media(max-height:399px)]:text-[0.6875rem]">
                            {option.label}
                          </span>
                        )}
                      </span>
                    )}
                  </Button>
                ))}
              </div>
            )}
            {coach.go !== null && (
              <button
                key={nudge}
                type="button"
                className={`mt-auto cursor-pointer self-end rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-ink ${nudge > 0 ? 'coach-nudge' : ''}`}
              >
                {coach.go} <span aria-hidden="true">›</span>
              </button>
            )}
            {coach.lines.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-2 text-xs leading-tight min-[480px]:text-sm [@media(max-height:399px)]:text-[0.6875rem]">
                {coach.lines.map((line) => (
                  <div key={line.label} className="contents">
                    <dt className="text-muted">{line.label}</dt>
                    <dd
                      className={
                        line.kind === 'fail'
                          ? 'font-bold text-bad'
                          : 'font-bold text-ink'
                      }
                    >
                      {line.relation !== null && (
                        <span
                          className={`mr-1.5 inline-block rounded border px-1 text-[0.625rem] leading-[1.3] tracking-wide uppercase ${RELATIONS[line.relation]}`}
                        >
                          {line.relation}
                        </span>
                      )}
                      {line.text}{' '}
                      <span className={line.kind === 'pass' ? 'text-ok' : ''}>
                        {MARKS[line.kind]}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {coach.note !== null && (
              <p className="text-xs leading-snug font-semibold text-muted min-[480px]:text-sm">
                {coach.note}
              </p>
            )}
            {hintNote && (
              <p className="text-xs leading-snug text-muted [@media(max-height:399px)]:hidden">
                In a timed puzzle, each hint adds {HINT_PENALTY_MS / 1000}{' '}
                seconds.
              </p>
            )}
          </div>

          <PlayArea
            state={game.state}
            timer={game.timer}
            onTap={locked ? () => setNudge(nudge + 1) : tapBoard}
            hidden={stageHidden(stage)}
            dimmed={coach.dim}
            pulsing={coach.pulse}
          />
        </>
      )}
    </div>
  );
};

/**
 * The walkthrough: a whole puzzle with no timer, played one match per step, with a coach above
 * the board. The board is dealt three items at a time. The first matches are marked on the
 * board and the coach says why each is a match; later fewer items are marked and the coach says
 * how to reason about the missing ones, and it checks every wrong guess one property at a time.
 * Start over, on its last page, plays it again from the first deal. It never talks to the
 * server.
 */
export const Walkthrough = (props: WalkthroughProps) => {
  const [run, setRun] = useState(0);
  return (
    <WalkthroughRun key={run} {...props} onRestart={() => setRun(run + 1)} />
  );
};
