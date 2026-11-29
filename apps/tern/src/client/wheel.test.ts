import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TERNS_PER_BOARD } from '../../../../common/shared/cards.ts';
import type { Trit } from '../../../../common/shared/cards.ts';
import { MIN_MINI_WIDTH } from '../../../../common/client/logic/layout.ts';
import {
  FACE_RADIUS,
  MIN_TAP,
  SYMBOL_SPACING,
  symbolCentres,
  symbolReach,
  triangleTint,
  wheelGeometry,
  wheelLayout,
  wheelPositions,
} from './wheel.ts';

/**
 * The play areas of the posts the layout is checked at, as measured in the running game: the
 * post's size less the game view's padding, the header, the status line and the area's own
 * padding. Width and height are the content of the area, in pixels.
 */
const AREAS = [
  { post: '320 x 512', width: 292, height: 416, size: 292, node: 27 },
  { post: '380 x 512', width: 352, height: 416, size: 352, node: 33 },
  { post: '600 x 512', width: 572, height: 416, size: 416, node: 39 },
  { post: '760 x 512', width: 732, height: 416, size: 416, node: 39 },
  { post: '1200 x 512', width: 1172, height: 416, size: 416, node: 39 },
  { post: '320 x 320', width: 292, height: 224, size: 224, node: 21 },
] as const;

const TRITS: readonly Trit[] = [0, 1, 2];

void test('the wheel is the largest square the area holds, with the node radius from its size', () => {
  for (const area of AREAS) {
    const layout = wheelLayout(area.width, area.height);
    assert.equal(layout.size, area.size, area.post);
    assert.equal(layout.nodeRadius, area.node, area.post);
    assert.equal(layout.ringRadius, area.size / 2 - area.node, area.post);
    assert.ok(layout.size <= area.width && layout.size <= area.height);
  }
});

void test('twelve positions, evenly spaced, starting at the top and running clockwise', () => {
  for (const area of AREAS) {
    const { size, ringRadius } = wheelLayout(area.width, area.height);
    const positions = wheelPositions(size, ringRadius);
    assert.equal(positions.length, 12);
    const centre = size / 2;
    const [top] = positions;
    assert.ok(top);
    assert.ok(Math.abs(top.x - centre) < 1e-9, area.post);
    assert.ok(Math.abs(top.y - (centre - ringRadius)) < 1e-9, area.post);
    positions.forEach((point, i) => {
      const expected = (i * 30 * Math.PI) / 180;
      const x = centre + ringRadius * Math.sin(expected);
      const y = centre - ringRadius * Math.cos(expected);
      assert.ok(Math.abs(point.x - x) < 1e-9, `${area.post} node ${i}`);
      assert.ok(Math.abs(point.y - y) < 1e-9, `${area.post} node ${i}`);
    });
    // Item 3 is at three o'clock, item 6 at the bottom and item 9 at nine o'clock.
    const three = positions[3];
    const six = positions[6];
    const nine = positions[9];
    const one = positions[1];
    const eleven = positions[11];
    assert.ok(one && eleven && three && six && nine);
    // Clockwise: the second node is just right of the top, the last just left of it.
    assert.ok(one.x > centre && one.y < centre);
    assert.ok(eleven.x < centre && eleven.y < centre);
    assert.ok(Math.abs(three.x - (centre + ringRadius)) < 1e-9);
    assert.ok(Math.abs(six.y - (centre + ringRadius)) < 1e-9);
    assert.ok(Math.abs(nine.x - (centre - ringRadius)) < 1e-9);
  }
});

void test('neighbouring nodes are the same distance apart and never touch', () => {
  for (const area of AREAS) {
    const { size, ringRadius, nodeRadius } = wheelLayout(
      area.width,
      area.height
    );
    const positions = wheelPositions(size, ringRadius);
    const spacing = 2 * ringRadius * Math.sin(Math.PI / 12);
    positions.forEach((point, i) => {
      const next = positions[(i + 1) % positions.length];
      assert.ok(next);
      const distance = Math.hypot(next.x - point.x, next.y - point.y);
      assert.ok(Math.abs(distance - spacing) < 1e-9);
    });
    // At least 3 px stay clear between neighbours.
    assert.ok(spacing - 2 * nodeRadius >= 3, `${area.post} gap`);
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const a = positions[i];
        const b = positions[j];
        assert.ok(a && b);
        assert.ok(
          Math.hypot(a.x - b.x, a.y - b.y) > 2 * nodeRadius,
          `${area.post} ${i} ${j}`
        );
      }
    }
  }
});

