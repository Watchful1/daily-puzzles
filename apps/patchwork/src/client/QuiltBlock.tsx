import { useId } from 'react';
import type { ReactNode } from 'react';
import type { Property } from '../../../../common/client/logic/looks.ts';
import type { Card, Trit } from '../../../../common/shared/cards.ts';

/** The ground every patch is cut from, in light and dark mode alike. */
export const PATCH_GROUND = '#f8f0e0';

/** The fabric colours, and the lighter tint each print mixes in. */
const COLOURS = ['#c8463a', '#2a7f8c', '#e0a22a'] as const;
const TINTS = ['#f2d3c8', '#c9dfdb', '#f6e6c0'] as const;

const CENTRE = 50;
/** Half the width of the outermost shape, on the 100 x 100 viewBox. */
const RADIUS = 45;

/**
 * How far each shape reaches towards the block's edge, as a part of its radius: a diamond's
 * points reach all the way, a square's and an octagon's flat sides stop short.
 */
const REACH = [1, 0.84, 0.95 * Math.cos(Math.PI / 8)] as const;

type ShapeProps = { shape: Trit; radius: number; fill: string; stroke: string };

/** A diamond, a square or an octagon centred on the block. */
const Shape = ({ shape, radius, fill, stroke }: ShapeProps) => {
  const paint = {
    fill,
    stroke,
    strokeWidth: 1.4,
    strokeLinejoin: 'round',
  } as const;
  if (shape === 0) {
    return (
      <polygon
        points={`${CENTRE},${CENTRE - radius} ${CENTRE + radius},${CENTRE} ${CENTRE},${CENTRE + radius} ${CENTRE - radius},${CENTRE}`}
        {...paint}
      />
    );
  }
  if (shape === 1) {
    const half = radius * 0.84;
    return (
      <rect
        x={CENTRE - half}
        y={CENTRE - half}
        width={2 * half}
        height={2 * half}
        {...paint}
      />
    );
  }
  const points = Array.from({ length: 8 }, (_, corner) => {
    const angle = ((22.5 + 45 * corner) * Math.PI) / 180;
    const x = CENTRE + radius * 0.95 * Math.cos(angle);
    const y = CENTRE + radius * 0.95 * Math.sin(angle);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  return <polygon points={points.join(' ')} {...paint} />;
};

const SCALE_SIZE = 22;
/** Clamshell scales, lowest row first so each row overlaps the one below it. */
const SCALES: readonly (readonly [x: number, y: number, light: boolean])[] = [
  [0, 22, false],
  [22, 22, false],
  [11, 11, true],
  [0, 0, false],
  [22, 0, false],
  [11, -11, true],
];

const GINGHAM_SIZE = 24;

const THREAD = 2.2;
const HOUNDSTOOTH_SIZE = 8 * THREAD;
/** The light threads of a houndstooth: a 2/2 twill of four light and four coloured threads. */
const HOUNDSTOOTH_CELLS: readonly (readonly [x: number, y: number])[] =
  Array.from({ length: 64 }, (_, i): [number, number] => [
    i % 8,
    Math.floor(i / 8),
  ]).filter(([x, y]) => ((((x - y) % 4) + 4) % 4 < 2 ? x < 4 : y < 4));

type FabricProps = { id: string; fabric: Trit; colour: string; tint: string };

/**
 * The print a patch is cut from: clamshell (rows of dark and pale scales), gingham (a check of
 * the colour, a half tone and the bare ground) or houndstooth (the colour and the bare ground).
 */
const Fabric = ({ id, fabric, colour, tint }: FabricProps) => {
  let size: number;
  let print: ReactNode;
  if (fabric === 0) {
    size = SCALE_SIZE;
    print = SCALES.map(([x, y, light]) => (
      <circle
        key={`${x},${y}`}
        cx={x}
        cy={y}
        r={SCALE_SIZE / 2}
        fill={light ? tint : colour}
        stroke={PATCH_GROUND}
        strokeWidth="2.2"
      />
    ));
  } else if (fabric === 1) {
    size = GINGHAM_SIZE;
    print = (
      <g fill={PATCH_GROUND}>
        <rect width={GINGHAM_SIZE / 2} height={GINGHAM_SIZE} opacity="0.55" />
        <rect width={GINGHAM_SIZE} height={GINGHAM_SIZE / 2} opacity="0.55" />
        <rect width={GINGHAM_SIZE / 2} height={GINGHAM_SIZE / 2} />
      </g>
    );
  } else {
    size = HOUNDSTOOTH_SIZE;
    print = (
      <g fill={PATCH_GROUND}>
        {HOUNDSTOOTH_CELLS.map(([x, y]) => (
          <rect
            key={`${x},${y}`}
            x={x * THREAD - 0.05}
            y={y * THREAD - 0.05}
            width={THREAD + 0.1}
            height={THREAD + 0.1}
          />
        ))}
      </g>
    );
  }
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
      <rect width={size} height={size} fill={colour} />
      {print}
    </pattern>
  );
};

type QuiltBlockProps = {
  card: Card;
  className?: string;
  /** What a screen reader says for the patch. Without it the patch is hidden from them. */
  label?: string | undefined;
  /**
   * Draws the shape large enough to reach the block's edges, as a patch is once it is sewn into
   * the quilt, so neighbouring patches touch. Without it the shape has cloth round it.
   */
  sewn?: boolean;
  /** The side to draw at, in px, for a patch placed inside another SVG. */
  size?: number;
  /**
   * Draws one property by itself as a sample: the shape in plain grey, or a round swatch of the
   * colour or of the print in grey.
   */
  only?: Property;
};

/** The greys a sample is drawn in where it says nothing about the colour. */
const NEUTRAL = '#8b8579';
const NEUTRAL_TINT = '#d3cec3';
/** A sample of a print is drawn close up, about two repeats of the print across. */
const SWATCH_RADIUS = 24;
const SWATCH_VIEW = `${CENTRE - 25} ${CENTRE - 25} 50 50`;

/**
 * One quilt patch as an SVG on a 100 x 100 viewBox. The card's shape is the patch's shape, its
 * colour the fabric's colour, its count the layers (solid, open, or open with a filled centre)
 * and its fill the print.
 */
export const QuiltBlock = ({
  card,
  className,
  label,
  sewn = false,
  size,
  only,
}: QuiltBlockProps) => {
  const fabricId = `fabric-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const colour = COLOURS[card.colour];
  if (only === 'shape' || only === 'colour' || only === 'fill') {
    return (
      <svg
        viewBox={only === 'fill' ? SWATCH_VIEW : '0 0 100 100'}
        width={size}
        height={size}
        className={className}
        aria-hidden="true"
      >
        {only === 'fill' && (
          <defs>
            <Fabric
              id={fabricId}
              fabric={card.fill}
              colour={NEUTRAL}
              tint={NEUTRAL_TINT}
            />
          </defs>
        )}
        {only === 'shape' ? (
          <Shape
            shape={card.shape}
            radius={RADIUS}
            fill={NEUTRAL}
            stroke={NEUTRAL}
          />
        ) : (
          <circle
            cx={CENTRE}
            cy={CENTRE}
            r={only === 'fill' ? SWATCH_RADIUS : RADIUS}
            fill={only === 'colour' ? colour : `url(#${fabricId})`}
            stroke={only === 'colour' ? colour : NEUTRAL}
            strokeWidth={only === 'fill' ? 0.7 : 1.4}
          />
        )}
      </svg>
    );
  }
  const fabric = `url(#${fabricId})`;
  const outer = sewn ? CENTRE / REACH[card.shape] : RADIUS;
  const piece = (radius: number, fill: string) => (
    <Shape shape={card.shape} radius={radius} fill={fill} stroke={colour} />
  );
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      aria-hidden={label === undefined ? true : undefined}
      role={label === undefined ? undefined : 'img'}
      aria-label={label}
    >
      <defs>
        <Fabric
          id={fabricId}
          fabric={card.fill}
          colour={colour}
          tint={TINTS[card.colour]}
        />
      </defs>
      <rect width="100" height="100" fill={PATCH_GROUND} />
      {piece(outer, fabric)}
      {card.count === 1 && piece(outer * 0.52, PATCH_GROUND)}
      {card.count === 2 && piece(outer * 0.62, PATCH_GROUND)}
      {card.count === 2 && piece(outer * 0.34, fabric)}
    </svg>
  );
};
