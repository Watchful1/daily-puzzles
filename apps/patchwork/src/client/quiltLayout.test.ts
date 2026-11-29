import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREA_GAP, quiltLayout, quiltSize, tableSize } from './quiltLayout.ts';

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
