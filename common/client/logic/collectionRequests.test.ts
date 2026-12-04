import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLLECTION_RESULTS_LIMIT } from '../../shared/constants.ts';
import { planResultRequests } from './collectionRequests.ts';

const dates = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => `d${i}`);

void test('dates already asked for are left out, and a date is asked for once', () => {
  assert.deepEqual(planResultRequests(['a', 'b', 'a', 'c'], new Set(['b'])), [
    ['a', 'c'],
  ]);
  assert.deepEqual(planResultRequests(['a'], new Set(['a'])), []);
  assert.deepEqual(planResultRequests([], new Set()), []);
});

void test('requests are no larger than the server answers', () => {
  const batches = planResultRequests(
    dates(COLLECTION_RESULTS_LIMIT * 2 + 1),
    new Set()
  );
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [COLLECTION_RESULTS_LIMIT, COLLECTION_RESULTS_LIMIT, 1]
  );
  assert.deepEqual(batches.flat(), dates(COLLECTION_RESULTS_LIMIT * 2 + 1));
  assert.deepEqual(
    planResultRequests(dates(5), new Set(), 2).map((batch) => batch.length),
    [2, 2, 1]
  );
});
