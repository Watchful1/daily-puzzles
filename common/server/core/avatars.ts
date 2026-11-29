// Players' snoovatar image URLs: remembered when a player finishes a puzzle and read back for the
// leaderboard and the challenge lists. A missing avatar is always null, never an error.
import { bestEffort } from './bestEffort.ts';
import { avatarsKey, nameIdsKey } from './keys.ts';
import type { Deps, Player } from './types.ts';

/** Longest URL kept; a longer one is treated as unusable. */
const MAX_AVATAR_URL_LENGTH = 500;

/**
 * Asks Reddit for the player's snoovatar and stores it (or forgets the old one if they no longer
 * have one), so each completion refreshes it. Best effort: it never throws.
 */
export const refreshAvatar = (deps: Deps, player: Player): Promise<void> =>
  bestEffort('Saving the avatar', async () => {
    const url = await deps.reddit.getAvatarUrl(player.name);
    if (url !== null && url !== '' && url.length <= MAX_AVATAR_URL_LENGTH) {
      await deps.store.hSet(avatarsKey, { [player.id]: url });
    } else {
      await deps.store.hDel(avatarsKey, [player.id]);
    }
  });

/** The stored avatar URL of each user id, in order; null where there is none. */
export const readAvatars = async (
  deps: Deps,
  userIds: readonly string[]
): Promise<(string | null)[]> => {
  if (userIds.length === 0) return [];
  const urls = await deps.store.hMGet(avatarsKey, [...userIds]);
  return userIds.map((_, index) => urls[index] ?? null);
};

/**
 * The stored avatar URL of each username (any case), in order; null where the name is not known
 * (the user has never finished a puzzle) or has no avatar.
 */
export const readAvatarsByName = async (
  deps: Deps,
  usernames: readonly string[]
): Promise<(string | null)[]> => {
  if (usernames.length === 0) return [];
  const ids = await deps.store.hMGet(
    nameIdsKey,
    usernames.map((name) => name.toLowerCase())
  );
  const known = ids.filter((id): id is string => id !== undefined);
  const urls = await readAvatars(deps, known);
  let next = 0;
  return ids.map((id) => {
    if (id === undefined) return null;
    const url = urls[next] ?? null;
    next += 1;
    return url;
  });
};
