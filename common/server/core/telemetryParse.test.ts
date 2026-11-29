import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnd, parseInteraction, parseProgress } from './telemetryParse.ts';

void test('progress needs a journey id and a number from 0 to 1', () => {
  const good = parseProgress({
    journeyId: 'j1',
    progress: 0.5,
    action: 'tern_found',
  });
  assert.deepEqual(good, {
    ok: true,
    value: {
      journeyId: 'j1',
      progress: 0.5,
      action: 'tern_found',
      actionDetails: undefined,
    },
  });
  for (const body of [
    null,
    [],
    { progress: 0.5 },
    { journeyId: '', progress: 0.5 },
    { journeyId: 'j', progress: 1.1 },
    { journeyId: 'j', progress: -0.1 },
    { journeyId: 'j', progress: '0.5' },
    { journeyId: 'j', progress: Number.NaN },
    { journeyId: 'j', progress: 0.5, action: '' },
    { journeyId: 'j', progress: 0.5, actionDetails: 3 },
  ]) {
    assert.equal(parseProgress(body).ok, false, JSON.stringify(body));
  }
});

void test('interaction needs an action; the journey id may be missing', () => {
  const good = parseInteraction({ action: 'wrong_guess' });
  assert.deepEqual(good, {
    ok: true,
    value: { journeyId: '', action: 'wrong_guess', actionDetails: '' },
  });
  assert.equal(parseInteraction({ journeyId: 'j', action: 'a' }).ok, true);
  assert.equal(parseInteraction({ journeyId: 3, action: 'a' }).ok, false);
  assert.equal(parseInteraction({}).ok, false);
  assert.equal(parseInteraction({ action: 'x'.repeat(201) }).ok, false);
});

void test('end needs a journey id; the game result is optional but whole', () => {
  assert.deepEqual(parseEnd({ journeyId: 'j' }), {
    ok: true,
    value: { journeyId: 'j', complete: false, game: undefined },
  });
  assert.deepEqual(
    parseEnd({
      journeyId: 'j',
      complete: true,
      game: { win: true, score: 41_200 },
    }),
    {
      ok: true,
      value: {
        journeyId: 'j',
        complete: true,
        game: { win: true, score: 41_200 },
      },
    }
  );
  assert.equal(parseEnd({}).ok, false);
  assert.equal(parseEnd({ journeyId: 'j', complete: 'yes' }).ok, false);
  assert.equal(parseEnd({ journeyId: 'j', game: { win: true } }).ok, false);
  assert.equal(parseEnd({ journeyId: 'j', game: 3 }).ok, false);
});
