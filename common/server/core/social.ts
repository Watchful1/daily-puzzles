// The explicit actions a finished player can take on Reddit: calling out a friend and joining the
// subreddit. Each posts or subscribes as the player, only when called from its own endpoint.
import type { ChallengeResponse } from '../../shared/api.ts';
import {
  challengeCommentText,
  formatTime,
  normalizeUsername,
} from '../../shared/format.ts';
import {
  challengesLeft,
  claimChallenge,
  confirmChallenge,
  finishedTimeOf,
  readOutgoing,
  releaseChallenge,
  settleIfAlreadyFinished,
  toChallengeInfo,
} from './challenges.ts';
import type { StoredChallenge } from './challenges.ts';
import { readAttempt } from './game.ts';
import type { MessageInput } from './game.ts';
import { hiddenKey, joinedKey, mutedKey, timerHiddenKey } from './keys.ts';
import { logError } from './log.ts';
import type { UserActions } from './redditActions.ts';
import { MAX_CHALLENGES_PER_PUZZLE } from '../../shared/constants.ts';
import { fail, succeed } from './types.ts';
import type { Deps, Player, PuzzleRef, Result } from './types.ts';

/**
 * Subscribes the player to the subreddit and remembers it (Reddit cannot be asked whether
 * someone is subscribed). Repeating it does nothing. A Reddit failure changes nothing.
 */
export const joinSubreddit = async (
  deps: Deps,
  input: { player: Player | null; subscribe: UserActions['subscribe'] }
): Promise<Result<{ status: 'ok' }>> => {
  const { player } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to join the subreddit');
  if ((await deps.store.hGet(joinedKey, player.id)) === '1') {
    return succeed({ status: 'ok' });
  }
  try {
    await input.subscribe();
  } catch (error) {
    logError('join', error, { user: player.id });
    return fail(
      503,
      'retry',
      "Reddit didn't accept that. Please try again. Nothing was changed."
    );
  }
  await deps.store.hSet(joinedKey, { [player.id]: '1' });
  return succeed({ status: 'ok' });
};

/**
 * Posts a top-level comment as the player calling out another user, and stores the challenge.
 * The text is built from current data and posted only if it equals the `preview` the player
 * confirmed (otherwise the failure's `detail` carries the new text). If the challenged user
 * has already finished the puzzle, nothing is posted until the player has been told so and sent
 * `confirmed`; then the outcome is settled, and the app replies, straight away.
 */
