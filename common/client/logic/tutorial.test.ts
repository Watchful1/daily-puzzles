import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardToId, isTern } from '../../shared/cards.ts';
import type { ClockState } from './tutorialClock.ts';
import { clockFor, HOLD_MS, initialClock } from './tutorialClock.ts';
import { PROPERTIES, lookById, shownProperties } from './looks.ts';
import { PALETTES, paletteById } from './palette.ts';
import {
  markTutorialSeen,
  readTutorialSeen,
  TUTORIAL_SEEN_KEY,
} from './tutorialSeen.ts';
import {
  checkAllLine,
  checkLine,
  oddOneOut,
  relationOf,
  sceneEndMs as storySceneEndMs,
  sceneStartMs as storySceneStartMs,
  sceneHeading,
  sceneName,
  sceneSummary,
  stepCaption,
  storyFor,
  timelineIndexAt as storyTimelineIndexAt,
} from './tutorialStory.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

// Tern's story, which checks all four properties.
const TERN_STORY = storyFor(TERN);
const { scenes: STORY, timeline: TIMELINE, totalMs: TOTAL_MS } = TERN_STORY;
const {
  reducer: clockReducer,
  currentSceneIndex,
  isFinished,
  isHeld,
} = clockFor(TERN_STORY);
const sceneStartMs = (i: number) => storySceneStartMs(TERN_STORY, i);
const sceneEndMs = (i: number) => storySceneEndMs(TERN_STORY, i);
const timelineIndexAt = (ms: number) => storyTimelineIndexAt(TERN_STORY, ms);

const examples = STORY.flatMap((scene) =>
  scene.kind === 'example' ? [scene] : []
);
const [sceneA, sceneB, sceneC] = examples;

const cardsLook = lookById('cards');

void test('the storyboard has three example scenes then the closing card', () => {
  assert.deepEqual(
    STORY.map((scene) => scene.kind),
    ['example', 'example', 'example', 'closing']
  );
});

void test('the total length is between 28 and 38 seconds', () => {
  assert.ok(TOTAL_MS >= 28_000 && TOTAL_MS <= 38_000, `total ${TOTAL_MS}`);
  const sum = STORY.flatMap((scene) => scene.steps).reduce(
    (total, step) => total + step.durationMs,
    0
  );
  assert.equal(sum, TOTAL_MS);
});

void test('scene lengths follow the plan and the timeline is contiguous', () => {
  const length = (i: number) => sceneEndMs(i) - sceneStartMs(i);
  assert.ok(length(0) >= 10_500 && length(0) <= 13_700);
  assert.ok(length(1) >= 10_500 && length(1) <= 13_700);
  assert.ok(length(2) >= 5600 && length(2) <= 8100);
  assert.ok(length(3) >= 2400 && length(3) <= 4100);
  let at = 0;
  for (const item of TIMELINE) {
    assert.equal(item.startMs, at);
    assert.ok(item.durationMs > 0);
    at += item.durationMs;
  }
});

void test('the example cards are valid and make the intended points', () => {
  assert.ok(sceneA && sceneB && sceneC);
  const ids = (cards: typeof sceneA.cards) =>
    [cards[0], cards[1], cards[2]].map(cardToId);
  const [a1, a2, a3] = ids(sceneA.cards);
  const [b1, b2, b3] = ids(sceneB.cards);
  const [c1, c2, c3] = ids(sceneC.cards);
  assert.ok(isTern(a1 ?? -1, a2 ?? -1, a3 ?? -1));
  assert.ok(!isTern(b1 ?? -1, b2 ?? -1, b3 ?? -1));
  assert.ok(isTern(c1 ?? -1, c2 ?? -1, c3 ?? -1));
  assert.equal(sceneA.isTern, true);
  assert.equal(sceneB.isTern, false);
  assert.equal(sceneC.isTern, true);
});