void test('every node lies inside the square', () => {
  for (const area of AREAS) {
    const { size, ringRadius, nodeRadius } = wheelLayout(
      area.width,
      area.height
    );
    for (const point of wheelPositions(size, ringRadius)) {
      assert.ok(point.x - nodeRadius >= -1e-9, area.post);
      assert.ok(point.y - nodeRadius >= -1e-9, area.post);
      assert.ok(point.x + nodeRadius <= size + 1e-9, area.post);
      assert.ok(point.y + nodeRadius <= size + 1e-9, area.post);
    }
  }
});

void test('a node is at least 44 px across wherever the wheel is big enough', () => {
  for (const area of AREAS) {
    const { nodeRadius } = wheelLayout(area.width, area.height);
    if (area.post === '320 x 320') {
      // The one post too short for 44 px nodes: its wheel is 224 px.
      assert.equal(2 * nodeRadius, 42);
    } else {
      assert.ok(2 * nodeRadius >= MIN_TAP, area.post);
    }
  }
  // Any wheel of 232 px or more has 44 px nodes.
  assert.ok(2 * wheelGeometry(232).nodeRadius >= MIN_TAP);
});

void test('the timer and the count are sized from the ring and fit inside it', () => {
  for (const area of AREAS) {
    const layout = wheelLayout(area.width, area.height);
    assert.ok(layout.timerFont > layout.progressFont);
    assert.ok(layout.progressFont > 0);
    // "10:00.0" is about four times the font size wide; it must fit between the nodes.
    const free = 2 * (layout.ringRadius - layout.nodeRadius);
    assert.ok(4 * layout.timerFont < free, area.post);
  }
});

void test('the found panel appears only when it fits beside a full-size wheel', () => {
  const panel = (post: string) => {
    const area = AREAS.find((candidate) => candidate.post === post);
    assert.ok(area);
    return wheelLayout(area.width, area.height).found;
  };
  assert.equal(panel('320 x 512'), null);
  assert.equal(panel('380 x 512'), null);
  assert.equal(panel('320 x 320'), null);
  for (const post of ['600 x 512', '760 x 512', '1200 x 512']) {
    const found = panel(post);
    assert.ok(found, post);
    assert.ok(found.miniSize >= MIN_MINI_WIDTH, post);
  }
  // The panel never takes room from the wheel.
  for (const area of AREAS) {
    const layout = wheelLayout(area.width, area.height);
    assert.equal(layout.size, Math.min(area.width, area.height), area.post);
    if (layout.found !== null) {
      assert.ok(layout.size + 8 + 3 * layout.found.miniSize <= area.width);
      assert.ok(6 * layout.found.miniSize <= area.height);
    }
  }
});

void test('an empty area gives a wheel of nothing, not a negative size', () => {
  const layout = wheelLayout(0, 0);
  assert.equal(layout.size, 0);
  assert.equal(layout.nodeRadius, 0);
  assert.equal(layout.found, null);
});

void test('one, two and three symbols of every shape fit inside a node face', () => {
  for (const shape of TRITS) {
    for (const count of TRITS) {
      const reach = symbolReach(shape, count);
      // At least 6 of the 50 units between the symbols and the rim stay clear.
      assert.ok(reach <= FACE_RADIUS - 6, `shape ${shape} count ${count}`);
    }
  }
  // In pixels: the smallest node (radius 21) keeps the symbols off its rim.
  const smallest = wheelGeometry(224).nodeRadius;
  const clear = FACE_RADIUS - symbolReach(1, 2);
  assert.ok((smallest * clear) / FACE_RADIUS >= 2.5);
});

void test('symbols are centred on the face and evenly spaced', () => {
  assert.deepEqual(symbolCentres(0), [0]);
  assert.deepEqual(symbolCentres(1), [-SYMBOL_SPACING / 2, SYMBOL_SPACING / 2]);
  assert.deepEqual(symbolCentres(2), [-SYMBOL_SPACING, 0, SYMBOL_SPACING]);
});

void test('the six triangle tints are different, repeat after six and are never empty', () => {
  const tints = Array.from({ length: TERNS_PER_BOARD }, (_, i) =>
    triangleTint(i)
  );
  assert.equal(new Set(tints).size, TERNS_PER_BOARD);
  assert.equal(triangleTint(TERNS_PER_BOARD), triangleTint(0));
  assert.equal(triangleTint(-1), triangleTint(TERNS_PER_BOARD - 1));
  for (const tint of tints) assert.match(tint, /^var\(--tri-[0-5]\)$/);
});
