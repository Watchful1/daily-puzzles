// The tutorial's clock as a pure reducer over one story. Playing advances `elapsedMs` along the
// story's timeline to the end of the scene it is in, where it holds for HOLD_MS and then goes on
// to the next scene, unless the player moves on sooner. With reduced motion nothing advances by
// itself and the player steps through the timeline instead.
import type { Story } from './tutorialStory.ts';
import { sceneEndMs, sceneStartMs, timelineIndexAt } from './tutorialStory.ts';

/** How long an example scene rests on its last frame before the next scene starts. */
export const HOLD_MS = 5000;

export type ClockState = {
  elapsedMs: number;
  /** How long the scene has rested on its last frame; zero until it gets there. */
  heldMs: number;
  running: boolean;
  reducedMotion: boolean;
};

export type ClockAction =
  | { type: 'tick'; dtMs: number }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'toggle' }
  | { type: 'replay' }
  | { type: 'finish' }
  | { type: 'seekScene'; sceneIndex: number }
  | { type: 'nextScene' }
  | { type: 'prevScene' }
  | { type: 'nextStep' }
  | { type: 'prevStep' }
  | { type: 'setReducedMotion'; reducedMotion: boolean };

export const initialClock = (reducedMotion: boolean): ClockState => ({
  elapsedMs: 0,
  heldMs: 0,
  running: !reducedMotion,
  reducedMotion,
});

export type Clock = {
  reducer: (state: ClockState, action: ClockAction) => ClockState;
  currentSceneIndex: (state: ClockState) => number;
  isFinished: (state: ClockState) => boolean;
  /** True when an example scene has played to its end and rests there before the next one. */
  isHeld: (state: ClockState) => boolean;
};

/** The clock of one story: its reducer and what its states mean. */
export const clockFor = (story: Story): Clock => {
  const lastScene = story.scenes.length - 1;
  const lastStep = story.timeline.length - 1;

  const currentSceneIndex = (state: ClockState): number =>
    story.timeline[timelineIndexAt(story, state.elapsedMs)]?.sceneIndex ?? 0;

  const isFinished = (state: ClockState): boolean =>
    state.elapsedMs >= story.totalMs;

  /** Where an example scene holds: its last moment, still inside the scene. */
  const holdMs = (sceneIndex: number): number =>
    sceneEndMs(story, sceneIndex) - 1;

  const isHeld = (state: ClockState): boolean => {
    const scene = currentSceneIndex(state);
    return (
      !state.reducedMotion &&
      scene < lastScene &&
      state.elapsedMs >= holdMs(scene)
    );
  };

  /**
   * Jumps to a scene. The closing card rests. An example scene starts from its beginning, and
   * plays unless the player had paused.
   */
  const seek = (state: ClockState, sceneIndex: number): ClockState => {
    const index = Math.min(lastScene, Math.max(0, sceneIndex));
    if (index === lastScene) {
      return {
        ...state,
        elapsedMs: state.reducedMotion
          ? sceneStartMs(story, index)
          : story.totalMs,
        heldMs: 0,
        running: false,
      };
    }
    return {
      ...state,
      elapsedMs: sceneStartMs(story, index),
      heldMs: 0,
      running: !state.reducedMotion && (state.running || isFinished(state)),
    };
  };

  const stepTo = (state: ClockState, timelineIndex: number): ClockState => {
    const item = story.timeline[Math.min(lastStep, Math.max(0, timelineIndex))];
    return {
      ...state,
      elapsedMs: item?.startMs ?? 0,
      heldMs: 0,
      running: false,
    };
  };

  const tick = (state: ClockState, dtMs: number): ClockState => {
    if (!state.running || state.reducedMotion || dtMs <= 0) return state;
    const next = state.elapsedMs + dtMs;
    const scene = currentSceneIndex(state);
    if (scene === lastScene) {
      return next >= story.totalMs
        ? { ...state, elapsedMs: story.totalMs, running: false }
        : { ...state, elapsedMs: next };
    }
    const hold = holdMs(scene);
    if (next < hold) return { ...state, elapsedMs: next };
    const heldMs = state.heldMs + (next - hold);
    if (heldMs < HOLD_MS) return { ...state, elapsedMs: hold, heldMs };
    // The closing card is played through when the tutorial reaches it by itself.
    return scene + 1 === lastScene
      ? { ...state, elapsedMs: sceneStartMs(story, lastScene), heldMs: 0 }
      : seek(state, scene + 1);
  };

  const reducer = (state: ClockState, action: ClockAction): ClockState => {
    switch (action.type) {
      case 'tick':
        return tick(state, action.dtMs);
      case 'play':
        if (state.reducedMotion) return state;
        if (isFinished(state)) return initialClock(false);
        return { ...state, running: true };
      case 'pause':
        return { ...state, running: false };
      case 'toggle':
        return reducer(state, { type: state.running ? 'pause' : 'play' });
      case 'replay':
        return initialClock(state.reducedMotion);
      case 'finish':
        return {
          ...state,
          elapsedMs: state.reducedMotion
            ? (story.timeline[lastStep]?.startMs ?? 0)
            : story.totalMs,
          heldMs: 0,
          running: false,
        };
      case 'seekScene':
        return seek(state, action.sceneIndex);
      case 'nextScene':
        return seek(state, currentSceneIndex(state) + 1);
      case 'prevScene':
        return seek(state, currentSceneIndex(state) - 1);
      case 'nextStep':
        return stepTo(state, timelineIndexAt(story, state.elapsedMs) + 1);
      case 'prevStep':
        return stepTo(state, timelineIndexAt(story, state.elapsedMs) - 1);
      case 'setReducedMotion':
        if (action.reducedMotion === state.reducedMotion) return state;
        return action.reducedMotion
          ? stepTo(
              { ...state, reducedMotion: true },
              timelineIndexAt(story, state.elapsedMs)
            )
          : { ...state, reducedMotion: false, running: !isFinished(state) };
    }
  };

  return { reducer, currentSceneIndex, isFinished, isHeld };
};
