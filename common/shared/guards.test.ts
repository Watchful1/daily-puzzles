import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCardId, isRecord, isTernIds, isTernList } from './guards.ts';

void test('isRecord accepts plain objects only', () => {
  assert.equal(isRecord({}), true);
  assert.equal(isRecord({ a: 1 }), true);
  for (const bad of [null, undefined, [], 'x', 3, true]) {
    assert.equal(isRecord(bad), false);
  }
});

void test('isCardId accepts integers 0 to 80 only', () => {
  for (const good of [0, 1, 40, 80]) assert.equal(isCardId(good), true);
  for (const bad of [-1, 81, 1.5, NaN, Infinity, '3', null, undefined]) {
    assert.equal(isCardId(bad), false);
  }
});

void test('isTernIds needs three distinct valid card ids', () => {
  assert.equal(isTernIds([0, 1, 2]), true);
  assert.equal(isTernIds([80, 0, 40]), true);
  for (const bad of [
    [0, 1],
    [0, 1, 2, 3],
    [1, 1, 2],
    [0, 1, 81],
    [0, 1, -1],
    [0, 1, 2.5],
    [0, 1, '2'],
    'abc',
    null,
    {},
  ]) {
    assert.equal(isTernIds(bad), false);
  }
});

void test('isTernList needs every entry to be a tern', () => {
  assert.equal(isTernList([]), true);
  assert.equal(isTernList([[0, 1, 2]]), true);
  assert.equal(
    isTernList([
      [0, 1, 2],
      [1, 1, 2],
    ]),
    false
  );
  assert.equal(isTernList([[0, 1, 2], 'x']), false);
  assert.equal(isTernList('x'), false);
});
