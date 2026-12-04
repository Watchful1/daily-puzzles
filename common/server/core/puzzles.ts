import type { PuzzleInfo } from '../../shared/api.ts';
import type { AppInfo } from '../../shared/apps.ts';
import { formatPuzzleDate } from '../../shared/format.ts';
import { isValidDateString, puzzleDateAt } from '../../shared/puzzle.ts';
import { MAX_TRANSACTION_ATTEMPTS } from './constants.ts';
import { datesKey, metaKey, postKey, postsKey, puzzleKey } from './keys.ts';
import { logError } from './log.ts';
import { isRecord } from '../../shared/guards.ts';
import { parseNumber } from './parse.ts';
import type { Store, StoreOp } from './store.ts';
import type { Deps, PuzzleRef } from './types.ts';

/** How long a half-finished post creation blocks other attempts for the same date. */
const CLAIM_TTL_MS = 2 * 60 * 1000;

export type NewPost = {
  date: string;
  number: number;
  title: string;
  /** The text clients that cannot run the game show in place of it. */
  fallbackText: string;
};
export type PostCreator = {
  /** Submits the puzzle post and returns its id. */
  createPost: (post: NewPost) => Promise<string>;
  /** Adds the app's pinned comment to the post. Returns its id, or undefined if it failed. */
  addPinnedComment: (postId: string) => Promise<string | undefined>;
};

export type DailyPostResult =
  | {
      status: 'created' | 'exists';
      postId: string;
      date: string;
      number: number;
    }
  | { status: 'in_progress'; date: string };

export const postTitle = (app: AppInfo, puzzle: PuzzleRef): string =>
  `${app.name} #${puzzle.number} · ${formatPuzzleDate(puzzle.date)}`;

/** The text old Reddit and other clients that cannot run the game show in place of it. */
export const postFallbackText = (app: AppInfo, number: number): string =>
  `${app.name} #${number}: find all six ${app.matches} in today's twelve ${app.items}. Open this post in the Reddit app or on new Reddit to play.`;

/** Reads `{ date, number }` from a post's postData. */
export const parsePostData = (postData: unknown): PuzzleRef | null => {
  if (!isRecord(postData)) return null;
  const { date, number } = postData;
  if (typeof date !== 'string' || !isValidDateString(date)) return null;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) {
    return null;
  }
  return { date, number };
};

/** Finds a post's puzzle from its postData, falling back to the stored post record. */
export const resolvePuzzle = async (
  store: Store,
  postId: string,
  postData: unknown
): Promise<PuzzleRef | null> => {
  const fromData = parsePostData(postData);
  if (fromData) return fromData;
  const date = await store.get(postKey(postId));
  if (date === undefined || !isValidDateString(date)) return null;
  const number = parseNumber(await store.hGet(puzzleKey(date), 'number'), 0);
  return number >= 1 ? { date, number } : null;
};

export const getLatestNumber = async (store: Store): Promise<number> =>
  parseNumber(await store.hGet(metaKey, 'latestNumber'), 0);

export const toPuzzleInfo = (
  puzzle: PuzzleRef,
  latestNumber: number
): PuzzleInfo => ({
  date: puzzle.date,
  number: puzzle.number,
  isCurrent: puzzle.number === latestNumber,
});

export const getStickyCommentId = (
  store: Store,
  date: string
): Promise<string | undefined> =>
  store.hGet(puzzleKey(date), 'stickyCommentId');

type Claim =
  | { kind: 'claimed'; number: number }
  | { kind: 'exists'; postId: string; number: number }
  | { kind: 'busy' };

/**
 * Reserves the date's puzzle number so that only one caller creates the post. The claim carries
 * a token that is unique to this call: if the transaction is reported as not committed, the
 * claim is still mine when the stored claim is the one I wrote.
 */
const claimDate = async (deps: Deps, date: string): Promise<Claim> => {
  const { store, now } = deps;
  for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    const claimedAt = String(now());
    const claimToken = crypto.randomUUID();
    const box: { claim: Claim } = { claim: { kind: 'busy' } };
    const committed = await store.transact(
      [puzzleKey(date), metaKey],
      async () => {
        const puzzle = await store.hGetAll(puzzleKey(date));
        const existingNumber = parseNumber(puzzle['number'], 0);
        const postId = puzzle['postId'];
        if (postId) {
          box.claim = { kind: 'exists', postId, number: existingNumber };
          return null;
        }
        const storedClaimedAt = parseNumber(puzzle['claimedAt'], 0);
        if (storedClaimedAt > 0 && now() - storedClaimedAt < CLAIM_TTL_MS) {
          box.claim = { kind: 'busy' };
          return null;
        }
        const counter = parseNumber(await store.hGet(metaKey, 'counter'), 0);
        const number = existingNumber >= 1 ? existingNumber : counter + 1;
        box.claim = { kind: 'claimed', number };
        const ops: StoreOp[] = [
          {
            kind: 'hSet',
            key: puzzleKey(date),
            fields: { number: String(number), claimedAt, claimToken },
          },
          { kind: 'hSet', key: datesKey, fields: { [String(number)]: date } },
          {
            kind: 'hSet',
            key: metaKey,
            fields: { counter: String(Math.max(counter, number)) },
          },
        ];
        return ops;
      }
    );
    if (committed || box.claim.kind !== 'claimed') return box.claim;

    // Not reported as committed, which can still mean it was.
    const stored = await store.hGetAll(puzzleKey(date));
    if (
      stored['claimedAt'] === claimedAt &&
      stored['claimToken'] === claimToken
    ) {
      return box.claim;
    }
  }
  return { kind: 'busy' };
};

