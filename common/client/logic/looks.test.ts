import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, Trit } from '../../shared/cards.ts';
import { CARD_COUNT, cardFromId } from '../../shared/cards.ts';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import {
  DEFAULT_LOOK,
  DEFAULT_LOOK_ID,
  LOOKS,
  LOOK_STORAGE_KEY,
  PROPERTIES,
  describeItems,
  lookById,
  propertyWord,
  readStoredLookId,
  storeLookId,
  valueName,
} from './looks.ts';
import { TERN_DEFINITION, ternDefinition } from './copy.ts';
import { initialGameState, step } from './gameState.ts';
import { splitsLayout } from './layout.ts';
import { paletteById } from './palette.ts';
import { gameStatus } from './status.ts';
import {
  checkLine,
  sceneSummary,
  stepCaption,
  storyFor,
} from './tutorialStory.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

const STORY = storyFor(TERN).scenes;

const classic = paletteById('k4');
const cards = lookById('cards');
const wheel = lookById('wheel');

const examples = STORY.flatMap((scene) =>
  scene.kind === 'example' ? [scene] : []
);
const [sceneA, sceneB, sceneC] = examples;

const card = (shape: Trit, colour: Trit, count: Trit, fill: Trit): Card => ({
  shape,
  colour,
  count,
  fill,
});

void test('the registry lists Cards and Wheel and Cards is the default', () => {
  assert.deepEqual(
    LOOKS.map((look) => look.id),
    ['cards', 'wheel']
  );
  assert.deepEqual(
    LOOKS.map((look) => look.name),
    ['Cards', 'Wheel']
  );
  assert.equal(DEFAULT_LOOK.id, 'cards');
  assert.equal(DEFAULT_LOOK_ID, 'cards');
  assert.equal(LOOK_STORAGE_KEY, 'tern.look');
});

void test('lookById finds a look and falls back to Cards for unknown, missing or removed values', () => {
  assert.equal(lookById('wheel'), wheel);
  assert.equal(lookById('cards'), cards);
  for (const value of [
    'skyline',
    'constellation',
    '',
    'Wheel',
    'k4',
    null,
    undefined,
    3,
    {},
  ]) {
    assert.equal(lookById(value), DEFAULT_LOOK, String(value));
  }
});

void test('storage that is unavailable reads as nothing and ignores writes', () => {
  // Node has no localStorage, so every access throws and must be swallowed.
  assert.equal(readStoredLookId(), null);
  assert.doesNotThrow(() => storeLookId('wheel'));
});

void test('Wheel names the four properties as Cards does', () => {
  const labels = (look: typeof cards) =>
    PROPERTIES.map((property) => look.labels[property]);
  assert.deepEqual(labels(cards), ['Shape', 'Colour', 'Number', 'Fill']);
  assert.deepEqual(labels(wheel), labels(cards));
  assert.equal(propertyWord(wheel, 'number'), 'number');
  assert.deepEqual(wheel.plurals, cards.plurals);
});

void test('Wheel calls its items tokens and draws them round', () => {
  assert.equal(wheel.noun, 'token');
  assert.equal(wheel.nouns, 'tokens');
  assert.equal(wheel.round, true);
  assert.equal(wheel.itemAspect, 1);
  assert.equal(cards.round, false);
  assert.equal(cards.itemAspect, 1.5);
});

void test('every value of every property has its own name in every look', () => {
  for (const look of LOOKS) {
    for (const property of PROPERTIES) {
      const names = look.valueNames(property, classic);
      assert.equal(new Set(names).size, 3, `${look.id} ${property}`);
      for (const name of names) assert.ok(name.length > 0);
    }
  }
});

void test('Cards names items as it always did', () => {
  assert.equal(
    cards.describe(card(1, 1, 1, 2), classic),
    'two red striped bolts'
  );
  assert.equal(cards.describe(card(0, 0, 0, 0), classic), 'one teal solid bar');
});

void test('every one of the 81 items has a different name in every look', () => {
  for (const look of LOOKS) {
    const names = new Set<string>();
    for (let id = 0; id < CARD_COUNT; id++) {
      names.add(look.describe(cardFromId(id), classic));
    }
    assert.equal(names.size, CARD_COUNT, look.id);
  }
});

void test('Wheel names items exactly as Cards does, in either palette', () => {
  const sunset = paletteById('k1');
  for (let id = 0; id < CARD_COUNT; id++) {
    const item = cardFromId(id);
    for (const palette of [classic, sunset]) {
      assert.equal(
        wheel.describe(item, palette),
        cards.describe(item, palette)
      );
    }
  }
  assert.equal(
    wheel.describe(card(1, 1, 1, 2), classic),
    'two red striped bolts'
  );
  assert.equal(
    wheel.describe(card(1, 1, 1, 2), sunset),
    'two yellow striped bolts'
  );
});

void test('both looks take their colours from the palette', () => {
  const sunset = paletteById('k1');
  for (const look of LOOKS) {
    assert.deepEqual(look.colourHex(sunset), sunset.hex, look.id);
    assert.deepEqual(look.colourHex(classic), classic.hex, look.id);
    for (const property of PROPERTIES) {
      assert.deepEqual(
        look.valueNames(property, sunset),
        cards.valueNames(property, sunset)
      );
    }
  }
});

