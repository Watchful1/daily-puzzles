import { useReducer, useState } from 'react';
import { shareCommentText } from '../../shared/format.ts';
import type { ShareTextInput } from '../../shared/format.ts';
import { errorCode, errorDetail, errorMessage, shareTime } from '../api.ts';
import { useApp } from '../hooks/useApp.ts';
import { useViewport } from '../hooks/useViewport.ts';
import {
  CHANGED_NOTICE,
  MESSAGE_FIELD_MIN_HEIGHT,
  canPost,
  messageForRequest,
  postButtonLabel,
  postFlowReduce,
  postFlowStart,
  shareFailure,
} from '../logic/postFlow.ts';
import { Button } from './Button.tsx';
import { CommentPreview, MessageField } from './DialogParts.tsx';
import { Modal } from './Modal.tsx';

type ShareDialogProps = {
  username: string;
  /** What the comment is built from, with the message left to the dialog. */
  input: Omit<ShareTextInput, 'message'>;
  onClose: () => void;
  /** The comment was posted (or the player had already posted it). */
  onShared: () => void;
  /** Reddit cannot take a comment on this post. */
  onUnavailable: () => void;
  /** The comment changed under the player, so the screen's numbers are out of date. */
  onStale: () => void;
};

/**
 * "Share my result": shows the exact comment, lets the player add a message, and posts only
 * when they press "Post comment as me". If the rank moved since the screen last loaded, the
 * server's new text replaces the preview and the player has to confirm again.
 */
export const ShareDialog = ({
  username,
  input,
  onClose,
  onShared,
  onUnavailable,
  onStale,
}: ShareDialogProps) => {
  const app = useApp();
  const [message, setMessage] = useState('');
  const [flow, dispatch] = useReducer(postFlowReduce, postFlowStart);
  // Once the message field has been offered it stays, even if the on-screen keyboard shrinks
  // the view.
  const { height } = useViewport();
  const [tallest, setTallest] = useState(height);
  if (height > tallest) setTallest(height);
  const withMessage = tallest >= MESSAGE_FIELD_MIN_HEIGHT;
  // A short view gets smaller text and buttons so the dialog still fits.
  const short = !withMessage;

  const preview =
    flow.serverText ??
    shareCommentText(app, { ...input, message: messageForRequest(message) });
  const posting = flow.phase === 'posting';

  const post = async () => {
    if (!canPost(flow, true)) return;
    dispatch({ type: 'submit' });
    try {
      await shareTime(messageForRequest(message), preview);
      onShared();
    } catch (error) {
      const failure = shareFailure({
        code: errorCode(error),
        detail: errorDetail(error),
        message: errorMessage(error),
      });
      if (failure.kind === 'changed') {
        dispatch({ type: 'changed', text: failure.text });
        onStale();
      } else if (failure.kind === 'already_shared') {
        onShared();
      } else if (failure.kind === 'unavailable') {
        onUnavailable();
      } else {
        dispatch({ type: 'failed', message: failure.message });
      }
    }
  };

  return (
    <Modal
      title="Share my result"
      onClose={() => {
        if (!posting) onClose();
      }}
    >
      <div className={`flex flex-col text-sm ${short ? 'gap-1' : 'gap-1.5'}`}>
        <p className={short ? 'text-[11px] leading-[14px]' : 'text-xs'}>
          This posts a <strong>public comment</strong> from your own Reddit
          account (u/{username}) as a reply to the pinned comment on this post.
          Nothing is posted until you press the button.
        </p>
        {flow.notice?.kind === 'changed' && (
          <p role="alert" className="text-xs font-semibold text-bad">
            {CHANGED_NOTICE}
          </p>
        )}
        <CommentPreview
          small={short}
          text={preview}
          label="The comment that will be posted"
        />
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
        {flow.notice?.kind === 'error' && (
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
            disabled={posting}
          >
            {postButtonLabel(flow, 'Post comment as me')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
