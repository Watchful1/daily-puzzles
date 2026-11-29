import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextPuzzleAt } from './puzzle.ts';

const utc = (
  y: number,
  m: number,
  d: number,
  h = 0,
  min = 0,
  s = 0,
  ms = 0
): number => Date.UTC(y, m - 1, d, h, min, s, ms);

void test('before 10:00 UTC the next puzzle is at 10:00 the same day', () => {
  assert.equal(nextPuzzleAt(utc(2026, 11, 20, 0, 0)), utc(2026, 11, 20, 10));
  assert.equal(
    nextPuzzleAt(utc(2026, 11, 20, 9, 59, 59, 999)),
    utc(2026, 11, 20, 10)
  );
});

void test('exactly at 10:00 UTC the next puzzle is a day later', () => {
  assert.equal(nextPuzzleAt(utc(2026, 11, 20, 10)), utc(2026, 11, 21, 10));
});

void test('after 10:00 UTC the next puzzle is at 10:00 the next day', () => {
  assert.equal(
    nextPuzzleAt(utc(2026, 11, 20, 10, 0, 0, 1)),
    utc(2026, 11, 21, 10)
  );
  assert.equal(
    nextPuzzleAt(utc(2026, 11, 20, 23, 59, 59, 999)),
    utc(2026, 11, 21, 10)
  );
});

void test('it crosses month and year ends', () => {
  assert.equal(nextPuzzleAt(utc(2026, 12, 31, 12)), utc(2027, 1, 1, 10));
  assert.equal(nextPuzzleAt(utc(2028, 2, 28, 12)), utc(2028, 2, 29, 10));
});
