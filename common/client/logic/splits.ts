// Text for the split times shown beside each found tern on the results screen.
import type { AppInfo } from '../../shared/apps.ts';
import { upperFirst } from '../../shared/apps.ts';
import { cardFromId } from '../../shared/cards.ts';
import type { TernIds } from '../../shared/api.ts';
import { MAX_TIME_MS } from '../../shared/constants.ts';
import { formatTime } from '../../shared/format.ts';
import type { Look } from './looks.ts';
import { describeItems } from './looks.ts';
import type { Palette } from './palette.ts';

/** Shown in place of a split time that is not known. */
export const UNKNOWN_SPLIT = '—';

/** Shown in place of a split time of MAX_TIME_MS or more, where there is only room for a time. */
export const OVER_TIME_SPLIT = '1h+';

/** For example "0:12.3", "1h+" from an hour up, or an em dash when the time is not known. */
export const formatSplit = (ms: number | null): string => {
  if (ms === null) return UNKNOWN_SPLIT;
  return ms >= MAX_TIME_MS ? OVER_TIME_SPLIT : formatTime(ms);
};

/** The number of characters of the longest time among `splits`. */
export const longestSplit = (splits: readonly (number | null)[]): number =>
  splits.reduce<number>(
    (longest, ms) => Math.max(longest, formatSplit(ms).length),
    1
  );

/**
 * The spoken reading of one row, for example "Tern 3, found at 0:41.2: two teal outlined bars,
 * ...". `index` counts from 0.
 */
export const describeSplitRow = (
  app: AppInfo,
  index: number,
  ms: number | null,
  tern: TernIds,
  look: Look,
  palette: Palette
): string => {
  const when = ms === null ? 'time not recorded' : `found at ${formatTime(ms)}`;
  return `${upperFirst(app.match)} ${index + 1}, ${when}: ${describeItems(look, tern.map(cardFromId), palette)}`;
};
