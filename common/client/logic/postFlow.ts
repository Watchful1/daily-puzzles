// The states of the share and challenge dialogs, which post a public comment only after the
// player confirms the exact text shown. Pure, so the flow can be tested without a browser.
import type { ErrorCode } from '../../shared/api.ts';
import { MAX_MESSAGE_LENGTH } from '../../shared/constants.ts';
import { formatTime } from '../../shared/format.ts';

export type PostFlowState = {
  phase: 'editing' | 'posting';
  /**
   * The text the server said it would post after the comment changed under the player (their
   * rank moved). It replaces the local preview until the player edits the dialog.
   */
  serverText: string | null;
  notice:
    | { kind: 'changed' }
    | { kind: 'error'; message: string }
    /** The challenged user has already finished: the next press posts anyway. */
    | { kind: 'finished'; message: string }
    | null;
};

export type PostFlowEvent =
  | { type: 'edit' }
  | { type: 'submit' }
  | { type: 'changed'; text: string }
  | { type: 'finished'; message: string }
  | { type: 'failed'; message: string };

export const postFlowStart: PostFlowState = {
  phase: 'editing',
  serverText: null,
  notice: null,
};

/**
 * `submit` starts posting (only from editing, so a double tap posts once). `changed` swaps in
 * the server's text and asks the player to confirm again: it never posts by itself. `failed`
 * returns to editing with the reason. `finished` returns to editing with the warning that the
 * challenged user has already finished, keeping the text shown. An `edit` clears the notice and the server's text, so the
 * preview is built locally again.
 */
export const postFlowReduce = (
  state: PostFlowState,
  event: PostFlowEvent
): PostFlowState => {
  switch (event.type) {
    case 'edit':
      return state.phase === 'editing' &&
        (state.serverText !== null || state.notice !== null)
        ? postFlowStart
        : state;
    case 'submit':
      return state.phase === 'editing'
        ? { ...state, phase: 'posting', notice: null }
        : state;
    case 'changed':
      return {
        phase: 'editing',
        serverText: event.text,
        notice: { kind: 'changed' },
      };
    case 'finished':
      return {
        ...state,
        phase: 'editing',
        notice: { kind: 'finished', message: event.message },
      };
    case 'failed':
      return {
        ...state,
        phase: 'editing',
        notice: { kind: 'error', message: event.message },
      };
  }
};

/** Whether the player may press the post button. */
export const canPost = (state: PostFlowState, ready: boolean): boolean =>
  state.phase === 'editing' && ready;

/** What the post button says. */
export const postButtonLabel = (state: PostFlowState, idle: string): string =>
  state.phase === 'posting'
    ? 'Posting…'
    : state.notice?.kind === 'finished'
      ? 'Post anyway'
      : idle;

/** The message field's text cut to MAX_MESSAGE_LENGTH characters (not UTF-16 units). */
export const limitMessage = (raw: string): string =>
  Array.from(raw).slice(0, MAX_MESSAGE_LENGTH).join('');

/** The message as sent in a request: null when the field is empty. */
export const messageForRequest = (raw: string): string | null =>
  raw === '' ? null : raw;

/** The characters typed, for the live counter. */
export const messageLength = (raw: string): number => Array.from(raw).length;

/** What to do with a failed share or challenge request. */
export type PostFailure =
  | { kind: 'changed'; text: string }
  /** The player had already shared this result: treat it as done. */
  | { kind: 'already_shared' }
  /** Reddit cannot take the comment on this post: the dialog closes. */
  | { kind: 'unavailable' }
  /** The challenged user has already finished: ask before posting. */
  | { kind: 'finished'; message: string }
  | { kind: 'message'; message: string };

/** The failures of a challenge: the other kinds only happen when sharing. */
export type ChallengeFailure = Extract<
  PostFailure,
  { kind: 'changed' | 'finished' | 'message' }
>;

type FailureInput = {
  code: ErrorCode | null;
  detail: string | null;
  /** The server's or the network's own message, used when no wording is better. */
  message: string;
};

/** The failure of POST /api/share. */
export const shareFailure = ({
  code,
  detail,
  message,
}: FailureInput): PostFailure => {
  if (code === 'share_changed' && detail !== null) {
    return { kind: 'changed', text: detail };
  }
  if (code === 'already_shared') return { kind: 'already_shared' };
  if (code === 'share_unavailable') return { kind: 'unavailable' };
  if (code === 'retry') return { kind: 'message', message: 'Try again' };
  if (code === 'not_started') {
    return { kind: 'message', message: 'Finish the puzzle first.' };
  }
  if (code === 'unauthorized') {
    return { kind: 'message', message: 'Log in to Reddit to share.' };
  }
  return { kind: 'message', message };
};

/**
 * The warning that the challenged user has already finished: their time (the failure's
 * `detail`, in milliseconds) against the player's own, where it is known.
 */
export const finishedWarning = (
  name: string,
  detail: string | null,
  ownTimeMs: number
): string => {
  const theirTimeMs = detail === null ? Number.NaN : Number(detail);
  const end = 'The result will be posted as a reply straight away.';
  if (!Number.isFinite(theirTimeMs)) {
    return `u/${name} has already finished this puzzle. ${end}`;
  }
  const outcome =
    theirTimeMs < ownTimeMs
      ? 'and beat your time'
      : theirTimeMs > ownTimeMs
        ? 'slower than you'
        : 'the same as you';
  return `u/${name} already finished in ${formatTime(theirTimeMs)}, ${outcome}. ${end}`;
};

/**
 * The failure of POST /api/challenge, with `name` the user that was challenged and `ownTimeMs`
 * the player's own time.
 */
export const challengeFailure = (
  { code, detail, message }: FailureInput,
  name: string,
  ownTimeMs: number
): ChallengeFailure => {
  switch (code) {
    case 'share_changed':
      return detail === null
        ? { kind: 'message', message }
        : { kind: 'changed', text: detail };
    case 'already_finished':
      return {
        kind: 'finished',
        message: finishedWarning(name, detail, ownTimeMs),
      };
    case 'unknown_user':
      return { kind: 'message', message: 'No Reddit user with that name' };
    case 'already_challenged':
      return {
        kind: 'message',
        message: `You already challenged u/${name} on this puzzle`,
      };
    case 'challenge_limit':
      return {
        kind: 'message',
        message: 'You have used all your challenges for this puzzle',
      };
    case 'share_unavailable':
      return {
        kind: 'message',
        message: 'Reddit did not accept the comment. Try again later.',
      };
    case 'retry':
      return { kind: 'message', message: 'Try again' };
    case 'bad_request':
      return {
        kind: 'message',
        message:
          'That is not a name you can challenge. Check it and try again.',
      };
    case 'not_started':
      return { kind: 'message', message: 'Finish the puzzle first.' };
    case 'unauthorized':
      return { kind: 'message', message: 'Log in to Reddit to challenge.' };
    default:
      return { kind: 'message', message };
  }
};

/** The text above the preview after the comment changed. */
export const CHANGED_NOTICE =
  'Your rank changed, so the comment below is updated. Check it and post again.';

/** The window height from which the dialogs offer the optional message field. */
export const MESSAGE_FIELD_MIN_HEIGHT = 400;

/** The comment as the paragraphs Reddit shows (the builders put a blank line between lines). */
export const previewParagraphs = (text: string): string[] =>
  text.split('\n\n').filter((paragraph) => paragraph !== '');
