import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../../../common/shared/api.ts';
import {
  QUILTING_PATTERNS,
  quiltingPath,
  quiltingThreads,
  quiltingPattern,
} from './quilting.ts';

const STRIPS: TernIds[] = [
  [0, 31, 62],
  [5, 32, 59],
  [2, 3, 7],
  [4, 34, 55],
  [1, 2, 0],
  [9, 10, 11],
];

void test('the pattern does not depend on the order the strips were found in', () => {
  const pattern = quiltingPattern(STRIPS);
  assert.ok(QUILTING_PATTERNS.includes(pattern));
  assert.equal(quiltingPattern(STRIPS.toReversed()), pattern);
});

void test('different quilts get different patterns', () => {
  const seen = new Set(
    QUILTING_PATTERNS.map((_, n) => quiltingPattern([[n, 40, 50]]))
  );
  assert.equal(seen.size, QUILTING_PATTERNS.length);
});

void test('every pattern stays on the quilt at every size it is drawn at', () => {
  const sizes: readonly (readonly [number, number, number])[] = [
    [90, 180, 30],
    [180, 90, 30],
    [39, 78, 13],
    [192, 384, 64],
    [252, 84, 42],
  ];
  for (const pattern of QUILTING_PATTERNS) {
    for (const [width, height, unit] of sizes) {
      const path = quiltingPath(pattern, width, height, unit);
      assert.match(path, /^M/, `${pattern} ${width}x${height}`);
      const numbers = [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)];
      assert.ok(numbers.length > 10, `${pattern} has stitches`);
      for (const [, x, y] of numbers) {
        assert.ok(Number(x) >= 0 && Number(x) <= width, `${pattern} x ${x}`);
        assert.ok(Number(y) >= 0 && Number(y) <= height, `${pattern} y ${y}`);
      }
    }
  }
});

void test('a quilt with no size has no stitching', () => {
  assert.equal(quiltingPath('waves', 0, 100, 20), '');
});

void test('every pattern has two threads, which together are its whole path', () => {
  for (const pattern of QUILTING_PATTERNS) {
    const threads = quiltingThreads(pattern, 90, 180, 30);
    assert.equal(threads.length, 2);
    for (const thread of threads) assert.match(thread, /^M/, pattern);
    assert.equal(threads.join(''), quiltingPath(pattern, 90, 180, 30));
  }
});
