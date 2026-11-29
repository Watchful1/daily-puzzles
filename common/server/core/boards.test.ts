import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateBoard } from '../../shared/puzzle.ts';
import { boardFor } from './boards.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

const DATE = '2026-11-20';

void test('boardFor is the board generated for the date', () => {
  assert.deepEqual(boardFor(TERN, DATE), generateBoard(TERN, DATE));
  assert.deepEqual(boardFor(TERN, DATE), boardFor(TERN, DATE));
  assert.notDeepEqual(boardFor(TERN, DATE), boardFor(TERN, '2026-11-21'));
});

void test('boardFor returns a copy, so callers cannot change the cached board', () => {
  const first = boardFor(TERN, DATE);
  first.fill(-1);
  assert.deepEqual(boardFor(TERN, DATE), generateBoard(TERN, DATE));
});

void test('boardFor gives each app its own board for a date', () => {
  assert.deepEqual(boardFor(PATCHWORK, DATE), generateBoard(PATCHWORK, DATE));
  assert.notDeepEqual(boardFor(PATCHWORK, DATE), boardFor(TERN, DATE));
});
