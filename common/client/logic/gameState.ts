// The selection / guess state machine for one board. Pure: effects are returned, not run.
import type { CardId, Hint, TernIds } from '../../shared/api.ts';
import {
  TERNS_PER_BOARD,
  isTern,
  normalizeTern,
  ternKey,
} from '../../shared/cards.ts';

/** How long a wrong guess shakes, during which taps are ignored. */
export const SHAKE_MS = 500;

export type Notice = 'already_found';

/** Found terns with the stopwatch reading (ms) at which each was found, or null if unknown. */
export type FoundList = {
  found: readonly TernIds[];
  foundAtMs: readonly (number | null)[];
};

export type GameState = {
  board: readonly CardId[];
  /** Terns found, in the order found (the server's order once it has spoken). */
  found: TernIds[];
  /** The stopwatch reading when each tern in `found` was found; null if unknown. */
  foundAtMs: (number | null)[];
  selected: CardId[];
  /** The cards of a wrong guess while they shake. Non-null locks all taps. */
  shaking: CardId[] | null;
  /** The cards of the last wrong guess, kept until the next tap so its explanation stays up. */
  wrong: CardId[] | null;
  /** The cards of the tern found most recently, for the success animation. */
  flash: CardId[] | null;
  /** The tern found most recently, kept until the next tap so what made it a match stays up. */
  lastFound: TernIds | null;
  notice: Notice | null;
  /** The tern that was guessed again, while its "already found" notice shows. */
  noticeTern: TernIds | null;
  /** Bumps whenever flash, notice or shaking is set so effects can restart their timeouts. */
  seq: number;
  finished: boolean;
  /** The hint last taken, or null. It marks its items until its tern is found (see hints.ts). */
  hint: Hint | null;
};

export type GameAction =
  /** `atMs` is the stopwatch reading at the moment of the tap, recorded if it completes a tern. */
  | { type: 'tap'; card: CardId; atMs: number }
  | { type: 'shakeDone' }
  | { type: 'flashDone' }
  | { type: 'noticeDone' }
  /** Shows the hint the player has just taken, or the one the server has recorded. */
  | { type: 'hint'; hint: Hint | null }
  /** Applies the server's found list; `pending` are local terns the server has not seen yet. */
  | { type: 'sync'; server: FoundList; pending: readonly TernIds[] };

export type GameEffect = { type: 'guess'; tern: TernIds; atMs: number };

export type StepResult = { state: GameState; effect: GameEffect | null };

const isFinished = (found: readonly TernIds[]): boolean =>
  found.length >= TERNS_PER_BOARD;

export const initialGameState = (
  board: readonly CardId[],
  found: readonly TernIds[] = [],
  foundAtMs: readonly (number | null)[] = [],
  hint: Hint | null = null
): GameState => ({
  board,
  found: [...found],
  foundAtMs: found.map((_, i) => foundAtMs[i] ?? null),
  selected: [],
  shaking: null,
  wrong: null,
  flash: null,
  lastFound: null,
  notice: null,
  noticeTern: null,
  seq: 0,
  finished: isFinished(found),
  hint,
});

const unchanged = (state: GameState): StepResult => ({ state, effect: null });

const completeSelection = (
  state: GameState,
  selected: CardId[],
  atMs: number
): StepResult => {
  const [a, b, c] = selected;
  if (a === undefined || b === undefined || c === undefined) {
    return unchanged(state);
  }
  const tern = normalizeTern(selected);
  const key = ternKey(tern);
  if (state.found.some((f) => ternKey(f) === key)) {
    return {
      state: {
        ...state,
        selected: [],
        notice: 'already_found',
        noticeTern: tern,
        seq: state.seq + 1,
      },
      effect: null,
    };
  }
  if (isTern(a, b, c)) {
    const found = [...state.found, tern];
    return {
      state: {
        ...state,
        found,
        foundAtMs: [...state.foundAtMs, atMs],
        selected: [],
        flash: tern,
        lastFound: tern,
        finished: isFinished(found),
        seq: state.seq + 1,
      },
      effect: { type: 'guess', tern, atMs },
    };
  }
  return {
    state: {
      ...state,
      selected,
      shaking: selected,
      wrong: selected,
      seq: state.seq + 1,
    },
    effect: null,
  };
};

/** The flash without `card`, so a card the player taps shows its selected state, not the flash. */
const withoutFlash = (
  flash: CardId[] | null,
  card: CardId
): CardId[] | null => {
  if (flash === null) return null;
  const rest = flash.filter((c) => c !== card);
  return rest.length === 0 ? null : rest;
};

const tap = (current: GameState, card: CardId, atMs: number): StepResult => {
  if (current.finished || current.shaking !== null) return unchanged(current);
  if (!current.board.includes(card)) return unchanged(current);
  const state = {
    ...current,
    flash: withoutFlash(current.flash, card),
    wrong: null,
    lastFound: null,
    // A notice is about the guess before; the next tap starts a new one.
    notice: null,
    noticeTern: null,
  };
  if (state.selected.includes(card)) {
    return unchanged({
      ...state,
      selected: state.selected.filter((c) => c !== card),
    });
  }
  const selected = [...state.selected, card];
  if (selected.length < 3) return unchanged({ ...state, selected });
  return completeSelection(state, selected, atMs);
};

/**
 * Trusts the server's list and its split times, keeping only local terns that are still waiting
 * to be sent (with the local readings they were found at).
 */
export const reconcileFound = (
  local: FoundList,
  server: FoundList,
  pending: readonly TernIds[]
): { found: TernIds[]; foundAtMs: (number | null)[] } => {
  const found = [...server.found];
  const foundAtMs = found.map((_, i) => server.foundAtMs[i] ?? null);
  const seen = new Set(found.map(ternKey));
  local.found.forEach((tern, i) => {
    const key = ternKey(tern);
    if (seen.has(key)) return;
    if (pending.some((p) => ternKey(p) === key)) {
      found.push(tern);
      foundAtMs.push(local.foundAtMs[i] ?? null);
      seen.add(key);
    }
  });
  return { found, foundAtMs };
};

const sync = (
  state: GameState,
  server: FoundList,
  pending: readonly TernIds[]
): StepResult => {
  const { found, foundAtMs } = reconcileFound(state, server, pending);
  const same =
    found.length === state.found.length &&
    found.every((t, i) => {
      const other = state.found[i];
      return (
        other !== undefined &&
        ternKey(t) === ternKey(other) &&
        foundAtMs[i] === state.foundAtMs[i]
      );
    });
  if (same) return unchanged(state);
  return unchanged({
    ...state,
    found,
    foundAtMs,
    finished: isFinished(found),
  });
};

export const step = (state: GameState, action: GameAction): StepResult => {
  switch (action.type) {
    case 'tap':
      return tap(state, action.card, action.atMs);
    case 'shakeDone':
      return state.shaking === null
        ? unchanged(state)
        : unchanged({ ...state, shaking: null, selected: [] });
    case 'flashDone':
      return state.flash === null
        ? unchanged(state)
        : unchanged({ ...state, flash: null });
    case 'noticeDone':
      return state.notice === null
        ? unchanged(state)
        : unchanged({ ...state, notice: null, noticeTern: null });
    case 'hint':
      // The hint is the newer news: what the last guess showed gives way to it.
      return unchanged({
        ...state,
        hint: action.hint,
        wrong: null,
        lastFound: null,
      });
    case 'sync':
      return sync(state, action.server, action.pending);
  }
};
