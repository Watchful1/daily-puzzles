// The player's collection: every puzzle that has been posted, saying which the player has
// finished (from their index of finished puzzles; see doneKey in keys.ts), and their results on
// the finished ones, which are asked for a few at a time.
import type {
  CollectionPuzzle,
  CollectionResponse,
  CollectionResult,
  CollectionResultsResponse,
} from '../../shared/api.ts';
import { isValidDateString } from '../../shared/puzzle.ts';
import { COLLECTION_RESULTS_LIMIT } from '../../shared/constants.ts';
import { DONE_INDEX_MAX } from './constants.ts';
import { readAttempt } from './game.ts';
import { datesKey, doneKey, postsKey, puzzleKey } from './keys.ts';
import { parseNumber } from './parse.ts';
import type { Store } from './store.ts';
import type { Deps, Player } from './types.ts';

/**
 * The post of every puzzle, by date. The ids are kept together under postsKey; a puzzle posted
 * before that record was kept is looked up in its own record and added to it.
 */
const readPostIds = async (
  store: Store,
  dates: readonly string[]
): Promise<Record<string, string>> => {
  const posts = await store.hGetAll(postsKey);
  const missing = dates.filter((date) => posts[date] === undefined);
  if (missing.length === 0) return posts;
  const found: Record<string, string> = {};
  await Promise.all(
    missing.map(async (date) => {
      const postId = await store.hGet(puzzleKey(date), 'postId');
      if (postId !== undefined) found[date] = postId;
    })
  );
  if (Object.keys(found).length > 0) await store.hSet(postsKey, found);
  return { ...posts, ...found };
};

/**
 * The puzzles of a player's collection, oldest first: every puzzle that has a post, and every
 * puzzle in the player's index of finished puzzles (which can hold puzzles without a post), each
 * saying whether the player finished it. Empty when logged out.
 */
export const getCollection = async (
  deps: Deps,
  input: { player: Player | null }
): Promise<CollectionResponse> => {
  const { player } = input;
  if (!player) return { puzzles: [] };

  const { store } = deps;
  const [dates, done] = await Promise.all([
    store.hGetAll(datesKey),
    store.zLowest(doneKey(player.id), DONE_INDEX_MAX),
  ]);
  const finished = new Set(done.map((entry) => entry.member));
  const numbers = new Map<string, number>();
  for (const [number, date] of Object.entries(dates)) {
    numbers.set(date, parseNumber(number, 0));
  }
  for (const entry of done) numbers.set(entry.member, 0 - entry.score);
  const posts = await readPostIds(store, Object.values(dates));

  const puzzles = [...numbers]
    .map(([date, number]): CollectionPuzzle => ({
      date,
      number,
      postId: posts[date] ?? null,
      finished: finished.has(date),
    }))
    // A puzzle with neither a post nor a result has nothing to show or open.
    .filter((puzzle) => puzzle.postId !== null || puzzle.finished)
    .sort((a, b) => a.number - b.number);
  return { puzzles };
};

/**
 * The player's results on the puzzles of the given dates: one for each date that is a puzzle the
 * player has finished, in the order asked. Only the first COLLECTION_RESULTS_LIMIT dates are
 * looked at. Empty when logged out.
 */
export const getCollectionResults = async (
  deps: Deps,
  input: { player: Player | null; dates: readonly string[] }
): Promise<CollectionResultsResponse> => {
  const { player } = input;
  if (!player) return { results: [] };
  const dates = [...new Set(input.dates)]
    .filter(isValidDateString)
    .slice(0, COLLECTION_RESULTS_LIMIT);
  const read = await Promise.all(
    dates.map(async (date): Promise<CollectionResult | null> => {
      const stored = await readAttempt(deps, { date, number: 0 }, player.id);
      if (!stored || stored.timeMs === null) return null;
      return {
        date,
        timeMs: stored.timeMs,
        hints: stored.hints,
        found: stored.found,
        foundAtMs: stored.foundAtMs,
      };
    })
  );
  return { results: read.filter((result) => result !== null) };
};