void test('scene A mixes same and different, B fails on exactly one property, C is all different', () => {
  assert.ok(sceneA && sceneB && sceneC);
  const relations = (cards: typeof sceneA.cards) =>
    PROPERTIES.map((property) => relationOf(cards, property));
  assert.deepEqual(relations(sceneA.cards), [
    'different',
    'same',
    'different',
    'same',
  ]);
  const b = relations(sceneB.cards);
  assert.equal(b.filter((relation) => relation === 'mixed').length, 1);
  assert.equal(relationOf(sceneB.cards, 'fill'), 'mixed');
  assert.equal(oddOneOut(sceneB.cards, 'fill'), 1);
  assert.deepEqual(relations(sceneC.cards), [
    'different',
    'different',
    'different',
    'different',
  ]);
});

void test('the first two scenes check each property in order, the third checks them all at once', () => {
  for (const scene of examples) {
    assert.equal(scene.steps[0]?.kind, 'intro');
    assert.equal(scene.steps[scene.steps.length - 1]?.kind, 'verdict');
  }
  for (const scene of examples.slice(0, 2)) {
    const checks = scene.steps.flatMap((step) =>
      step.kind === 'check' ? [step.property] : []
    );
    assert.deepEqual(checks, [...PROPERTIES]);
  }
  assert.ok(sceneC);
  assert.deepEqual(
    sceneC.steps.map((step) => step.kind),
    ['intro', 'checkAll', 'verdict']
  );
});

void test('every caption stays up long enough to read', () => {
  for (const app of [TERN, PATCHWORK]) {
    for (const item of storyFor(app).timeline) {
      assert.ok(item.durationMs >= 700, `${item.step.kind} ${item.durationMs}`);
      if (item.step.kind !== 'intro') assert.ok(item.durationMs >= 1200);
    }
  }
});

void test('the line for every property at once names the properties the app checks', () => {
  assert.ok(sceneC);
  assert.equal(
    checkAllLine(TERN, sceneC.cards, cardsLook),
    'Shape, colour, number and fill: all different ✓'
  );
  const quiltC = storyFor(PATCHWORK).scenes[2];
  assert.ok(quiltC?.kind === 'example');
  assert.equal(
    checkAllLine(PATCHWORK, quiltC.cards, lookById('quilt')),
    'Shape, colour and fabric: all different ✓'
  );
});

void test('scene B holds its failing property longest', () => {
  assert.ok(sceneB);
  const fill = sceneB.steps.find(
    (step) => step.kind === 'check' && step.property === 'fill'
  );
  const others = sceneB.steps.flatMap((step) =>
    step.kind === 'check' && step.property !== 'fill' ? [step.durationMs] : []
  );
  assert.ok(fill);
  assert.ok(others.every((ms) => fill.durationMs >= ms * 2));
});

void test('every step has caption text in both palettes, using the palette colour names', () => {
  for (const palette of PALETTES) {
    for (const scene of STORY) {
      for (const step of scene.steps) {
        assert.ok(
          stepCaption(TERN, scene, step, cardsLook, palette).length > 0
        );
      }
      assert.ok(sceneSummary(TERN, scene, cardsLook, palette).length > 0);
    }
  }
  assert.ok(sceneA);
  const classic = paletteById('k4');
  const sunset = paletteById('k1');
  assert.ok(sceneSummary(TERN, sceneA, cardsLook, classic).includes('red'));
  assert.ok(sceneSummary(TERN, sceneA, cardsLook, sunset).includes('yellow'));
});

void test('check lines use the app wording', () => {
  assert.ok(sceneA && sceneB && sceneC);
  const palette = paletteById('k4');
  assert.deepEqual(checkLine(sceneA.cards, 'shape', cardsLook, palette), {
    text: 'Shape: all different ✓',
    passes: true,
  });
  assert.equal(
    checkLine(sceneA.cards, 'colour', cardsLook, palette).text,
    'Colour: all the same ✓'
  );
  assert.equal(
    checkLine(sceneA.cards, 'number', cardsLook, palette).text,
    'Number: all different ✓'
  );
  assert.equal(
    checkLine(sceneA.cards, 'fill', cardsLook, palette).text,
    'Fill: all the same ✓'
  );
  assert.deepEqual(checkLine(sceneB.cards, 'fill', cardsLook, palette), {
    text: 'Fill: two solid, one outlined ✗',
    passes: false,
  });
  assert.equal(sceneB.words(TERN).verdict.startsWith('Not a tern.'), true);
});

