import type { CardId } from '../../shared/api.ts';
import type { AppInfo } from '../../shared/apps.ts';
import { generateBoard } from '../../shared/puzzle.ts';

/** How many boards are kept in memory. */
const MAX_CACHED_BOARDS = 50;

/** The boards by app id and date. */
const cache = new Map<string, CardId[]>();

/** The app's board for a UTC date. Boards are generated once per app and date, then reused. */
export const boardFor = (app: AppInfo, date: string): CardId[] => {
  const key = `${app.id}:${date}`;
  const cached = cache.get(key);
  if (cached) return [...cached];
  const board = generateBoard(app, date);
  cache.set(key, board);
  if (cache.size > MAX_CACHED_BOARDS) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  return [...board];
};
