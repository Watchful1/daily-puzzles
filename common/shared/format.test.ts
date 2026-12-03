import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPuzzleDate, formatTime } from './format.ts';

void test('formatTime', () => {
  assert.equal(formatTime(83456), '1:23.4');
  assert.equal(formatTime(5020), '0:05.0');
  assert.equal(formatTime(0), '0:00.0');
  assert.equal(formatTime(99), '0:00.0');
  assert.equal(formatTime(59999), '0:59.9');
  assert.equal(formatTime(60000), '1:00.0');
  assert.equal(formatTime(3_599_999), '59:59.9');
  assert.equal(formatTime(3_600_000), 'over an hour');
  assert.equal(formatTime(86_400_000), 'over an hour');
});

void test('formatTime treats bad input as zero', () => {
  for (const bad of [-5, -Infinity, Infinity, NaN]) {
    assert.equal(formatTime(bad), '0:00.0');
  }
});

void test('formatPuzzleDate', () => {
  assert.equal(formatPuzzleDate('2026-11-20'), 'Friday, November 20, 2026');
  assert.equal(formatPuzzleDate('2024-02-29'), 'Thursday, February 29, 2024');
  assert.equal(formatPuzzleDate('2027-01-01'), 'Friday, January 1, 2027');
  assert.equal(formatPuzzleDate('2026-12-31'), 'Thursday, December 31, 2026');
});
