import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CardId, TernIds } from '../../shared/api.ts';
import {
  FIXTURE_BOARD,
  FIXTURE_TERNS,
  findNonTern,
} from '../testSupport/fixtures.ts';
import type { GameAction, GameState } from './gameState.ts';
import { initialGameState, reconcileFound, step } from './gameState.ts';

const run = (state: GameState, actions: GameAction[]) => {
  let current = state;
  const effects = [];
  for (const action of actions) {
    const result = step(current, action);
    current = result.state;
    if (result.effect) effects.push(result.effect);
  }
  return { state: current, effects };
};

const taps = (cards: readonly CardId[], atMs = 0): GameAction[] =>
  cards.map((card) => ({ type: 'tap', card, atMs }));

const first = FIXTURE_TERNS[0];
if (first === undefined) throw new Error('fixture has no terns');

void test('the fixture has six terns', () => {
  assert.equal(FIXTURE_TERNS.length, 6);
});

void test('tapping selects and tapping again deselects', () => {
  const start = initialGameState(FIXTURE_BOARD);
  const a = first[0];
  const selected = run(start, taps([a])).state;
  assert.deepEqual(selected.selected, [a]);
  const cleared = run(selected, taps([a])).state;
  assert.deepEqual(cleared.selected, []);
});

void test('ignores cards that are not on the board', () => {
  const start = initialGameState(FIXTURE_BOARD);
  const off = [...Array(81).keys()].find((id) => !FIXTURE_BOARD.includes(id));
  assert.notEqual(off, undefined);
  if (off === undefined) return;
  assert.deepEqual(run(start, taps([off])).state.selected, []);
});

void test('a new tern is found, clears the selection and emits one guess', () => {
  const { state, effects } = run(
    initialGameState(FIXTURE_BOARD),
    taps(first, 1234)
  );
  assert.deepEqual(state.found, [first]);
  assert.deepEqual(state.selected, []);
  assert.deepEqual(state.flash, first);
  assert.equal(state.shaking, null);
  assert.deepEqual(effects, [{ type: 'guess', tern: first, atMs: 1234 }]);
});

void test('the same tern in any tap order is already found, with no guess', () => {
  const start = initialGameState(FIXTURE_BOARD, [first]);
  const reversed = [...first].reverse();
  const { state, effects } = run(start, taps(reversed));
  assert.equal(state.notice, 'already_found');
  assert.deepEqual(state.selected, []);
  assert.deepEqual(state.found, [first]);
  assert.deepEqual(effects, []);
});

void test('the already-found notice goes at the next tap, so the next find is announced', () => {
  const start = initialGameState(FIXTURE_BOARD, [first]);
  const noticed = run(start, taps(first)).state;
  assert.equal(noticed.notice, 'already_found');
  const next = FIXTURE_TERNS[1];
  assert.ok(next);
  const [tapOne] = next;
  const tapped = run(noticed, taps([tapOne])).state;
  assert.equal(tapped.notice, null);
  assert.equal(tapped.noticeTern, null);
  const { state } = run(noticed, taps(next));
  assert.equal(state.notice, null);
  assert.deepEqual(state.flash, next);
  assert.equal(state.found.length, 2);
});

void test('a wrong guess shakes and locks every tap until shakeDone', () => {
  const wrong = findNonTern(FIXTURE_BOARD);
  const shaken = run(initialGameState(FIXTURE_BOARD), taps(wrong));
  assert.deepEqual(shaken.effects, []);
  assert.deepEqual(shaken.state.shaking, wrong);
  assert.deepEqual(shaken.state.found, []);

  const other = FIXTURE_BOARD.find((c) => !wrong.includes(c));
  assert.notEqual(other, undefined);
  if (other === undefined) return;
  const locked = run(shaken.state, taps([other, wrong[0]]));
  assert.deepEqual(locked.state, shaken.state);

  const done = run(shaken.state, [{ type: 'shakeDone' }]).state;
  assert.equal(done.shaking, null);
  assert.deepEqual(done.selected, []);
  const afterwards = run(done, taps([other]));
  assert.deepEqual(afterwards.state.selected, [other]);
});

void test('cards stay on the board and can join several terns', () => {
  const start = initialGameState(FIXTURE_BOARD);
  const counts = new Map<CardId, number>();
  for (const tern of FIXTURE_TERNS) {
    for (const card of tern) counts.set(card, (counts.get(card) ?? 0) + 1);
  }
  const multi = [...counts.values()].some((n) => n > 1);
  assert.equal(multi, true);
  const all = run(start, FIXTURE_TERNS.flatMap(taps));
  assert.equal(all.state.found.length, 6);
  assert.deepEqual(all.state.board, FIXTURE_BOARD);
});

void test('finding the sixth tern finishes the board and ignores further taps', () => {
  const all = run(initialGameState(FIXTURE_BOARD), FIXTURE_TERNS.flatMap(taps));
  assert.equal(all.state.finished, true);
  assert.equal(all.effects.length, 6);
  const after = run(all.state, taps([FIXTURE_BOARD[0] ?? 0]));
  assert.deepEqual(after.state, all.state);
});

void test('a state that starts with six found terns is finished', () => {
  assert.equal(initialGameState(FIXTURE_BOARD, FIXTURE_TERNS).finished, true);
});

