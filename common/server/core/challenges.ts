// Challenge a friend: a player who finished a puzzle calls out another Reddit user in a comment;
// when that user finishes, the app replies with who was faster. This module keeps the records.
// A record is stored twice, under the challenger (to count and list their challenges) and under
// the challenged username (to find them when that user finishes); the two copies change
// together.
import type { ChallengeInfo, IncomingChallenge } from '../../shared/api.ts';
import { MAX_CHALLENGES_PER_PUZZLE } from '../../shared/constants.ts';
import { challengeOutcome, challengeReplyText } from '../../shared/format.ts';
import { isRecord } from '../../shared/guards.ts';
import { readAvatars, readAvatarsByName } from './avatars.ts';
import { bestEffort } from './bestEffort.ts';
import { MAX_TRANSACTION_ATTEMPTS } from './constants.ts';
import {
  challengesByKey,
  challengesToKey,
  hintsKey,
  leaderboardKey,
  nameIdsKey,
  namesKey,
} from './keys.ts';
import { logEvent } from './log.ts';
import { parseNumber } from './parse.ts';
import { scoreTimeMs } from './score.ts';
import type { StoreOp } from './store.ts';
import type { Deps, PuzzleRef } from './types.ts';

export type StoredChallenge = {
  challengerId: string;
  challengerName: string;
  /** The challenged username, lower case: the key of the record. */
  challenged: string;
  /** The challenged username as the challenger typed it, for display and for mentions. */
  challengedName: string;
  /** The challenger's time on the puzzle. */
  timeMs: number;
  /** How many hints the challenger took. */
  hints: number;
  /** The challenge comment's id; empty while the comment is still being posted. */
  commentId: string;
  createdAt: number;
  result: ChallengeInfo['result'];
  /** The challenged player's time once they have finished. */
  theirTimeMs: number | null;
  /** How many hints the challenged player took, once they have finished. */
  theirHints: number;
};

/** How long a record without a comment id counts as "being posted" before it may be replaced. */
const POSTING_TTL_MS = 60 * 1000;

const isResult = (value: unknown): value is ChallengeInfo['result'] =>
  value === 'pending' ||
  value === 'won' ||
  value === 'lost' ||
  value === 'tied';

const parseChallenge = (text: string): StoredChallenge | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const {
    challengerId,
    challengerName,
    challenged,
    challengedName,
    timeMs,
    commentId,
    createdAt,
    result,
    theirTimeMs,
    hints,
    theirHints,
  } = parsed;
  if (
    typeof challengerId !== 'string' ||
    typeof challengerName !== 'string' ||
    typeof challenged !== 'string' ||
    typeof challengedName !== 'string' ||
    typeof timeMs !== 'number' ||
    typeof commentId !== 'string' ||
    typeof createdAt !== 'number' ||
    !isResult(result)
  ) {
    return null;
  }
  return {
    challengerId,
    challengerName,
    challenged,
    challengedName,
    timeMs,
    commentId,
    createdAt,
    result,
    theirTimeMs: typeof theirTimeMs === 'number' ? theirTimeMs : null,
    hints: typeof hints === 'number' ? hints : 0,
    theirHints: typeof theirHints === 'number' ? theirHints : 0,
  };
};

const readRecords = async (
  deps: Deps,
  key: string
): Promise<StoredChallenge[]> =>
  Object.values(await deps.store.hGetAll(key))
    .map(parseChallenge)
    .filter((record): record is StoredChallenge => record !== null)
    .sort((a, b) => a.createdAt - b.createdAt);

const readOne = async (
  deps: Deps,
  key: string,
  field: string
): Promise<StoredChallenge | null> => {
  const [stored] = await deps.store.hMGet(key, [field]);
  return stored === undefined ? null : parseChallenge(stored);
};

/** The challenges a player sent on a puzzle, including any still being posted. */
export const readOutgoing = (
  deps: Deps,
  puzzle: PuzzleRef,
  challengerId: string
): Promise<StoredChallenge[]> =>
  readRecords(deps, challengesByKey(puzzle.date, challengerId));

