import { useState } from 'react';
import type { CardId, InitResponse, TernIds } from '../../shared/api.ts';
import type { LocalChallenges } from '../logic/live.ts';
import { pickChallenges } from '../logic/live.ts';
import type { ResultData } from '../logic/result.ts';
import { refreshedResult } from '../logic/result.ts';
import { monotonicNow } from '../clock.ts';
import { PracticeSession } from './PracticeSession.tsx';
import { ResultsScreen } from './ResultsScreen.tsx';

type ResultsFlowProps = {
  board: readonly CardId[];
  terns: readonly TernIds[];
  /** The split time of each tern in `terns`, or null if unknown. */
  foundAtMs: readonly (number | null)[];
  result: ResultData;
  /** The latest state from the server, which keeps the rank, field size, challenges and join up to date. */
  init: InitResponse;
  /** The local clock when `init` arrived. */
  receivedAt: number;
  onRefresh: () => void;
  onHowTo: () => void;
  /** Opens Reddit's login prompt, for a visitor who played logged out. */
  onLogin: () => void;
};

/**
 * The results screen, plus the unranked practice replay reachable from it. The numbers that
 * change over time come from the newest `init`; what the player did on this screen (sharing,
 * joining, sending a challenge) is kept until a newer response says the same or more.
 */
export const ResultsFlow = ({
  board,
  terns,
  foundAtMs,
  result,
  init,
  receivedAt,
  onRefresh,
  onHowTo,
  onLogin,
}: ResultsFlowProps) => {
  const [practising, setPractising] = useState(false);
  const [localShared, setLocalShared] = useState(false);
  const [localJoined, setLocalJoined] = useState(false);
  const [localChallenges, setLocalChallenges] =
    useState<LocalChallenges | null>(null);

  if (practising) {
    return (
      <PracticeSession
        board={board}
        puzzle={init.puzzle}
        onBack={() => setPractising(false)}
        onHowTo={onHowTo}
      />
    );
  }
  const current = refreshedResult(result, init);
  const { challenges, challengesLeft } = pickChallenges(
    init,
    receivedAt,
    localChallenges
  );
  return (
    <ResultsScreen
      result={current}
      board={board}
      terns={terns}
      foundAtMs={foundAtMs}
      puzzle={init.puzzle}
      username={init.username}
      shareAvailable={init.shareAvailable}
      shared={current.shared || localShared}
      joined={init.joined || localJoined}
      challenges={challenges}
      challengesLeft={challengesLeft}
      incoming={init.challengedBy}
      serverNow={init.serverNow}
      nextPuzzleAt={init.nextPuzzleAt}
      receivedAt={receivedAt}
      onShared={() => setLocalShared(true)}
      onJoined={() => setLocalJoined(true)}
      onChallengesChanged={(list) =>
        setLocalChallenges({ ...list, at: monotonicNow() })
      }
      onRefresh={onRefresh}
      onPractice={() => setPractising(true)}
      onHowTo={onHowTo}
      onLogin={onLogin}
    />
  );
};