void test('sync trusts the server list but keeps terns still waiting to be sent', () => {
  const [t0, t1, t2] = FIXTURE_TERNS;
  if (!t0 || !t1 || !t2) throw new Error('need three terns');
  const local = [t0, t1, t2];
  const here = (found: TernIds[]) => ({
    found,
    foundAtMs: found.map(() => 111),
  });
  const there = (found: TernIds[]) => ({
    found,
    foundAtMs: found.map((_, i) => 1000 * (i + 1)),
  });
  const terns = (found: TernIds[], pending: TernIds[]) =>
    reconcileFound(here(local), there(found), pending).found;
  assert.deepEqual(terns([t0], [t1, t2]), [t0, t1, t2]);
  assert.deepEqual(terns([t0], [t2]), [t0, t2]);
  assert.deepEqual(terns([t2, t0], []), [t2, t0]);
  assert.deepEqual(reconcileFound(here([]), there([t1]), []).found, [t1]);
});

void test('sync adopts the server split times for confirmed terns and keeps local ones for pending terns', () => {
  const [t0, t1, t2] = FIXTURE_TERNS;
  if (!t0 || !t1 || !t2) throw new Error('need three terns');
  const local = {
    found: [t0, t1, t2],
    foundAtMs: [4100, 8200, 12_300],
  };
  const merged = reconcileFound(local, { found: [t0], foundAtMs: [4000] }, [
    t1,
    t2,
  ]);
  assert.deepEqual(merged.found, [t0, t1, t2]);
  assert.deepEqual(merged.foundAtMs, [4000, 8200, 12_300]);
  // The server's own order and times win, including a null it does not know.
  const reordered = reconcileFound(
    local,
    { found: [t2, t0], foundAtMs: [null, 4000] },
    []
  );
  assert.deepEqual(reordered.found, [t2, t0]);
  assert.deepEqual(reordered.foundAtMs, [null, 4000]);
});

void test('a found tern records the stopwatch reading of the tap that completed it', () => {
  const second = FIXTURE_TERNS[1];
  if (second === undefined) throw new Error('need two terns');
  const { state, effects } = run(initialGameState(FIXTURE_BOARD), [
    ...taps(first, 5_432),
    ...taps(second, 9_876),
  ]);
  assert.deepEqual(state.foundAtMs, [5_432, 9_876]);
  assert.deepEqual(
    effects.map((effect) => effect.atMs),
    [5_432, 9_876]
  );
  // Only the tap that completes a tern counts, not the ones that select cards.
  const partial = run(
    initialGameState(FIXTURE_BOARD),
    taps(first.slice(0, 2), 700)
  );
  assert.deepEqual(partial.state.foundAtMs, []);
});

void test('a wrong guess and a repeated tern record no split', () => {
  const wrong = run(
    initialGameState(FIXTURE_BOARD),
    taps(findNonTern(FIXTURE_BOARD), 800)
  );
  assert.deepEqual(wrong.state.foundAtMs, []);
  const repeated = run(
    initialGameState(FIXTURE_BOARD, [first], [2_000]),
    taps(first, 9_000)
  );
  assert.deepEqual(repeated.state.foundAtMs, [2_000]);
});

void test('a state started from stored terns carries their splits, null where missing', () => {
  const state = initialGameState(
    FIXTURE_BOARD,
    FIXTURE_TERNS.slice(0, 2),
    [1500]
  );
  assert.deepEqual(state.foundAtMs, [1500, null]);
});

void test('sync can un-finish a board the server disagrees with', () => {
  const finished = initialGameState(FIXTURE_BOARD, FIXTURE_TERNS);
  const synced = run(finished, [
    {
      type: 'sync',
      server: {
        found: FIXTURE_TERNS.slice(0, 5),
        foundAtMs: [1, 2, 3, 4, 5],
      },
      pending: [],
    },
  ]).state;
  assert.equal(synced.found.length, 5);
  assert.equal(synced.finished, false);
});

void test('sync with an identical list returns the same state object', () => {
  const state = initialGameState(FIXTURE_BOARD, [first]);
  const result = step(state, {
    type: 'sync',
    server: { found: [first], foundAtMs: [null] },
    pending: [],
  });
  assert.equal(result.state, state);
  // The same terns with a different split time are a change.
  const timed = step(state, {
    type: 'sync',
    server: { found: [first], foundAtMs: [3_000] },
    pending: [],
  });
  assert.deepEqual(timed.state.foundAtMs, [3_000]);
});

void test('tapping a card that is flashing clears its flash and selects it', () => {
  const found = run(initialGameState(FIXTURE_BOARD), taps(first)).state;
  assert.deepEqual(found.flash, first);
  const [a, b] = first;
  const tapped = run(found, taps([a])).state;
  assert.deepEqual(tapped.selected, [a]);
  assert.deepEqual(tapped.flash, [b, first[2]]);
});

void test('the flash goes once every flashing card has been tapped', () => {
  const found = run(initialGameState(FIXTURE_BOARD), taps(first)).state;
  const tapped = run(found, taps([first[0], first[1]])).state;
  assert.deepEqual(tapped.flash, [first[2]]);
  const done = run(tapped, taps([first[2]])).state;
  assert.equal(done.flash, null);
});

void test('notice and flash clear on their done actions', () => {
  const s0 = run(initialGameState(FIXTURE_BOARD), taps(first)).state;
  assert.notEqual(s0.flash, null);
  assert.equal(run(s0, [{ type: 'flashDone' }]).state.flash, null);
  const s1 = run(initialGameState(FIXTURE_BOARD, [first]), taps(first)).state;
  assert.equal(run(s1, [{ type: 'noticeDone' }]).state.notice, null);
});

void test('the tern found last is kept past its flash, until the next tap or a hint', () => {
  const found = run(initialGameState(FIXTURE_BOARD), taps(first)).state;
  const settled = run(found, [{ type: 'flashDone' }]).state;
  assert.deepEqual(settled.lastFound, first);
  const [a] = first;
  assert.equal(run(settled, taps([a])).state.lastFound, null);
  assert.equal(
    run(settled, [{ type: 'hint', hint: null }]).state.lastFound,
    null
  );
});
