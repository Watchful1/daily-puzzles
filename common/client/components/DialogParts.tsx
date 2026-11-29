import { useId } from 'react';
import { MAX_MESSAGE_LENGTH } from '../../shared/constants.ts';
import {
  limitMessage,
  messageLength,
  previewParagraphs,
} from '../logic/postFlow.ts';

type MessageFieldProps = {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
};

/** The optional one-line message, with a live character count. */
export const MessageField = ({
  value,
  onChange,
  disabled,
}: MessageFieldProps) => {
  const counterId = useId();
  return (
    <label className="flex flex-col gap-0.5 text-xs font-semibold">
      <span className="flex justify-between gap-2">
        <span>Message (optional)</span>
        <span
          id={counterId}
          className="font-normal text-muted tabular-nums"
          aria-label={`${messageLength(value)} of ${MAX_MESSAGE_LENGTH} characters`}
        >
          {messageLength(value)}/{MAX_MESSAGE_LENGTH}
        </span>
      </span>
      <input
        type="text"
        value={value}
        disabled={disabled}
        autoComplete="off"
        aria-describedby={counterId}
        onChange={(event) => onChange(limitMessage(event.target.value))}
        className="min-h-9 rounded-lg border border-line bg-page px-2 text-sm font-normal text-ink"
      />
    </label>
  );
};

type CommentPreviewProps = {
  text: string;
  label: string;
  /** Smaller text, for a view too short for the usual size. */
  small?: boolean;
};

/** The comment as it will appear, one paragraph per line of the text. */
export const CommentPreview = ({
  text,
  label,
  small = false,
}: CommentPreviewProps) => (
  <blockquote
    aria-label={label}
    className={`flex flex-col gap-1 rounded-lg border-l-4 border-accent bg-page p-2 break-words ${small ? 'text-xs' : 'text-sm'}`}
  >
    {previewParagraphs(text).map((paragraph, i) => (
      <p key={i}>{paragraph}</p>
    ))}
  </blockquote>
);