void test('timelineIndexAt finds the step showing at a time', () => {
  assert.equal(timelineIndexAt(0), 0);
  assert.equal(timelineIndexAt(TOTAL_MS), TIMELINE.length - 1);
  assert.equal(timelineIndexAt(TOTAL_MS + 5000), TIMELINE.length - 1);
  const second = TIMELINE[1];
  assert.ok(second);
  assert.equal(timelineIndexAt(second.startMs - 1), 0);
  assert.equal(timelineIndexAt(second.startMs), 1);
});

// Clock

const run = (
  state: ClockState,
  ...actions: Parameters<typeof clockReducer>[1][]
) => actions.reduce(clockReducer, state);

void test('the clock starts playing, and not with reduced motion', () => {
  assert.equal(initialClock(false).running, true);
  assert.equal(initialClock(true).running, false);
});

/** Ticks a playing clock until its scene rests on its last frame. */
const playToRest = (from: ClockState): ClockState => {
  let state = from;
  for (let i = 0; i < 2000 && !isHeld(state); i++) {
    state = clockReducer(state, { type: 'tick', dtMs: 50 });
  }
  return state;
};

void test('each example plays to its end and rests there for exactly the hold', () => {
  let state = initialClock(false);
  for (const scene of [0, 1]) {
    state = playToRest(state);
    assert.equal(currentSceneIndex(state), scene);
    assert.equal(state.elapsedMs, sceneEndMs(scene) - 1);
    assert.equal(state.running, true);
    // The picture stays still until the last millisecond of the hold.
    const resting = clockReducer(state, {
      type: 'tick',
      dtMs: HOLD_MS - 1 - state.heldMs,
    });
    assert.equal(resting.elapsedMs, state.elapsedMs);
    assert.equal(resting.heldMs, HOLD_MS - 1);
    assert.equal(isHeld(resting), true);
    state = clockReducer(resting, { type: 'tick', dtMs: 1 });
    assert.equal(currentSceneIndex(state), scene + 1);
    assert.equal(state.elapsedMs, sceneStartMs(scene + 1));
    assert.equal(state.heldMs, 0);
    assert.equal(isHeld(state), false);
  }
});

void test('pausing stops the rest, and Next cuts it short', () => {
  const resting = clockReducer(playToRest(initialClock(false)), {
    type: 'tick',
    dtMs: 1000,
  });
  const paused = run(resting, { type: 'pause' }, { type: 'tick', dtMs: 9000 });
  assert.equal(isHeld(paused), true);
  assert.equal(paused.heldMs, resting.heldMs);
  const resumed = run(paused, { type: 'play' }, { type: 'tick', dtMs: 500 });
  assert.equal(resumed.heldMs, resting.heldMs + 500);
  const next = run(resting, { type: 'nextScene' });
  assert.equal(currentSceneIndex(next), 1);
  assert.equal(next.running, true);
  assert.equal(next.heldMs, 0);
});

void test('a paused tutorial stays paused when the player changes scene', () => {
  const paused = run(
    initialClock(false),
    { type: 'tick', dtMs: 500 },
    { type: 'pause' }
  );
  for (const action of [
    { type: 'nextScene' },
    { type: 'seekScene', sceneIndex: 2 },
    { type: 'prevScene' },
  ] as const) {
    const state = run(paused, action);
    assert.equal(state.running, false, action.type);
    assert.equal(
      clockReducer(state, { type: 'tick', dtMs: 60_000 }).elapsedMs,
      state.elapsedMs
    );
  }
});

void test('after the last example rests, the closing card plays through and stops', () => {
  const last = STORY.length - 1;
  let state = playToRest(
    run(initialClock(false), { type: 'seekScene', sceneIndex: last - 1 })
  );
  state = clockReducer(state, { type: 'tick', dtMs: HOLD_MS });
  assert.equal(currentSceneIndex(state), last);
  assert.equal(state.elapsedMs, sceneStartMs(last));
  assert.equal(state.running, true);
  assert.equal(isFinished(state), false);
  state = clockReducer(state, { type: 'tick', dtMs: 60_000 });
  assert.equal(state.elapsedMs, TOTAL_MS);
  assert.equal(state.running, false);
  assert.equal(isHeld(state), false);
  assert.equal(isFinished(state), true);
  // From the end, going back plays the scene.
  assert.equal(run(state, { type: 'prevScene' }).running, true);
});

