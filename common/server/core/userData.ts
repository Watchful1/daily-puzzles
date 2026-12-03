// TODO(before launch): nothing calls deleteUserData yet. See "Before launch" in docs/todo.md.
import {
  attemptKey,
  avatarsKey,
  challengesByKey,
  challengesToKey,
  datesKey,
  doneKey,
  joinedKey,
  mutedKey,
  leaderboardKey,
  nameIdsKey,
  namesKey,
  statsKey,
} from './keys.ts';
import type { Deps } from './types.ts';

/**
 * Removes everything stored for a user: their leaderboard entry and attempt on every puzzle
 * date, their index of finished puzzles, their stats, joined flag, sound choice, avatar and username, and the challenges they sent or received (the
 * copies other players' records hold of a challenge they received are removed with it).
 * Puzzle dates come from the number-to-date index.
 * Not called from anywhere yet; it exists for account-deletion handling.
 */
export const deleteUserData = async (
  deps: Deps,
  userId: string
): Promise<void> => {
  const { store } = deps;
  const dates = Object.values(await store.hGetAll(datesKey));
  const name = await store.hGet(namesKey, userId);
  const lower = name?.toLowerCase();
  for (const date of dates) {
    await store.zRem(leaderboardKey(date), [userId]);
    // Challenges the user sent also live under each challenged username.
    const sent = await store.hGetAll(challengesByKey(date, userId));
    for (const challenged of Object.keys(sent)) {
      await store.hDel(challengesToKey(date, challenged), [userId]);
    }
  }
  await store.del([
    ...dates.map((date) => attemptKey(date, userId)),
    ...dates.map((date) => challengesByKey(date, userId)),
    ...(lower === undefined
      ? []
      : dates.map((date) => challengesToKey(date, lower))),
    statsKey(userId),
    doneKey(userId),
  ]);
  await store.hDel(namesKey, [userId]);
  await store.hDel(avatarsKey, [userId]);
  await store.hDel(joinedKey, [userId]);
  await store.hDel(mutedKey, [userId]);
  if (lower !== undefined) await store.hDel(nameIdsKey, [lower]);
};
