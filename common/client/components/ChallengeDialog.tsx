import { useId, useReducer, useState } from 'react';
import type { ChallengeInfo } from '../../shared/api.ts';
import { MAX_CHALLENGES_PER_PUZZLE } from '../../shared/constants.ts';
import { challengeCommentText } from '../../shared/format.ts';
import { errorCode, errorDetail, errorMessage, sendChallenge } from '../api.ts';
import { useApp } from '../hooks/useApp.ts';
import { useViewport } from '../hooks/useViewport.ts';
import { checkChallengeName } from '../logic/challenges.ts';
import {
  CHANGED_NOTICE,
  MESSAGE_FIELD_MIN_HEIGHT,
  canPost,
  challengeFailure,
  messageForRequest,
  postButtonLabel,
  postFlowReduce,
  postFlowStart,
} from '../logic/postFlow.ts';
import { Button } from './Button.tsx';
import { CommentPreview, MessageField } from './DialogParts.tsx';
import { Modal } from './Modal.tsx';

type ChallengeDialogProps = {
  username: string;
  puzzleNumber: number;
  /** The player's own time, which the comment quotes. */
  timeMs: number;
  /** How many hints that time includes. */
  hints: number;
  /** The challenges already sent on this puzzle. */
  challenges: readonly ChallengeInfo[];
  challengesLeft: number;
  onClose: () => void;
  /** The challenge was posted: the server's new list and the count left. */
  onSent: (
    challenges: ChallengeInfo[],
    challengesLeft: number,
    friend: string
  ) => void;
  /** The comment changed under the player, so the screen's numbers are out of date. */
  onStale: () => void;
};

/**
 * "Challenge a friend": a username, an optional message and the exact comment. The challenge is
 * posted only when the player presses "Post challenge as me", and when the challenged user has
 * already finished, only after the player is told so and presses "Post anyway".
 */
export const ChallengeDialog = ({
  username,
  puzzleNumber,
  timeMs,
  hints,
  challenges,
  challengesLeft,
  onClose,
  onSent,
  onStale,
}: ChallengeDialogProps) => {
  const app = useApp();
  const [friend, setFriend] = useState('');
  const [message, setMessage] = useState('');
  const [flow, dispatch] = useReducer(postFlowReduce, postFlowStart);
  const nameId = useId();
  const nameNoteId = useId();
  const { height } = useViewport();
  const [tallest, setTallest] = useState(height);
  if (height > tallest) setTallest(height);
  const withMessage = tallest >= MESSAGE_FIELD_MIN_HEIGHT;
  // A short view gets smaller text and buttons so the dialog still fits.
  const short = !withMessage;

  const check = checkChallengeName(
    friend,
    username,
    challenges.map((challenge) => challenge.username)
  );
  const name = check.status === 'ok' ? check.name : null;
  const preview =
    name === null
      ? null
      : (flow.serverText ??
        challengeCommentText(app, {
          friend: name,
          puzzleNumber,
          timeMs,
          hints,
          message: messageForRequest(message),
        }));
  const posting = flow.phase === 'posting';

  const post = async () => {
    if (name === null || preview === null || !canPost(flow, true)) return;
    const confirmed = flow.notice?.kind === 'finished';
    dispatch({ type: 'submit' });
    try {
      const response = await sendChallenge(
        name,
        messageForRequest(message),
        preview,
        confirmed
      );
      onSent(response.challenges, response.challengesLeft, name);
    } catch (error) {
      const failure = challengeFailure(
        {
          code: errorCode(error),
          detail: errorDetail(error),
          message: errorMessage(error),
        },
        name,
        timeMs
      );
      if (failure.kind === 'changed') {
        dispatch({ type: 'changed', text: failure.text });
        onStale();
      } else if (failure.kind === 'finished') {
        dispatch({ type: 'finished', message: failure.message });
      } else {
        dispatch({ type: 'failed', message: failure.message });
      }
    }
  };

  const nameNote =
    check.status === 'invalid' ||
    check.status === 'self' ||
    check.status === 'repeat'
      ? check.message
      : null;

  return (
    <Modal
      title="Challenge a friend"
      onClose={() => {
        if (!posting) onClose();
      }}
    >
      <div className={`flex flex-col text-sm ${short ? 'gap-1' : 'gap-1.5'}`}>
        <p className={short ? 'text-[11px] leading-[14px]' : 'text-xs'}>
          This posts a <strong>public comment</strong> from your own Reddit
          account (u/{username}) that mentions that user, who will be notified.
          When they finish, the app replies with the result.
        </p>
        <label htmlFor={nameId} className="flex flex-col gap-0.5">
          <span className="flex justify-between gap-2 text-xs font-semibold">
            <span>Reddit username</span>
            <span className="font-normal text-muted">
              {challengesLeft} of {MAX_CHALLENGES_PER_PUZZLE} challenges left
            </span>
          </span>
        </label>
        <input
          id={nameId}
          type="text"
          value={friend}
          disabled={posting}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="u/username"
          aria-invalid={nameNote !== null}
          aria-describedby={nameNote === null ? undefined : nameNoteId}
          onChange={(event) => {
            setFriend(event.target.value);
            dispatch({ type: 'edit' });
          }}
          className="min-h-9 rounded-lg border border-line bg-page px-2 text-sm text-ink"
        />
        {nameNote !== null && (
          <p id={nameNoteId} className="text-xs font-semibold text-bad">
            {nameNote}
          </p>
        )}
        {flow.notice?.kind === 'changed' && (
          <p role="alert" className="text-xs font-semibold text-bad">
            {CHANGED_NOTICE}
          </p>
        )}
        {preview === null ? (
          <p className="rounded-lg border-l-4 border-line bg-page p-2 text-xs text-muted">
            Enter a username to see the comment.
          </p>
        ) : (
          <CommentPreview
            small={short}
            text={preview}
            label="The comment that will be posted"
          />
        )}
        {withMessage && (
          <MessageField
            value={message}
            disabled={posting}
            onChange={(value) => {
              setMessage(value);
              dispatch({ type: 'edit' });
            }}
          />
        )}
        {(flow.notice?.kind === 'error' ||
          flow.notice?.kind === 'finished') && (
          <p role="alert" className="text-xs font-semibold text-bad">
            {flow.notice.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            size={short ? 'text' : 'compact'}
            onClick={onClose}
            disabled={posting}
          >
            Cancel
          </Button>
          <Button
            size={short ? 'text' : 'compact'}
            variant="primary"
            onClick={() => void post()}
            disabled={posting || preview === null}
          >
            {postButtonLabel(flow, 'Post challenge as me')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