void test('pause stops time and resume continues from the same point', () => {
  const paused = run(
    initialClock(false),
    { type: 'tick', dtMs: 1000 },
    { type: 'pause' },
    { type: 'tick', dtMs: 1000 }
  );
  assert.equal(paused.elapsedMs, 1000);
  const resumed = run(paused, { type: 'play' }, { type: 'tick', dtMs: 500 });
  assert.equal(resumed.elapsedMs, 1500);
  assert.equal(
    run(resumed, { type: 'toggle' }).running,
    false,
    'toggle pauses a running clock'
  );
});

void test('toggling at the end replays from the start', () => {
  const done = run(initialClock(false), { type: 'finish' });
  assert.equal(isFinished(done), true);
  const again = run(done, { type: 'toggle' });
  assert.equal(again.elapsedMs, 0);
  assert.equal(again.running, true);
});

void test('replay goes back to the start and plays', () => {
  const state = run(
    initialClock(false),
    { type: 'seekScene', sceneIndex: 2 },
    { type: 'pause' },
    { type: 'replay' }
  );
  assert.equal(state.elapsedMs, 0);
  assert.equal(state.running, true);
});

void test('finish rests on the closing card', () => {
  const state = run(initialClock(false), { type: 'finish' });
  assert.equal(state.elapsedMs, TOTAL_MS);
  assert.equal(state.running, false);
  assert.equal(currentSceneIndex(state), STORY.length - 1);
});

void test('seeking to an example scene plays it once from its start', () => {
  let state = run(initialClock(false), { type: 'seekScene', sceneIndex: 1 });
  assert.equal(state.elapsedMs, sceneStartMs(1));
  assert.equal(state.running, true);
  assert.equal(isHeld(state), false);
  const length = sceneEndMs(1) - sceneStartMs(1);
  state = clockReducer(state, { type: 'tick', dtMs: length + 250 });
  assert.equal(currentSceneIndex(state), 1);
  assert.equal(state.elapsedMs, sceneEndMs(1) - 1);
  assert.equal(isHeld(state), true);
  state = run(state, { type: 'nextScene' });
  assert.equal(currentSceneIndex(state), 2);
  assert.equal(state.running, true);
  state = run(state, { type: 'prevScene' }, { type: 'prevScene' });
  assert.equal(currentSceneIndex(state), 0);
  state = run(state, { type: 'prevScene' });
  assert.equal(currentSceneIndex(state), 0);
});

void test('seeking to the closing card rests there', () => {
  const state = run(initialClock(false), { type: 'seekScene', sceneIndex: 3 });
  assert.equal(state.elapsedMs, TOTAL_MS);
  assert.equal(state.running, false);
  assert.equal(run(state, { type: 'nextScene' }).elapsedMs, TOTAL_MS);
  assert.equal(
    currentSceneIndex(run(state, { type: 'prevScene' })),
    STORY.length - 2
  );
});

void test('a paused scene stays paused, and is not held', () => {
  const paused = run(
    initialClock(false),
    { type: 'seekScene', sceneIndex: 0 },
    { type: 'pause' },
    { type: 'tick', dtMs: 3000 }
  );
  assert.equal(paused.elapsedMs, 0);
  assert.equal(isHeld(paused), false);
});

void test('reduced motion never advances by itself and steps through the timeline', () => {
  let state = initialClock(true);
  assert.equal(clockReducer(state, { type: 'tick', dtMs: 5000 }).elapsedMs, 0);
  assert.equal(run(state, { type: 'play' }).running, false);
  const visited: number[] = [];
  for (let i = 0; i < TIMELINE.length + 3; i++) {
    visited.push(timelineIndexAt(state.elapsedMs));
    state = clockReducer(state, { type: 'nextStep' });
    assert.equal(state.running, false);
  }
  assert.deepEqual(
    visited.slice(0, TIMELINE.length),
    TIMELINE.map((_, i) => i)
  );
  assert.equal(timelineIndexAt(state.elapsedMs), TIMELINE.length - 1);
  state = run(state, { type: 'prevStep' });
  assert.equal(timelineIndexAt(state.elapsedMs), TIMELINE.length - 2);
  assert.equal(
    timelineIndexAt(run(initialClock(true), { type: 'prevStep' }).elapsedMs),
    0
  );
});