/** The challenges sent to a username (any case) on a puzzle. */
export const readIncoming = async (
  deps: Deps,
  puzzle: PuzzleRef,
  username: string
): Promise<StoredChallenge[]> =>
  (
    await readRecords(
      deps,
      challengesToKey(puzzle.date, username.toLowerCase())
    )
  ).filter((record) => record.commentId !== '');

/** The player's own challenges as the client sees them. Ones still being posted are left out. */
export const toChallengeInfo = async (
  deps: Deps,
  records: readonly StoredChallenge[]
): Promise<ChallengeInfo[]> => {
  const posted = records.filter((record) => record.commentId !== '');
  const avatars = await readAvatarsByName(
    deps,
    posted.map((record) => record.challenged)
  );
  return posted.map((record, index) => ({
    username: record.challengedName,
    result: record.result,
    theirTimeMs: record.theirTimeMs,
    avatarUrl: avatars[index] ?? null,
  }));
};

export const toIncomingChallenges = async (
  deps: Deps,
  records: readonly StoredChallenge[]
): Promise<IncomingChallenge[]> => {
  const avatars = await readAvatars(
    deps,
    records.map((record) => record.challengerId)
  );
  return records.map((record, index) => ({
    username: record.challengerName,
    timeMs: record.timeMs,
    avatarUrl: avatars[index] ?? null,
  }));
};

export const challengesLeft = (records: readonly StoredChallenge[]): number =>
  Math.max(0, MAX_CHALLENGES_PER_PUZZLE - records.length);

export type ClaimResult =
  { status: 'claimed' } | { status: 'duplicate' } | { status: 'limit' };

/**
 * Reserves a challenge before its comment is posted, so two requests cannot both send the same
 * challenge or go past the limit. The claim is one atomic write; the limit is checked after it,
 * and a claim over the limit is withdrawn (so two simultaneous claims at the limit can both
 * lose, never both win).
 */
export const claimChallenge = async (
  deps: Deps,
  puzzle: PuzzleRef,
  record: StoredChallenge
): Promise<ClaimResult> => {
  const key = challengesByKey(puzzle.date, record.challengerId);
  const json = JSON.stringify(record);
  const claimed = await deps.store.hSetIfAbsent(key, record.challenged, json);
  if (!claimed) {
    // A claim that was never completed (the request died) must not block the pair for ever.
    const old = await readOne(deps, key, record.challenged);
    const stale =
      old !== null &&
      old.commentId === '' &&
      deps.now() - old.createdAt > POSTING_TTL_MS;
    if (!stale) return { status: 'duplicate' };
    await deps.store.hSet(key, { [record.challenged]: json });
  }
  const all = await readRecords(deps, key);
  if (all.length > MAX_CHALLENGES_PER_PUZZLE) {
    await deps.store.hDel(key, [record.challenged]);
    return { status: 'limit' };
  }
  return { status: 'claimed' };
};

/** Withdraws a claim whose comment could not be posted. */
export const releaseChallenge = (
  deps: Deps,
  puzzle: PuzzleRef,
  record: StoredChallenge
): Promise<void> =>
  deps.store.hDel(challengesByKey(puzzle.date, record.challengerId), [
    record.challenged,
  ]);

const writeBoth = (puzzle: PuzzleRef, record: StoredChallenge): StoreOp[] => {
  const json = JSON.stringify(record);
  return [
    {
      kind: 'hSet',
      key: challengesByKey(puzzle.date, record.challengerId),
      fields: { [record.challenged]: json },
    },
    {
      kind: 'hSet',
      key: challengesToKey(puzzle.date, record.challenged),
      fields: { [record.challengerId]: json },
    },
  ];
};

/**
 * Records the posted comment's id, which also makes the challenge findable by the challenged
 * user. Returns the stored record.
 */
export const confirmChallenge = async (
  deps: Deps,
  puzzle: PuzzleRef,
  record: StoredChallenge,
  commentId: string
): Promise<StoredChallenge> => {
  const posted = { ...record, commentId };
  for (const op of writeBoth(puzzle, posted)) {
    if (op.kind === 'hSet') await deps.store.hSet(op.key, op.fields);
  }
  return posted;
};

/**
 * Settles a pending challenge against the challenged player's time. Atomic: of several callers
 * only one gets the settled record back (the others get null), so only one replies.
 */
