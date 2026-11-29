import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_INTERACTIONS_PER_JOURNEY,
  initialJourneyState,
  nextJourney,
} from './journey.ts';
import type { JourneyCall, JourneyEvent, JourneyState } from './journey.ts';

/** Feeds the events in order and returns every call made. */
const run = (
  events: JourneyEvent[],
  from: JourneyState = initialJourneyState(false)
): { calls: JourneyCall[]; state: JourneyState } => {
  let state = from;
  const calls: JourneyCall[] = [];
  for (const event of events) {
    const step = nextJourney(state, event);
    state = step.state;
    calls.push(...step.calls);
  }
  return { calls, state };
};

void test('Play on a ranked attempt starts a journey, once', () => {
  const { calls } = run([
    { type: 'play', ranked: true },
    { type: 'play', ranked: true },
  ]);
  assert.deepEqual(calls, [{ kind: 'start' }]);
});

void test('a ranked player with a journey kept across a reload does not start another', () => {
  const { calls } = run(
    [{ type: 'play', ranked: true }],
    initialJourneyState(true)
  );
  assert.deepEqual(calls, []);
});

void test('each tern is a progress of found / 6, in order and never repeated', () => {
  const found = [1, 2, 3, 4, 5, 6].map((n): JourneyEvent => ({
    type: 'tern_found',
    found: n,
  }));
  const { calls } = run([
    { type: 'play', ranked: true },
    ...found,
    { type: 'tern_found', found: 6 },
    { type: 'tern_found', found: 3 },
  ]);
  assert.deepEqual(calls, [
    { kind: 'start' },
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      kind: 'progress',
      progress: n / 6,
      action: 'tern_found',
    })),
  ]);
  const progress = calls.flatMap((call) =>
    call.kind === 'progress' ? [call.progress] : []
  );
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((p) => p > 0 && p <= 1));
});

void test('the journey ends once, with the time as the score, and then goes quiet', () => {
  const { calls, state } = run([
    { type: 'play', ranked: true },
    { type: 'tern_found', found: 6 },
    { type: 'completed', timeMs: 41_200 },
    { type: 'completed', timeMs: 41_200 },
    { type: 'wrong_guess' },
    { type: 'tern_found', found: 6 },
  ]);
  assert.deepEqual(
    calls.filter((call) => call.kind === 'end'),
    [{ kind: 'end', complete: true, win: true, score: 41_200 }]
  );
  assert.equal(calls.at(-1)?.kind, 'end');
  assert.equal(state.active, false);
});

void test('practice and logged-out play send nothing', () => {
  const { calls } = run([
    { type: 'play', ranked: false },
    { type: 'tern_found', found: 1 },
    { type: 'wrong_guess' },
    { type: 'tutorial_opened' },
    { type: 'completed', timeMs: 30_000 },
  ]);
  assert.deepEqual(calls, []);
});

void test('wrong guesses and the rules are interactions while a journey is active', () => {
  const { calls } = run([
    { type: 'tutorial_opened' },
    { type: 'play', ranked: true },
    { type: 'wrong_guess' },
    { type: 'tutorial_opened' },
  ]);
  assert.deepEqual(calls, [
    { kind: 'start' },
    { kind: 'interaction', action: 'wrong_guess' },
    { kind: 'interaction', action: 'tutorial_opened' },
  ]);
});

void test('interactions are capped per journey', () => {
  const events: JourneyEvent[] = [{ type: 'play', ranked: true }];
  for (let i = 0; i < MAX_INTERACTIONS_PER_JOURNEY + 5; i += 1) {
    events.push({ type: 'wrong_guess' });
  }
  const { calls } = run(events);
  assert.equal(
    calls.filter((call) => call.kind === 'interaction').length,
    MAX_INTERACTIONS_PER_JOURNEY
  );
});

void test('nothing is sent for progress or the end without an active journey', () => {
  const { calls } = run([
    { type: 'tern_found', found: 2 },
    { type: 'completed', timeMs: 50_000 },
  ]);
  assert.deepEqual(calls, []);
});
