// Geometry and wording for the finishing-time histogram on the leaderboard view.
import type { Histogram } from '../../shared/api.ts';
import { formatTime } from '../../shared/format.ts';

/** The drawing is a viewBox this wide and tall; the SVG scales it to its box. */
export const HISTOGRAM_VIEW_WIDTH = 100;
export const HISTOGRAM_VIEW_HEIGHT = 40;
/** Room above the tallest bar for the marker over the viewer's bar. */
const MARKER_HEIGHT = 6;
/** A bar is never wider than this, so a histogram of one or two buckets stays a chart. */
const MAX_BAR_WIDTH = 16;
const BAR_GAP = 1.5;

export type HistogramBar = {
  x: number;
  y: number;
  width: number;
  height: number;
  count: number;
  /** True for the bucket holding the viewer's time. */
  mine: boolean;
};

export type HistogramGeometry = {
  bars: HistogramBar[];
  /** The lower edge of the first bucket, as a time. */
  startLabel: string;
  /** The upper edge of the last bucket, as a time. */
  endLabel: string;
  /** The spoken reading of the whole chart. */
  summary: string;
  /** Centre of the viewer's bar and the top of the marker above it, or null without one. */
  marker: { x: number; y: number } | null;
};

/** For example "0:30.0 to 0:40.0". */
const bucketRange = (histogram: Histogram, index: number): string =>
  `${formatTime(histogram.startMs + index * histogram.bucketMs)} to ${formatTime(histogram.startMs + (index + 1) * histogram.bucketMs)}`;

const plural = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;

/** Bars for `histogram` in a HISTOGRAM_VIEW_WIDTH by HISTOGRAM_VIEW_HEIGHT box, with labels. */
export const histogramGeometry = (histogram: Histogram): HistogramGeometry => {
  const { counts } = histogram;
  const buckets = Math.max(1, counts.length);
  const peak = Math.max(0, ...counts);
  const slot = HISTOGRAM_VIEW_WIDTH / buckets;
  const width = Math.min(MAX_BAR_WIDTH, Math.max(1, slot - BAR_GAP));
  const plotHeight = HISTOGRAM_VIEW_HEIGHT - MARKER_HEIGHT;
  const bars = counts.map((count, i): HistogramBar => {
    const height =
      peak === 0 || count === 0 ? 0 : Math.max(1, (count / peak) * plotHeight);
    return {
      x: slot * i + (slot - width) / 2,
      y: HISTOGRAM_VIEW_HEIGHT - height,
      width,
      height,
      count,
      mine: histogram.mine === i,
    };
  });

  const total = counts.reduce((sum, count) => sum + count, 0);
  const startLabel = formatTime(histogram.startMs);
  const endLabel = formatTime(histogram.startMs + buckets * histogram.bucketMs);
  const peakIndex = counts.indexOf(peak);
  const parts = [
    `${plural(total, 'finishing time', 'finishing times')} from ${startLabel} to ${endLabel}.`,
  ];
  if (peakIndex >= 0 && peak > 0) {
    parts.push(
      `Most common: ${bucketRange(histogram, peakIndex)}, ${plural(peak, 'player', 'players')}.`
    );
  }
  const mine = histogram.mine === null ? undefined : bars[histogram.mine];
  if (histogram.mine !== null && mine !== undefined) {
    parts.push(`Your time is in ${bucketRange(histogram, histogram.mine)}.`);
  }
  return {
    bars,
    startLabel,
    endLabel,
    summary: parts.join(' '),
    marker:
      mine === undefined
        ? null
        : { x: mine.x + mine.width / 2, y: mine.y - MARKER_HEIGHT },
  };
};

export type HistogramPlacement = 'side' | 'top' | 'hidden';

/** Width of the leaderboard panel from which the histogram sits beside the list. */
const SIDE_MIN_WIDTH = 520;
/** Height of the panel from which the histogram sits above the list. */
const TOP_MIN_HEIGHT = 230;
/** Height of the histogram block when it sits above the list, labels included. */
export const HISTOGRAM_TOP_HEIGHT = 76;

/** Where the histogram goes in a panel of this size: beside the list, above it, or not drawn. */
export const histogramPlacement = (
  width: number,
  height: number
): HistogramPlacement => {
  if (width >= SIDE_MIN_WIDTH && height >= 110) return 'side';
  return height >= TOP_MIN_HEIGHT ? 'top' : 'hidden';
};
