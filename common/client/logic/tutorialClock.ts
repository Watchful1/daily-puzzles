// The tutorial's clock as a pure reducer over one story. Playing advances `elapsedMs` along the
// story's timeline. Picking a scene by hand makes that scene loop until the player moves on. With reduced
// motion nothing advances by itself and the player steps through the timeline instead.
import type { Story } from './tutorialStory.ts';
import { sceneEndMs, sceneStartMs, timelineIndexAt } from './tutorialStory.ts';

export type ClockState = {
  elapsedMs: number;
  running: boolean;
  /** True when the player chose this scene: it repeats instead of moving on. */
  looping: boolean;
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
  running: !reducedMotion,
  looping: false,
  reducedMotion,
});

export type Clock = {
  reducer: (state: ClockState, action: ClockAction) => ClockState;
  currentSceneIndex: (state: ClockState) => number;
  isFinished: (state: ClockState) => boolean;
};

/** The clock of one story: its reducer and what its states mean. */
export const clockFor = (story: Story): Clock => {
  const lastScene = story.scenes.length - 1;
  const lastStep = story.timeline.length - 1;

  const currentSceneIndex = (state: ClockState): number =>
    story.timeline[timelineIndexAt(story, state.elapsedMs)]?.sceneIndex ?? 0;

  const isFinished = (state: ClockState): boolean =>
    state.elapsedMs >= story.totalMs;

  /** Jumps to a scene. The closing card rests; an example scene plays, and loops by choice. */
  const seek = (state: ClockState, sceneIndex: number): ClockState => {
    const index = Math.min(lastScene, Math.max(0, sceneIndex));
    if (index === lastScene) {
      return {
        ...state,
        elapsedMs: state.reducedMotion
          ? sceneStartMs(story, index)
          : story.totalMs,
        running: false,
        looping: false,
      };
    }
    return {
      ...state,
      elapsedMs: sceneStartMs(story, index),
      running: !state.reducedMotion,
      looping: true,
    };
  };

  const stepTo = (state: ClockState, timelineIndex: number): ClockState => {
    const item = story.timeline[Math.min(lastStep, Math.max(0, timelineIndex))];
    return {
      ...state,
      elapsedMs: item?.startMs ?? 0,
      running: false,
      looping: false,
    };
  };

  const tick = (state: ClockState, dtMs: number): ClockState => {
    if (!state.running || state.reducedMotion || dtMs <= 0) return state;
    const next = state.elapsedMs + dtMs;
    if (state.looping) {
      const scene = currentSceneIndex(state);
      const start = sceneStartMs(story, scene);
      const length = sceneEndMs(story, scene) - start;
      return { ...state, elapsedMs: start + ((next - start) % length) };
    }
    if (next >= story.totalMs) {
      return { ...state, elapsedMs: story.totalMs, running: false };
    }
    return { ...state, elapsedMs: next };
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
          running: false,
          looping: false,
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

  return { reducer, currentSceneIndex, isFinished };
};