void test('reduced motion scene dots and finish show static frames', () => {
  const scene = run(initialClock(true), { type: 'seekScene', sceneIndex: 2 });
  assert.equal(scene.elapsedMs, sceneStartMs(2));
  assert.equal(scene.running, false);
  assert.equal(currentSceneIndex(run(scene, { type: 'nextScene' })), 3);
  const end = run(initialClock(true), { type: 'finish' });
  assert.equal(currentSceneIndex(end), STORY.length - 1);
  assert.equal(end.running, false);
});

void test('switching reduced motion on stops playback and off resumes it', () => {
  const playing = run(initialClock(false), { type: 'tick', dtMs: 2000 });
  const reduced = run(playing, {
    type: 'setReducedMotion',
    reducedMotion: true,
  });
  assert.equal(reduced.running, false);
  assert.equal(reduced.reducedMotion, true);
  const back = run(reduced, { type: 'setReducedMotion', reducedMotion: false });
  assert.equal(back.running, true);
});

// First-visit flag

void test('the first-visit flag reads as unseen and ignores writes when storage is unavailable', () => {
  // Node has no localStorage, so every access throws and must be swallowed.
  assert.equal(readTutorialSeen(), false);
  assert.doesNotThrow(() => markTutorialSeen());
  assert.equal(TUTORIAL_SEEN_KEY, 'tern.tutorialSeen');
});

void test('the first-visit flag round-trips through working storage', () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
  try {
    assert.equal(readTutorialSeen(), false);
    markTutorialSeen();
    assert.equal(readTutorialSeen(), true);
    assert.equal(store.get(TUTORIAL_SEEN_KEY), '1');
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

void test('the tutorial captions use the app\x27s words', () => {
  const scene = STORY.find((s) => s.kind === 'example' && !s.isTern);
  assert.ok(scene?.kind === 'example');
  assert.equal(
    scene.words(PATCHWORK).verdict,
    'Not a row. Two the same and one different breaks it.'
  );
  assert.equal(sceneName(scene, PATCHWORK), 'Example 2: not a row');
  assert.equal(sceneHeading(scene, PATCHWORK), 'Not a row');
});

void test('the story is the same object for an app each time', () => {
  assert.equal(storyFor(TERN), storyFor(TERN));
  assert.notEqual(storyFor(PATCHWORK), storyFor(TERN));
});

void test('Patchwork checks shape, colour and fabric on solid patches only', () => {
  const story = storyFor(PATCHWORK);
  const quilt = lookById('quilt');
  const palette = paletteById('k4');
  assert.deepEqual(shownProperties(PATCHWORK), ['shape', 'colour', 'fill']);
  const scenes = story.scenes.flatMap((scene) =>
    scene.kind === 'example' ? [scene] : []
  );
  assert.equal(scenes.length, 3);
  for (const scene of scenes) {
    assert.ok(scene.cards.every((card) => card.count === 0));
    assert.ok(
      scene.steps.every(
        (step) => step.kind !== 'check' || step.property !== 'number'
      )
    );
    const [a, b, c] = scene.cards.map(cardToId);
    assert.equal(isTern(a ?? -1, b ?? -1, c ?? -1), scene.isTern);
    assert.doesNotMatch(
      sceneSummary(PATCHWORK, scene, quilt, palette),
      /Layers|solid/
    );
  }
  const [first] = scenes;
  assert.ok(first);
  assert.equal(
    first.words(PATCHWORK).intro,
    'Check the three properties, one at a time.'
  );
  assert.equal(
    first.words(TERN).intro,
    'Check the four properties, one at a time.'
  );
  assert.equal(
    story.totalMs,
    story.timeline.reduce((sum, item) => sum + item.durationMs, 0)
  );
  assert.ok(story.totalMs < TOTAL_MS);
  const clock = clockFor(story);
  const done = clock.reducer(initialClock(false), { type: 'finish' });
  assert.equal(done.elapsedMs, story.totalMs);
  assert.equal(clock.currentSceneIndex(done), story.scenes.length - 1);
});
