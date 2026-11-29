import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Trit } from './cards.ts';
import {
  CARD_COUNT,
  cardFromId,
  cardToId,
  findTerns,
  isTern,
  normalizeTern,
  ternKey,
} from './cards.ts';

const FIXED: [Trit, Trit, Trit, Trit][] = [
  [0, 1, 2, 1],
  [0, 0, 0, 2],
  [2, 2, 1, 2],
  [1, 2, 0, 1],
  [2, 2, 1, 1],
  [0, 2, 2, 0],
  [1, 0, 0, 0],
  [1, 1, 2, 2],
  [2, 1, 0, 2],
  [2, 0, 2, 0],
  [1, 1, 1, 0],
  [0, 0, 1, 1],
];

void test('card ids round trip for all 81 cards', () => {
  for (let id = 0; id < CARD_COUNT; id++) {
    assert.equal(cardToId(cardFromId(id)), id);
  }
  assert.deepEqual(cardFromId(0), { shape: 0, colour: 0, count: 0, fill: 0 });
  assert.deepEqual(cardFromId(80), { shape: 2, colour: 2, count: 2, fill: 2 });
  assert.deepEqual(cardFromId(1 + 3 * 2 + 27), {
    shape: 1,
    colour: 2,
    count: 0,
    fill: 1,
  });
});

void test('cardFromId rejects invalid ids', () => {
  for (const bad of [-1, 81, 1.5, NaN, Infinity]) {
    assert.throws(() => cardFromId(bad), RangeError);
  }
});

void test('isTern known cases', () => {
  assert.equal(isTern(0, 1, 2), true);
  assert.equal(isTern(0, 3, 6), true);
  assert.equal(isTern(0, 13, 26), true);
  assert.equal(isTern(0, 1, 5), false);
  assert.equal(isTern(0, 0, 0), false);
  assert.equal(isTern(0, 0, 1), false);
  assert.equal(isTern(0, 1, 0), false);
  assert.equal(isTern(0, 1, 81), false);
  assert.equal(isTern(-1, 1, 2), false);
  assert.equal(isTern(0, 1.5, 2), false);
});

void test('isTern ignores order', () => {
  assert.equal(isTern(2, 0, 1), true);
  assert.equal(isTern(5, 0, 1), false);
});

void test('every pair completes to exactly one tern', () => {
  for (let a = 0; a < CARD_COUNT; a++) {
    for (let b = a + 1; b < CARD_COUNT; b++) {
      let count = 0;
      for (let c = 0; c < CARD_COUNT; c++) if (isTern(a, b, c)) count++;
      assert.equal(count, 1);
    }
  }
});

void test('normalizeTern and ternKey', () => {
  assert.deepEqual(normalizeTern([40, 3, 17]), [3, 17, 40]);
  assert.equal(ternKey([40, 3, 17]), '3-17-40');
  assert.throws(() => normalizeTern([1, 2]));
  assert.throws(() => normalizeTern([1, 2, 3, 4]));
  assert.throws(() => normalizeTern([1, 1, 2]));
  assert.throws(() => normalizeTern([1, 2, 81]));
  assert.throws(() => normalizeTern([1, 2, 1.5]));
});

void test('findTerns matches a brute-force count', () => {
  const board = [0, 1, 2, 5, 9, 13, 26, 30, 44, 50, 61, 80];
  let expected = 0;
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        const a = board[i];
        const b = board[j];
        const c = board[k];
        if (a === undefined || b === undefined || c === undefined)
          throw new Error('unreachable');
        const x = cardFromId(a);
        const y = cardFromId(b);
        const z = cardFromId(c);
        const ok = (['shape', 'colour', 'count', 'fill'] as const).every(
          (p) => {
            const size = new Set([x[p], y[p], z[p]]).size;
            return size === 1 || size === 3;
          }
        );
        if (ok) expected++;
      }
    }
  }
  const terns = findTerns(board);
  assert.equal(terns.length, expected);
  assert.ok(expected > 0);
  for (const t of terns) {
    assert.deepEqual(t, normalizeTern(t));
    assert.equal(isTern(...t), true);
  }
});

void test('findTerns lists terns in ascending order', () => {
  const keys = findTerns([80, 0, 1, 2, 3, 6, 4, 5, 7, 8]).map(ternKey);
  assert.ok(keys.length > 0);
  const nums = keys.map((k) => k.split('-').map(Number));
  for (let i = 1; i < nums.length; i++) {
    const p = nums[i - 1];
    const c = nums[i];
    if (p === undefined || c === undefined) throw new Error('unreachable');
    const cmp =
      (p[0] ?? 0) - (c[0] ?? 0) ||
      (p[1] ?? 0) - (c[1] ?? 0) ||
      (p[2] ?? 0) - (c[2] ?? 0);
    assert.ok(cmp < 0);
  }
});

void test('the fixed board has exactly six terns', () => {
  const board = FIXED.map(([shape, colour, count, fill]) =>
    cardToId({ shape, colour, count, fill })
  );
  assert.equal(new Set(board).size, 12);
  assert.equal(findTerns(board).length, 6);
});