export const settleChallenge = async (
  deps: Deps,
  puzzle: PuzzleRef,
  record: StoredChallenge,
  friendTimeMs: number,
  friendHints: number
): Promise<StoredChallenge | null> => {
  const key = challengesByKey(puzzle.date, record.challengerId);
  for (let tries = 0; tries < MAX_TRANSACTION_ATTEMPTS; tries += 1) {
    const box: { settled: StoredChallenge | null } = { settled: null };
    const committed = await deps.store.transact([key], async () => {
      const current = await readOne(deps, key, record.challenged);
      if (current === null || current.result !== 'pending') return null;
      const settled: StoredChallenge = {
        ...current,
        result: challengeOutcome(current.timeMs, friendTimeMs),
        theirTimeMs: friendTimeMs,
        theirHints: friendHints,
      };
      box.settled = settled;
      return writeBoth(puzzle, settled);
    });
    if (committed) {
      logEvent('challenge_settled', {
        puzzle: puzzle.number,
        from: record.challengerName,
        to: record.challengedName,
        result: box.settled?.result,
        timeMs: record.timeMs,
        theirTimeMs: friendTimeMs,
      });
      return box.settled;
    }
    // Not committed: either nothing is pending any more, or a write raced. Look again.
    const current = await readOne(deps, key, record.challenged);
    if (current === null || current.result !== 'pending') return null;
  }
  return null;
};

/** The app's reply to a settled challenge, as a best-effort comment under the challenge. */
const replyToSettled = (
  deps: Deps,
  settled: StoredChallenge,
  friendName: string
): Promise<void> =>
  bestEffort(`Reply to challenge comment ${settled.commentId}`, () =>
    deps.reddit.replyAsApp({
      parentCommentId: settled.commentId,
      text: challengeReplyText({
        friend: friendName,
        challenger: settled.challengerName,
        challengerMs: settled.timeMs,
        friendMs: settled.theirTimeMs ?? 0,
        challengerHints: settled.hints,
        friendHints: settled.theirHints,
      }),
    })
  );

/**
 * Called after a player's ranked completion has been committed: settles every pending
 * challenge sent to them on that puzzle and replies to each as the app. Never throws.
 */
export const settleIncoming = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: { name: string },
  timeMs: number,
  hints: number
): Promise<void> => {
  await bestEffort('Settling challenges', async () => {
    const incoming = await readIncoming(deps, puzzle, player.name);
    for (const record of incoming) {
      if (record.result !== 'pending') continue;
      const settled = await settleChallenge(
        deps,
        puzzle,
        record,
        timeMs,
        hints
      );
      if (settled) await replyToSettled(deps, settled, player.name);
    }
  });
};

/**
 * For a challenge just posted: if the challenged user has already finished the puzzle, settles
 * it at once and replies. Never throws.
 */
/** The time of the user with this lower-case name on the puzzle, or null if they have not finished. */
export const finishedTimeOf = async (
  deps: Deps,
  puzzle: PuzzleRef,
  lowerName: string
): Promise<number | null> => {
  const userId = await deps.store.hGet(nameIdsKey, lowerName);
  if (userId === undefined) return null;
  const score = await deps.store.zScore(leaderboardKey(puzzle.date), userId);
  return score === undefined ? null : scoreTimeMs(score);
};

export const settleIfAlreadyFinished = async (
  deps: Deps,
  puzzle: PuzzleRef,
  record: StoredChallenge
): Promise<void> => {
  await bestEffort('Settling a challenge', async () => {
    const userId = await deps.store.hGet(nameIdsKey, record.challenged);
    if (userId === undefined) return;
    const score = await deps.store.zScore(leaderboardKey(puzzle.date), userId);
    if (score === undefined) return;
    const name =
      (await deps.store.hGet(namesKey, userId)) ?? record.challengedName;
    const hints = await deps.store.hGet(hintsKey(puzzle.date), userId);
    const settled = await settleChallenge(
      deps,
      puzzle,
      record,
      scoreTimeMs(score),
      parseNumber(hints, 0)
    );
    if (settled) await replyToSettled(deps, settled, name);
  });
};
