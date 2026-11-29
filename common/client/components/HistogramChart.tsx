import type { Histogram } from '../../shared/api.ts';
import {
  HISTOGRAM_VIEW_HEIGHT,
  HISTOGRAM_VIEW_WIDTH,
  histogramGeometry,
} from '../logic/histogram.ts';

type HistogramChartProps = {
  histogram: Histogram;
  /** False to keep only the spoken summary, for a panel with no room to draw. */
  visible: boolean;
};

/**
 * How finishing times are spread: a bar per time bucket with the player's bucket marked by a
 * solid bar and a triangle above it, and the first and last times under the bars. The summary is
 * the accessible reading of the chart.
 */
export const HistogramChart = ({ histogram, visible }: HistogramChartProps) => {
  const geometry = histogramGeometry(histogram);
  if (!visible) return <p className="sr-only">{geometry.summary}</p>;
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-0.5 px-3 py-1.5">
      <svg
        role="img"
        aria-label={geometry.summary}
        viewBox={`0 0 ${HISTOGRAM_VIEW_WIDTH} ${HISTOGRAM_VIEW_HEIGHT}`}
        preserveAspectRatio="none"
        className="h-12 w-full text-muted"
      >
        {geometry.bars.map((bar, i) => (
          <rect
            key={i}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            className={bar.mine ? 'fill-ok' : 'fill-current opacity-50'}
          />
        ))}
        <line
          x1="0"
          x2={HISTOGRAM_VIEW_WIDTH}
          y1={HISTOGRAM_VIEW_HEIGHT}
          y2={HISTOGRAM_VIEW_HEIGHT}
          stroke="currentColor"
          strokeWidth="0.5"
          vectorEffect="non-scaling-stroke"
        />
        {geometry.marker !== null && (
          <polygon
            className="fill-ok"
            points={`${geometry.marker.x - 2.5},${geometry.marker.y} ${geometry.marker.x + 2.5},${geometry.marker.y} ${geometry.marker.x},${geometry.marker.y + 4}`}
          />
        )}
      </svg>
      <figcaption
        aria-hidden="true"
        className="flex justify-between text-[11px] leading-[13px] text-muted tabular-nums"
      >
        <span>{geometry.startLabel}</span>
        <span>{geometry.endLabel}</span>
      </figcaption>
    </figure>
  );
};