void test('describeItems joins the names of several items', () => {
  assert.equal(
    describeItems(wheel, [card(1, 1, 1, 2), card(0, 0, 0, 0)], classic),
    'two red striped bolts, one teal solid bar'
  );
});

void test('the tutorial captions use the property labels and value names of the look', () => {
  assert.ok(sceneA && sceneB && sceneC);
  for (const look of [cards, wheel]) {
    assert.deepEqual(checkLine(sceneA.cards, 'shape', look, classic), {
      text: 'Shape: all different ✓',
      passes: true,
    });
    assert.equal(
      checkLine(sceneA.cards, 'colour', look, classic).text,
      'Colour: all the same ✓'
    );
    assert.equal(
      checkLine(sceneA.cards, 'number', look, classic).text,
      'Number: all different ✓'
    );
    assert.equal(
      checkLine(sceneA.cards, 'fill', look, classic).text,
      'Fill: all the same ✓'
    );
    assert.deepEqual(checkLine(sceneB.cards, 'fill', look, classic), {
      text: 'Fill: two solid, one outlined ✗',
      passes: false,
    });
  }
});

void test('a mixed property reads the same way in every look', () => {
  const mixed = [card(0, 0, 0, 0), card(0, 0, 0, 0), card(0, 0, 2, 0)] as const;
  for (const look of LOOKS) {
    assert.equal(
      checkLine(mixed, 'number', look, classic).text,
      `${look.labels.number}: two with 1, one with 3 ✗`
    );
  }
  const shapes = [
    card(0, 0, 0, 0),
    card(0, 0, 0, 0),
    card(1, 0, 0, 0),
  ] as const;
  assert.equal(
    checkLine(shapes, 'shape', cards, classic).text,
    'Shape: two bars, one bolt ✗'
  );
  assert.equal(
    checkLine(shapes, 'shape', wheel, classic).text,
    'Shape: two bars, one bolt ✗'
  );
});

void test('every step and summary has text in every look', () => {
  for (const look of LOOKS) {
    for (const scene of STORY) {
      for (const step of scene.steps) {
        assert.ok(stepCaption(TERN, scene, step, look, classic).length > 0);
      }
      assert.ok(sceneSummary(TERN, scene, look, classic).length > 0);
    }
  }
  assert.ok(sceneA);
  const summary = sceneSummary(TERN, sceneA, wheel, classic);
  assert.ok(summary.includes('Shape: all different'));
  assert.ok(summary.includes('red'));
});

void test('the status hint, the definition and the how-to name the items of the look', () => {
  const state = initialGameState(FIXTURE_BOARD);
  assert.equal(
    gameStatus(TERN, state, 'idle', true).text,
    'Tap three cards that make a tern'
  );
  assert.equal(
    gameStatus(TERN, state, 'idle', true, false, wheel.nouns).text,
    'Tap three tokens that make a tern'
  );
  assert.equal(ternDefinition(TERN, cards.nouns), TERN_DEFINITION);
  assert.ok(
    ternDefinition(TERN, wheel.nouns).startsWith(
      'Twelve tokens hide six terns.'
    )
  );
});

void test('a repeated guess records which tern it was, until the notice clears', () => {
  const first = FIXTURE_TERNS[0];
  assert.ok(first);
  const start = initialGameState(FIXTURE_BOARD);
  let state = start;
  for (const card of first)
    state = step(state, { type: 'tap', card, atMs: 1 }).state;
  assert.equal(state.noticeTern, null);
  state = step(state, { type: 'flashDone' }).state;
  for (const card of first)
    state = step(state, { type: 'tap', card, atMs: 2 }).state;
  assert.equal(state.notice, 'already_found');
  assert.deepEqual(state.noticeTern, first);
  state = step(state, { type: 'noticeDone' }).state;
  assert.equal(state.noticeTern, null);
});

void test('split rows size for the item aspect of the look', () => {
  const cardsRows = splitsLayout(380, 330, 6, cards.itemAspect);
  const nodeRows = splitsLayout(380, 330, 6, wheel.itemAspect);
  assert.equal(cardsRows.miniHeight, Math.floor(cardsRows.miniWidth / 1.5));
  assert.equal(nodeRows.miniHeight, nodeRows.miniWidth);
  // Rows never need more height than the panel has.
  const rowsHeight = (rows: typeof cardsRows) =>
    (rows.columns === 1 ? 6 : 3) * rows.miniHeight;
  assert.ok(rowsHeight(nodeRows) <= 330);
  assert.ok(rowsHeight(cardsRows) <= 330);
});

void test("valueName reads an item's value for each property", () => {
  const item = card(1, 2, 0, 2);
  for (const look of [cards, wheel]) {
    assert.equal(valueName(look, item, 'shape', classic), 'bolt');
    assert.equal(valueName(look, item, 'colour', classic), 'indigo');
    assert.equal(valueName(look, item, 'number', classic), '1');
    assert.equal(valueName(look, item, 'fill', classic), 'striped');
  }
});

void test('the ready screen definition uses the app\x27s word', () => {
  assert.equal(
    ternDefinition(PATCHWORK, 'cards'),
    'Twelve cards hide six rows. A row is three cards that are all the same or all different in every property.'
  );
});
