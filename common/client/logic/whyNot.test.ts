import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PATCHWORK, TERN } from '../../shared/apps.ts';
import type { GameAction, GameState } from './gameState.ts';
import { initialGameState, step } from './gameState.ts';
import { lookById } from './looks.ts';
import { paletteById } from './palette.ts';
import { gameStatus, whyNot } from './status.ts';

const quilt = { look: lookById('quilt'), palette: paletteById('k4') };
const cards = { look: lookById('cards'), palette: paletteById('k4') };

// Solid patches: id = shape + 3 * colour + 27 * fabric.
const RED_CLAM_DIAMOND = 0;
const RED_CLAM_SQUARE = 1;
const RED_GINGHAM_SQUARE = 28;
const TEAL_GINGHAM_DIAMOND = 30;
const TEAL_GINGHAM_OCTAGON = 32;
const TEAL_HOUND_OCTAGON = 59;

const BOARD = [0, 28, 59, 32, 1, 30, 2, 3, 4, 5, 6, 7];

const run = (state: GameState, actions: readonly GameAction[]): GameState =>
  actions.reduce((current, action) => step(current, action).state, state);

const taps = (ids: readonly number[]): GameAction[] =>
  ids.map((card) => ({ type: 'tap', card, atMs: 0 }));

void test('one broken property is spelled out', () => {
  assert.equal(
    whyNot(
      PATCHWORK,
      [RED_CLAM_DIAMOND, RED_GINGHAM_SQUARE, TEAL_HOUND_OCTAGON],
      quilt
    ),
    'two red, one teal'
  );
});

void test('two broken properties are named, more are counted', () => {
  assert.equal(
    whyNot(
      PATCHWORK,
      [RED_CLAM_DIAMOND, RED_GINGHAM_SQUARE, TEAL_GINGHAM_OCTAGON],
      quilt
    ),
    'colour and fabric are two and one'
  );
  assert.equal(
    whyNot(
      PATCHWORK,
      [RED_CLAM_DIAMOND, RED_CLAM_SQUARE, TEAL_GINGHAM_DIAMOND],
      quilt
    ),
    'three properties are two and one'
  );
});

void test('a real match has no reason, and Tern words its own', () => {
  assert.equal(whyNot(PATCHWORK, [0, 1, 2], quilt), '');
  // Two bars and a bolt, different in everything else.
  assert.equal(whyNot(TERN, [0, 39, 79], cards), 'two bars, one bolt');
});

void test('the reason shows while the guess shakes and stays until the next tap', () => {
  const wrong = [RED_CLAM_DIAMOND, RED_GINGHAM_SQUARE, TEAL_HOUND_OCTAGON];
  const shaken = run(initialGameState(BOARD), taps(wrong));
  const text = 'Not a strip: two red, one teal';
  const status = (state: GameState) =>
    gameStatus(PATCHWORK, state, 'idle', true, false, 'patches', quilt);
  assert.equal(status(shaken).text, text);
  assert.equal(status(shaken).tone, 'bad');

  const settled = run(shaken, [{ type: 'shakeDone' }]);
  assert.equal(settled.shaking, null);
  assert.deepEqual(settled.selected, []);
  assert.deepEqual(settled.wrong, wrong);
  assert.equal(status(settled).text, text);

  const next = run(settled, taps([RED_CLAM_SQUARE]));
  assert.equal(next.wrong, null);
  assert.equal(status(next).text, 'Tap three patches that make a strip');
});

void test('without the look, a wrong guess is named but not explained', () => {
  const shaken = run(initialGameState(BOARD), taps([0, 28, 59]));
  assert.equal(gameStatus(PATCHWORK, shaken, 'idle', true).text, 'Not a strip');
});

void test('finding a match clears the last wrong guess', () => {
  const state = run(initialGameState(BOARD), [
    ...taps([0, 28, 59]),
    { type: 'shakeDone' },
    ...taps([0, 1, 2]),
  ]);
  assert.equal(state.wrong, null);
  assert.equal(state.found.length, 1);
});