export const sendChallenge = async (
  deps: Deps,
  input: {
    player: Player | null;
    puzzle: PuzzleRef;
    /** The post the comment goes on. */
    postId: string;
    username: string;
    message: MessageInput;
    preview: string;
    /** The player knows the user has already finished and wants to post anyway. */
    confirmed: boolean;
    postTopLevelComment: UserActions['postTopLevelComment'];
  }
): Promise<Result<ChallengeResponse>> => {
  const { player, puzzle } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to challenge a friend');

  const stored = await readAttempt(deps, puzzle, player.id);
  if (!stored || stored.timeMs === null) {
    return fail(
      409,
      'not_started',
      'Finish the puzzle before challenging a friend'
    );
  }
  const friend = normalizeUsername(input.username);
  if (friend === null) {
    return fail(
      400,
      'bad_request',
      'A Reddit username has 3 to 20 letters, digits, _ or -'
    );
  }
  const lower = friend.toLowerCase();
  if (lower === player.name.toLowerCase()) {
    return fail(400, 'bad_request', 'You cannot challenge yourself');
  }

  const outgoing = await readOutgoing(deps, puzzle, player.id);
  if (outgoing.some((record) => record.challenged === lower)) {
    return fail(
      409,
      'already_challenged',
      `You have already challenged u/${friend} on this puzzle`
    );
  }
  if (outgoing.length >= MAX_CHALLENGES_PER_PUZZLE) {
    return fail(
      409,
      'challenge_limit',
      `You can challenge ${MAX_CHALLENGES_PER_PUZZLE} players per puzzle`
    );
  }

  let exists: boolean;
  try {
    exists = await deps.reddit.userExists(friend);
  } catch (error) {
    logError('challenge', error, {
      user: player.id,
      to: friend,
      what: 'lookup',
    });
    return fail(
      503,
      'retry',
      "Reddit didn't answer. Please try again. Nothing was changed."
    );
  }
  if (!exists) {
    return fail(400, 'unknown_user', `There is no Reddit user u/${friend}`);
  }

  if (!input.confirmed) {
    const theirTimeMs = await finishedTimeOf(deps, puzzle, lower);
    if (theirTimeMs !== null) {
      return fail(
        409,
        'already_finished',
        `u/${friend} already finished this puzzle in ${formatTime(theirTimeMs)}`,
        String(theirTimeMs)
      );
    }
  }

  const text = challengeCommentText(deps.app, {
    friend,
    puzzleNumber: puzzle.number,
    timeMs: stored.timeMs,
    hints: stored.hints,
    message: input.message,
  });
  if (text !== input.preview) {
    return fail(
      409,
      'share_changed',
      'The comment changed since you looked at it. Check it and try again.',
      text
    );
  }

  const record: StoredChallenge = {
    challengerId: player.id,
    challengerName: player.name,
    challenged: lower,
    challengedName: friend,
    timeMs: stored.timeMs,
    hints: stored.hints,
    commentId: '',
    createdAt: deps.now(),
    result: 'pending',
    theirTimeMs: null,
    theirHints: 0,
  };
  const claim = await claimChallenge(deps, puzzle, record);
  if (claim.status === 'duplicate') {
    return fail(
      409,
      'already_challenged',
      `You have already challenged u/${friend} on this puzzle`
    );
  }
  if (claim.status === 'limit') {
    return fail(
      409,
      'challenge_limit',
      `You can challenge ${MAX_CHALLENGES_PER_PUZZLE} players per puzzle`
    );
  }

  let commentId: string;
  try {
    commentId = await input.postTopLevelComment({
      postId: input.postId,
      text,
    });
  } catch (error) {
    await releaseChallenge(deps, puzzle, record);
    logError('challenge', error, {
      user: player.id,
      to: friend,
      post: input.postId,
      what: 'comment',
    });
    return fail(
      409,
      'share_unavailable',
      "Reddit didn't accept the comment. Try again later."
    );
  }
  const posted = await confirmChallenge(deps, puzzle, record, commentId);
  await settleIfAlreadyFinished(deps, puzzle, posted);

  const after = await readOutgoing(deps, puzzle, player.id);
  return succeed({
    status: 'ok',
    challenges: await toChallengeInfo(deps, after),
    challengesLeft: challengesLeft(after),
  });
};

/** Remembers whether the player has the sounds off, so the choice follows them to any device. */
export const saveSoundChoice = async (
  deps: Deps,
  input: { player: Player | null; muted: boolean }
): Promise<Result<{ status: 'ok' }>> => {
  const { player } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to save this');
  await deps.store.hSet(mutedKey, { [player.id]: input.muted ? '1' : '0' });
  return succeed({ status: 'ok' });
};

/** Remembers whether the player has the timer hidden while playing, on any device. */
export const saveTimerChoice = async (
  deps: Deps,
  input: { player: Player | null; hidden: boolean }
): Promise<Result<{ status: 'ok' }>> => {
  const { player } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to save this');
  await deps.store.hSet(timerHiddenKey, {
    [player.id]: input.hidden ? '1' : '0',
  });
  return succeed({ status: 'ok' });
};

/**
 * Hides the player's name on every leaderboard, or shows it again. Their rows stay, with their
 * place and time; other players are sent them as "Hidden player" with no avatar.
 */
export const saveLeaderboardChoice = async (
  deps: Deps,
  input: { player: Player | null; hidden: boolean }
): Promise<Result<{ status: 'ok'; hidden: boolean }>> => {
  const { player } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to save this');
  if (input.hidden) await deps.store.hSet(hiddenKey, { [player.id]: '1' });
  else await deps.store.hDel(hiddenKey, [player.id]);
  return succeed({ status: 'ok', hidden: input.hidden });
};
