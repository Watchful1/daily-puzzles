// Merges what the player did on this screen (a challenge sent, joining) with a newer GET /api/init,
// so whichever is newer wins and a refresh never undoes the player's own action.
import type { ChallengeInfo } from '../../shared/api.ts';

export type ChallengeList = {
  challenges: ChallengeInfo[];
  challengesLeft: number;
};

/** A challenge list the player's own request returned, and the local clock when it arrived. */
export type LocalChallenges = ChallengeList & { at: number };

/**
 * The list to show: the one from the player's own request if it arrived after the init response
 * (`receivedAt`, on the same clock), otherwise the init's.
 */
export const pickChallenges = (
  init: ChallengeList,
  receivedAt: number,
  local: LocalChallenges | null
): ChallengeList =>
  local !== null && local.at > receivedAt
    ? { challenges: local.challenges, challengesLeft: local.challengesLeft }
    : { challenges: init.challenges, challengesLeft: init.challengesLeft };
