// The sweep for deleted Reddit accounts. Devvit Web has no trigger for an account being deleted,
// so a scheduled task asks Reddit about a few players at a time and removes what is stored for
// the ones whose accounts have stayed gone.
import {
  SWEEP_BATCH,
  SWEEP_BATCH_MAX,
  SWEEP_GRACE_MS,
  SWEEP_LAP_RUNS,
  SWEEP_MAX_DELETIONS,
  SWEEP_PARALLEL,
} from './constants.ts';
import {
  goneKey,
  joinedKey,
  metaKey,
  mutedKey,
  timerHiddenKey,
  namesKey,
  playersKey,
} from './keys.ts';
import type { Deps } from './types.ts';
import { deleteUserData } from './userData.ts';

export type SweepResult = {
  /** How many players Reddit was asked about. */
  checked: number;
  /** How many of them Reddit could not answer for; they are asked about again on a later lap. */
  unknown: number;
  /** How many of them have no account now, whether or not this run removed their data. */
  gone: number;
  /** The ids whose data this run removed. */
  removed: string[];
};

type Answer = 'exists' | 'gone' | 'unknown';

/**
 * Every user id the app holds something for: players who have started a puzzle, and the ids in
 * the records a player can have without starting one (names, sound choices, joins). In order,
 * so that a lap through them can be resumed.
 */
const knownUserIds = async (deps: Deps): Promise<string[]> => {
  const { store } = deps;
  const keys = await Promise.all(
    [playersKey, namesKey, mutedKey, timerHiddenKey, joinedKey].map((key) =>
      store.hKeys(key)
    )
  );
  return [...new Set(keys.flat())].sort();
};

/** Asks Reddit about each id, SWEEP_PARALLEL at a time. */
const askReddit = async (deps: Deps, ids: string[]): Promise<Answer[]> => {
  const answers: Answer[] = [];
  for (let at = 0; at < ids.length; at += SWEEP_PARALLEL) {
    answers.push(
      ...(await Promise.all(
        ids.slice(at, at + SWEEP_PARALLEL).map(async (id): Promise<Answer> => {
          try {
            return (await deps.reddit.accountExists(id)) ? 'exists' : 'gone';
          } catch {
            return 'unknown';
          }
        })
      ))
    );
  }
  return answers;
};

/**
 * One run of the sweep: asks Reddit whether the next players still have accounts, carrying on
 * from where the last run stopped and starting again from the first player after the last. A
 * run takes at least `batch` players, and more when there are so many that a lap would
 * otherwise take longer than SWEEP_LAP_RUNS runs.
 *
 * It errs towards keeping data, because Reddit gives the same answer for a suspended account
 * as for a deleted one. The first time an account is gone the run only notes when (`goneKey`).
 * The data is removed (`deleteUserData`) once the account has stayed gone for SWEEP_GRACE_MS,
 * and the note is dropped if the account is back. A player Reddit cannot answer for is left
 * as they are. A run removes at most SWEEP_MAX_DELETIONS players; the rest wait for a later
 * lap.
 */
export const sweepAccounts = async (
  deps: Deps,
  batch: number = SWEEP_BATCH
): Promise<SweepResult> => {
  const { store } = deps;
  const ids = await knownUserIds(deps);
  const size = Math.min(
    SWEEP_BATCH_MAX,
    Math.max(batch, Math.ceil(ids.length / SWEEP_LAP_RUNS))
  );
  const cursor = (await store.hGet(metaKey, 'sweepCursor')) ?? '';
  // The rest of this lap, then the start of the next.
  const next = [
    ...ids.filter((id) => id > cursor),
    ...ids.filter((id) => id <= cursor),
  ].slice(0, Math.max(0, size));
  if (next.length === 0) {
    return { checked: 0, unknown: 0, gone: 0, removed: [] };
  }

  const answers = await askReddit(deps, next);
  const since = await store.hMGet(goneKey, next);
  const now = deps.now();
  const back: string[] = [];
  const noted: Record<string, string> = {};
  const due: string[] = [];
  next.forEach((id, index) => {
    const answer = answers[index];
    const goneSince = since[index];
    if (answer === 'exists' && goneSince !== undefined) back.push(id);
    if (answer !== 'gone') return;
    if (goneSince === undefined) noted[id] = String(now);
    else if (now - Number(goneSince) >= SWEEP_GRACE_MS) due.push(id);
  });
  if (back.length > 0) await store.hDel(goneKey, back);
  if (Object.keys(noted).length > 0) await store.hSet(goneKey, noted);
  await store.hSet(metaKey, { sweepCursor: next.at(-1) ?? '' });

  const removed = due.slice(0, SWEEP_MAX_DELETIONS);
  for (const id of removed) await deleteUserData(deps, id);
  return {
    checked: next.length,
    unknown: answers.filter((answer) => answer === 'unknown').length,
    gone: answers.filter((answer) => answer === 'gone').length,
    removed,
  };
};
