import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BOARD_SIZE,
  CARD_COUNT,
  TERNS_PER_BOARD,
  cardFromId,
  findTerns,
} from './cards.ts';
import {
  generateBoard,
  isValidDateString,
  puzzleDateAt,
  utcDateString,
} from './puzzle.ts';
import { PATCHWORK, TERN } from './apps.ts';

void test('isValidDateString', () => {
  for (const ok of ['2026-11-20', '2024-02-29', '2000-02-29', '0999-01-01']) {
    assert.equal(isValidDateString(ok), true, ok);
  }
  const bad = [
    '2026-02-29',
    '1900-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-1-1',
    '20261120',
    '2026-11-20T00:00',
    ' 2026-11-20',
    '',
    'abcd-ef-gh',
  ];
  for (const date of bad) {
    assert.equal(isValidDateString(date), false, date);
  }
});

void test('utcDateString', () => {
  assert.equal(utcDateString(Date.UTC(2026, 10, 20, 23, 59, 59)), '2026-11-20');
  assert.equal(utcDateString(Date.UTC(2026, 10, 21, 0, 0, 0)), '2026-11-21');
  assert.equal(utcDateString(0), '1970-01-01');
});

const SNAPSHOT = [35, 38, 43, 36, 13, 7, 42, 50, 79, 37, 39, 5];

void test('generateBoard is deterministic per date', () => {
  assert.deepEqual(
    generateBoard(TERN, '2026-11-20'),
    generateBoard(TERN, '2026-11-20')
  );
});

void test('different dates give different boards', () => {
  assert.notDeepEqual(
    generateBoard(TERN, '2026-11-20'),
    generateBoard(TERN, '2026-11-21')
  );
});

void test('generateBoard snapshot for 2026-11-20', () => {
  assert.deepEqual(generateBoard(TERN, '2026-11-20'), SNAPSHOT);
});

void test('generateBoard throws on invalid dates', () => {
  for (const bad of ['2026-02-30', 'nope', '', '2026-1-1']) {
    assert.throws(() => generateBoard(TERN, bad), Error, bad);
  }
});

void test('generateBoard gives valid, distinct boards for a leap year', () => {
  const keys = new Set<string>();
  const start = Date.UTC(2028, 0, 1);
  const started = performance.now();
  for (let day = 0; day < 366; day++) {
    const board = generateBoard(TERN, utcDateString(start + day * 86_400_000));
    assert.equal(board.length, BOARD_SIZE);
    assert.equal(new Set(board).size, BOARD_SIZE);
    for (const id of board)
      assert.ok(Number.isInteger(id) && id >= 0 && id < CARD_COUNT);
    assert.equal(findTerns(board).length, TERNS_PER_BOARD);
    keys.add(board.join(','));
  }
  assert.ok(keys.size >= 365, `only ${keys.size} distinct boards`);
  assert.ok((performance.now() - started) / 366 < 50);
});

void test('puzzleDateAt turns over at 10:00:00.000 UTC', () => {
  assert.equal(
    puzzleDateAt(Date.UTC(2026, 10, 20, 9, 59, 59, 999)),
    '2026-11-19'
  );
  assert.equal(puzzleDateAt(Date.UTC(2026, 10, 20, 10, 0, 0, 0)), '2026-11-20');
  assert.equal(
    puzzleDateAt(Date.UTC(2026, 10, 20, 23, 59, 59, 999)),
    '2026-11-20'
  );
  assert.equal(
    puzzleDateAt(Date.UTC(2026, 10, 21, 9, 59, 59, 999)),
    '2026-11-20'
  );
  assert.equal(puzzleDateAt(Date.UTC(2026, 0, 1, 0, 0, 0, 0)), '2025-12-31');
});

void test('each app has its own boards, and each has exactly six terns', () => {
  const tern = generateBoard(TERN, '2026-11-20');
  const quilt = generateBoard(PATCHWORK, '2026-11-20');
  assert.notDeepEqual(quilt, tern);
  assert.equal(findTerns(quilt).length, TERNS_PER_BOARD);
  assert.equal(quilt.length, BOARD_SIZE);
  assert.deepEqual(quilt, generateBoard(PATCHWORK, '2026-11-20'));
});

void test('every Patchwork board is twelve solid patches with six strips', () => {
  const start = Date.UTC(2026, 10, 1);
  const keys = new Set<string>();
  for (let day = 0; day < 366; day++) {
    const board = generateBoard(
      PATCHWORK,
      utcDateString(start + day * 86_400_000)
    );
    assert.equal(new Set(board).size, BOARD_SIZE);
    assert.ok(board.every((id) => cardFromId(id).count === 0));
    assert.equal(findTerns(board).length, TERNS_PER_BOARD);
    keys.add(board.join(','));
  }
  assert.ok(keys.size >= 365, `only ${keys.size} distinct boards`);
});
