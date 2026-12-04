import type { ChallengeInfo, IncomingChallenge } from '../../shared/api.ts';
import {
  fastestFirst,
  incomingResult,
  outgoingLine,
} from '../logic/challenges.ts';
import { Avatar } from './Avatar.tsx';
import { Button } from './Button.tsx';
import { Modal } from './Modal.tsx';

/** The most incoming challenges listed; the rest are counted, so the dialog never grows. */
const MAX_INCOMING_LISTED = 3;

type ChallengesDialogProps = {
  timeMs: number;
  incoming: readonly IncomingChallenge[];
  challenges: readonly ChallengeInfo[];
  onClose: () => void;
};

/** Every challenge on this puzzle: how the player did against those they got, and those they sent. */
export const ChallengesDialog = ({
  timeMs,
  incoming,
  challenges,
  onClose,
}: ChallengesDialogProps) => {
  const listed = fastestFirst(incoming).slice(0, MAX_INCOMING_LISTED);
  const hidden = incoming.length - listed.length;
  return (
    <Modal title="Challenges" onClose={onClose}>
      <div className="flex flex-col gap-2 text-sm">
        {listed.length > 0 && (
          <section aria-label="Challenges you got">
            <h3 className="text-xs font-semibold text-muted">Challenged you</h3>
            <ul className="flex flex-col gap-0.5">
              {listed.map((challenge) => (
                <li
                  key={challenge.username}
                  className="flex items-start gap-1.5"
                >
                  <Avatar url={challenge.avatarUrl} name={challenge.username} />
                  <span>{incomingResult(challenge, timeMs).line}</span>
                </li>
              ))}
              {hidden > 0 && <li className="text-muted">and {hidden} more</li>}
            </ul>
          </section>
        )}
        {challenges.length > 0 && (
          <section aria-label="Challenges you sent">
            <h3 className="text-xs font-semibold text-muted">You challenged</h3>
            <ul className="flex flex-col gap-0.5">
              {challenges.map((challenge) => (
                <li
                  key={challenge.username}
                  className="flex items-start gap-1.5"
                >
                  <Avatar url={challenge.avatarUrl} name={challenge.username} />
                  <span>{outgoingLine(challenge, timeMs)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex justify-end">
          <Button size="compact" variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
