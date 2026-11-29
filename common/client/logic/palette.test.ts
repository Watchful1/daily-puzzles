import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PATCHWORK, TERN } from '../../shared/apps.ts';
import type { Card } from '../../shared/cards.ts';
import { describeCard, describeTern } from './cardText.ts';
import { EXAMPLE_TERN, exampleTernExplanation } from './examples.ts';
import { lookById } from './looks.ts';
import {
  DEFAULT_PALETTE,
  DEFAULT_PALETTE_ID,
  PALETTES,
  paletteById,
  readStoredPaletteId,
  storePaletteId,
} from './palette.ts';

const classic = paletteById('k4');
const sunset = paletteById('k1');

void test('the default palette is Classic (k4) and both palettes are listed', () => {
  assert.equal(DEFAULT_PALETTE_ID, 'k4');
  assert.equal(DEFAULT_PALETTE, classic);
  assert.deepEqual(
    PALETTES.map((palette) => palette.name),
    ['Classic', 'Sunset']
  );
  assert.deepEqual(classic.hex, ['#0e8f8f', '#e8452c', '#4b3fc7']);
  assert.deepEqual(sunset.hex, ['#0b6e75', '#f2b705', '#c8463a']);
});

void test('paletteById falls back to the default for unknown or missing values', () => {
  assert.equal(paletteById('k1'), sunset);
  assert.equal(paletteById('k4'), classic);
  for (const value of ['', 'k2', 'sunset', null, undefined, 4, {}]) {
    assert.equal(paletteById(value), DEFAULT_PALETTE, String(value));
  }
});

void test('storage that is unavailable reads as nothing and ignores writes', () => {
  // Node has no localStorage, so every access throws and must be swallowed.
  assert.equal(readStoredPaletteId(), null);
  assert.doesNotThrow(() => storePaletteId('k1'));
});

const cardOf = (colour: Card['colour']): Card => ({
  shape: 1,
  colour,
  count: 1,
  fill: 2,
});

void test('describeCard uses the active palette colour name', () => {
  assert.equal(describeCard(cardOf(0), classic), 'two teal striped bolts');
  assert.equal(describeCard(cardOf(1), classic), 'two red striped bolts');
  assert.equal(describeCard(cardOf(2), classic), 'two indigo striped bolts');
  assert.equal(describeCard(cardOf(0), sunset), 'two teal striped bolts');
  assert.equal(describeCard(cardOf(1), sunset), 'two yellow striped bolts');
  assert.equal(describeCard(cardOf(2), sunset), 'two red striped bolts');
});

void test('describeTern joins the card names in the palette', () => {
  assert.equal(
    describeTern([cardOf(1), cardOf(2)], classic),
    'two red striped bolts, two indigo striped bolts'
  );
});

void test('the example tern explanation names its colour in each palette', () => {
  assert.equal(EXAMPLE_TERN[0].colour, 1);
  assert.match(
    exampleTernExplanation(TERN, lookById('cards'), classic),
    /colours all red,/
  );
  assert.match(
    exampleTernExplanation(TERN, lookById('cards'), sunset),
    /colours all yellow,/
  );
  assert.doesNotMatch(
    exampleTernExplanation(TERN, lookById('cards'), classic),
    /yellow/
  );
});

void test('the example explanation leaves out a property the app holds fixed', () => {
  assert.equal(
    exampleTernExplanation(TERN, lookById('cards'), classic),
    'Shapes all different, colours all red, numbers all different, fills all solid. Every property is all the same or all different.'
  );
  assert.equal(
    exampleTernExplanation(PATCHWORK, lookById('quilt'), classic),
    'Shapes all different, colours all teal, fabrics all clamshell. Every property is all the same or all different.'
  );
});