/** Records the created post and moves the "latest puzzle" pointer forward. */
const recordPost = async (
  store: Store,
  date: string,
  number: number,
  postId: string
): Promise<void> => {
  for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    const committed = await store.transact([metaKey], async () => {
      const latest = await getLatestNumber(store);
      const ops: StoreOp[] = [
        {
          kind: 'hSet',
          key: puzzleKey(date),
          fields: { postId, number: String(number) },
        },
        { kind: 'set', key: postKey(postId), value: date },
        { kind: 'hSet', key: postsKey, fields: { [date]: postId } },
        {
          kind: 'hSet',
          key: metaKey,
          fields: { latestNumber: String(Math.max(latest, number)) },
        },
      ];
      return ops;
    });
    if (committed) return;
    // Not reported as committed, which can still mean it was.
    if ((await store.hGet(puzzleKey(date), 'postId')) === postId) return;
  }
  throw new Error(`Could not record post ${postId}`);
};

/**
 * Reserves the single attempt at adding a pinned comment, so that two callers never add two.
 * Returns false when the post has a pinned comment or another attempt is under way.
 */
const claimPinnedComment = async (
  deps: Deps,
  date: string
): Promise<boolean> => {
  const { store, now } = deps;
  for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    const claimedAt = String(now());
    const claimToken = crypto.randomUUID();
    const box = { allowed: false };
    const committed = await store.transact([puzzleKey(date)], async () => {
      const puzzle = await store.hGetAll(puzzleKey(date));
      const storedClaimedAt = parseNumber(puzzle['stickyClaimedAt'], 0);
      box.allowed =
        !puzzle['stickyCommentId'] &&
        !(storedClaimedAt > 0 && now() - storedClaimedAt < CLAIM_TTL_MS);
      if (!box.allowed) return null;
      const ops: StoreOp[] = [
        {
          kind: 'hSet',
          key: puzzleKey(date),
          fields: {
            stickyClaimedAt: claimedAt,
            stickyClaimToken: claimToken,
          },
        },
      ];
      return ops;
    });
    if (!box.allowed) return false;
    if (committed) return true;
    const stored = await store.hGetAll(puzzleKey(date));
    if (
      stored['stickyClaimedAt'] === claimedAt &&
      stored['stickyClaimToken'] === claimToken
    ) {
      return true;
    }
  }
  return false;
};

/**
 * Adds the pinned comment to a post and stores its id, unless the post has one or another
 * caller is adding it. Best effort: a failure is logged and the claim released so that a later
 * run can try again.
 */
const addPinnedCommentOnce = async (
  deps: Deps,
  creator: PostCreator,
  date: string,
  postId: string
): Promise<void> => {
  const { store } = deps;
  let stored = false;
  try {
    if (!(await claimPinnedComment(deps, date))) return;
    const stickyCommentId = await creator.addPinnedComment(postId);
    if (stickyCommentId) {
      await store.hSet(puzzleKey(date), { stickyCommentId });
      stored = true;
    }
  } catch (error) {
    logError('pinned_comment', error, { post: postId });
  }
  if (!stored) {
    await store
      .hDel(puzzleKey(date), ['stickyClaimedAt', 'stickyClaimToken'])
      .catch((error: unknown) => {
        logError('pinned_comment', error, { post: postId, what: 'release' });
      });
  }
};

/**
 * Creates the post for the current puzzle date (see `puzzleDateAt`) unless one exists. Safe to
 * call repeatedly and concurrently: a claim on the date's record means only one caller creates
 * the post.
 *
 * The post is recorded as soon as it exists, before the pinned comment is added. The claim is
 * released only if creating the post itself failed; once a post exists a failure in a later
 * step never allows a second post for the date. When the post exists but has no pinned comment
 * (adding it failed earlier), one attempt is made to add it.
 */
export const ensureDailyPost = async (
  deps: Deps,
  creator: PostCreator
): Promise<DailyPostResult> => {
  const date = puzzleDateAt(deps.now());
  const claim = await claimDate(deps, date);
  if (claim.kind === 'exists') {
    if ((await getStickyCommentId(deps.store, date)) === undefined) {
      await addPinnedCommentOnce(deps, creator, date, claim.postId);
    }
    return {
      status: 'exists',
      postId: claim.postId,
      date,
      number: claim.number,
    };
  }
  if (claim.kind === 'busy') return { status: 'in_progress', date };

  const { number } = claim;
  let postId: string;
  try {
    postId = await creator.createPost({
      date,
      number,
      title: postTitle(deps.app, { date, number }),
      fallbackText: postFallbackText(deps.app, number),
    });
  } catch (error) {
    // Release the claim so a later run can retry; the reserved number is kept.
    await deps.store.hDel(puzzleKey(date), ['claimedAt', 'claimToken']);
    throw error;
  }
  await recordPost(deps.store, date, number, postId);

  await addPinnedCommentOnce(deps, creator, date, postId);
  return { status: 'created', postId, date, number };
};
