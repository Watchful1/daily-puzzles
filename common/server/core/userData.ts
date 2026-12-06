import { DONE_INDEX_MAX } from './constants.ts';
import {
  attemptKey,
  avatarsKey,
  challengesByKey,
  challengesToKey,
  datesKey,
  doneKey,
  goneKey,
  joinedKey,
  hiddenKey,
  hintsKey,
  mutedKey,
  timerHiddenKey,
  leaderboardKey,
  nameIdsKey,
  namesKey,
  playersKey,
  statsKey,
} from './keys.ts';
import type { Deps } from './types.ts';

/** How many puzzle dates are worked on at once. */
const DATES_AT_ONCE = 20;

/** The leaderboard member that stands in for a removed player: nothing of theirs is in it. */
const anonymousMember = (): string => `gone:${crypto.randomUUID()}`;

/**
 * Removes everything stored for a user: their attempt on every puzzle (the posted ones and any
 * others in their index of finished puzzles), that index, their stats, joined flag, sound
 * choice, avatar and username, the record that they have played, and the challenges they sent
 * or received, including the copies in other players' records.
 *
 * Their times stay on the leaderboards, with the count of hints taken, under a member that holds
 * nothing of theirs, shown as "[deleted]", so every other player keeps their place and the count of finishers.
 *
 * The username goes last: a run that stops partway still finds everything on the next try.
 * The sweep for deleted accounts calls it (`sweepAccounts` in accountSweep.ts).
 */
export const deleteUserData = async (
  deps: Deps,
  userId: string
): Promise<void> => {
  const { store } = deps;
  const [posted, done, name] = await Promise.all([
    store.hGetAll(datesKey),
    store.zLowest(doneKey(userId), DONE_INDEX_MAX),
    store.hGet(namesKey, userId),
  ]);
  const dates = Object.values(posted);
  const lower = name?.toLowerCase();

  const clearDate = async (date: string): Promise<void> => {
    const board = leaderboardKey(date);
    const [score, sent, received] = await Promise.all([
      store.zScore(board, userId),
      store.hGetAll(challengesByKey(date, userId)),
      lower === undefined
        ? Promise.resolve({})
        : store.hGetAll(challengesToKey(date, lower)),
    ]);
    if (score !== undefined) {
      const member = anonymousMember();
      const hints = await store.hGet(hintsKey(date), userId);
      if (hints !== undefined)
        await store.hSet(hintsKey(date), { [member]: hints });
      await store.zAdd(board, member, score);
      await store.zRem(board, [userId]);
    }
    await store.hDel(hintsKey(date), [userId]);
    // A challenge is stored twice: under its sender and under the challenged username.
    await Promise.all([
      ...Object.keys(sent).map((challenged) =>
        store.hDel(challengesToKey(date, challenged), [userId])
      ),
      ...(lower === undefined
        ? []
        : Object.keys(received).map((sender) =>
            store.hDel(challengesByKey(date, sender), [lower])
          )),
    ]);
  };
  for (let at = 0; at < dates.length; at += DATES_AT_ONCE) {
    await Promise.all(dates.slice(at, at + DATES_AT_ONCE).map(clearDate));
  }

  const attemptDates = new Set([
    ...dates,
    ...done.map((entry) => entry.member),
  ]);
  await store.del([
    ...[...attemptDates].map((date) => attemptKey(date, userId)),
    ...dates.map((date) => challengesByKey(date, userId)),
    ...(lower === undefined
      ? []
      : dates.map((date) => challengesToKey(date, lower))),
    statsKey(userId),
    doneKey(userId),
  ]);
  if (lower !== undefined) await store.hDel(nameIdsKey, [lower]);
  await store.hDel(avatarsKey, [userId]);
  await store.hDel(joinedKey, [userId]);
  await store.hDel(mutedKey, [userId]);
  await store.hDel(timerHiddenKey, [userId]);
  await store.hDel(hiddenKey, [userId]);
  await store.hDel(playersKey, [userId]);
  await store.hDel(goneKey, [userId]);
  await store.hDel(namesKey, [userId]);
};
