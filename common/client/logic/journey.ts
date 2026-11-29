// The Devvit Journeys map: which game events become which journey calls. Pure; src/client/
// telemetry.ts runs the calls.
//
//   App.Ready            once, when the first screen is interactive
//   Journey.Start        the player presses Play on a ranked attempt (logged in)
//   Journey.Progress     each tern found, progress = found / 6, action "tern_found"
//   Journey.Interaction  a wrong guess ("wrong_guess") or the rules opened ("tutorial_opened")
//                        while a journey is active
//   Journey.End          the server confirms the sixth tern: complete, a win, score = time in ms
//
// Practice and logged-out play send nothing but App.Ready, and nothing is sent while no journey
// is active (for example after a reload that lost the journey).
import { TERNS_PER_BOARD } from '../../shared/cards.ts';

/** The most wrong-guess and rules events sent in one journey, to keep the event volume low. */
export const MAX_INTERACTIONS_PER_JOURNEY = 8;

export type JourneyState = {
  /** True between Journey.Start (or a journey kept across a reload) and Journey.End. */
  active: boolean;
  /** The highest progress count sent in this journey. */
  progressSent: number;
  interactionsSent: number;
};

export type JourneyEvent =
  /** The player pressed Play. `ranked` is false for logged-out players. */
  | { type: 'play'; ranked: boolean }
  /** A tern was found; `found` is how many the player now has. */
  | { type: 'tern_found'; found: number }
  | { type: 'wrong_guess' }
  | { type: 'tutorial_opened' }
  /** The server confirmed the completion. */
  | { type: 'completed'; timeMs: number };

export type JourneyCall =
  | { kind: 'start' }
  | { kind: 'progress'; progress: number; action: string }
  | { kind: 'interaction'; action: string }
  | { kind: 'end'; complete: boolean; win: boolean; score: number };

export type JourneyStep = { state: JourneyState; calls: JourneyCall[] };

export const initialJourneyState = (active: boolean): JourneyState => ({
  active,
  progressSent: 0,
  interactionsSent: 0,
});

const none = (state: JourneyState): JourneyStep => ({ state, calls: [] });

const interaction = (state: JourneyState, action: string): JourneyStep => {
  if (!state.active || state.interactionsSent >= MAX_INTERACTIONS_PER_JOURNEY) {
    return none(state);
  }
  return {
    state: { ...state, interactionsSent: state.interactionsSent + 1 },
    calls: [{ kind: 'interaction', action }],
  };
};

/** The calls to make for `event`, and the journey state afterwards. */
export const nextJourney = (
  state: JourneyState,
  event: JourneyEvent
): JourneyStep => {
  switch (event.type) {
    case 'play':
      if (!event.ranked || state.active) return none(state);
      return {
        state: initialJourneyState(true),
        calls: [{ kind: 'start' }],
      };
    case 'tern_found': {
      const found = Math.min(event.found, TERNS_PER_BOARD);
      if (!state.active || found <= state.progressSent) return none(state);
      return {
        state: { ...state, progressSent: found },
        calls: [
          {
            kind: 'progress',
            progress: found / TERNS_PER_BOARD,
            action: 'tern_found',
          },
        ],
      };
    }
    case 'wrong_guess':
      return interaction(state, 'wrong_guess');
    case 'tutorial_opened':
      return interaction(state, 'tutorial_opened');
    case 'completed':
      if (!state.active) return none(state);
      return {
        state: { ...state, active: false },
        calls: [
          { kind: 'end', complete: true, win: true, score: event.timeMs },
        ],
      };
  }
};
