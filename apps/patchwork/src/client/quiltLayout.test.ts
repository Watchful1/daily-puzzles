import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AREA_GAP,
  areaPlaces,
  patchPlace,
  quiltLayout,
  quiltSize,
  rowPlace,
  tableSize,
} from './quiltLayout.ts';

const AREAS: readonly (readonly [number, number])[] = [
  [740, 420],
  [600, 420],
  [480, 420],
  [400, 420],
  [304, 420],
  [304, 230],
  [500, 230],
];

void test('the table and the quilt fit every area the post can have', () => {
  for (const [width, height] of AREAS) {
    const layout = quiltLayout(width, height);
    assert.ok(layout.patch > 0, `${width}x${height}`);
    const table = tableSize(layout);
    const quilt = quiltSize(layout);
    if (layout.arrangement === 'beside') {
      assert.ok(table.width + AREA_GAP + quilt.width <= width);
      assert.ok(Math.max(table.height, quilt.height) <= height);
    } else {
      assert.ok(Math.max(table.width, quilt.width) <= width);
      assert.ok(table.height + AREA_GAP + quilt.height <= height);
    }
  }
});

void test('a wide area puts the quilt beside the table, six strips down', () => {
  const layout = quiltLayout(740, 420);
  assert.equal(layout.arrangement, 'beside');
  assert.equal(layout.quiltCols, 3);
});

void test('a narrow area puts the quilt under the table, six strips across', () => {
  const layout = quiltLayout(304, 420);
  assert.equal(layout.arrangement, 'stacked');
  assert.equal(layout.quiltCols, 6);
});

void test('an area too small for anything gives no layout', () => {
  assert.equal(quiltLayout(60, 60).patch, 0);
});

void test('the table and the quilt sit inside their box without overlapping', () => {
  for (const [width, height] of AREAS) {
    const layout = quiltLayout(width, height);
    const places = areaPlaces(layout);
    const table = tableSize(layout);
    const quilt = quiltSize(layout);
    assert.ok(places.width <= width && places.height <= height);
    for (const [place, size] of [
      [places.table, table],
      [places.quilt, quilt],
    ] as const) {
      assert.ok(place.x >= 0 && place.x + size.width <= places.width);
      assert.ok(place.y >= 0 && place.y + size.height <= places.height);
    }
    const apart =
      layout.arrangement === 'beside'
        ? places.quilt.x - (places.table.x + table.width)
        : places.quilt.y - (places.table.y + table.height);
    assert.equal(apart, AREA_GAP);
  }
});

void test('patches lie four to a line and strips fill the quilt a line at a time', () => {
  assert.deepEqual(patchPlace(0, 50), { x: 8, y: 8 });
  assert.deepEqual(patchPlace(5, 50), { x: 66, y: 66 });
  assert.deepEqual(patchPlace(11, 50), { x: 182, y: 124 });
  assert.deepEqual(rowPlace(4, 3, 20), { x: 0, y: 80 });
  assert.deepEqual(rowPlace(3, 6, 20), { x: 60, y: 20 });
  assert.deepEqual(rowPlace(4, 6, 20), { x: 0, y: 40 });
});
