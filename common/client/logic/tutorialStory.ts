// The storyboard of the animated tutorial: scenes, steps, timings and every caption. Pure data and
// functions, so the timings are easy to tune and to test.
import type { AppInfo } from '../../shared/apps.ts';
import type { Card } from '../../shared/cards.ts';
import type { Look, Property } from './looks.ts';
import {
  asDealt,
  describeItems,
  propertyCountWord,
  propertyValue,
  shownProperties,
  valueName,
} from './looks.ts';
import type { Palette } from './palette.ts';

export type { Property };

export type Cards3 = readonly [Card, Card, Card];

export type Step =
  | { kind: 'intro'; durationMs: number }
  | { kind: 'check'; property: Property; durationMs: number }
  /** Every property the app checks at once, for cards that agree on how each one relates. */
  | { kind: 'checkAll'; durationMs: number }
  /** `hold` keeps one property's per-card marks on screen while the verdict shows. */
  | { kind: 'verdict'; durationMs: number; hold?: Property }
  | { kind: 'rule'; durationMs: number };

/** The words of an example scene that name the app's match of three. */
export type ExampleWords = {
  /** Accessible name of the scene (the dot button). */
  name: string;
  /** Short bold heading under the cards. */
  heading: string;
  /** The caption before the first check. */
  intro: string;
  verdict: string;
};

export type ExampleScene = {
  kind: 'example';
  words: (app: AppInfo) => ExampleWords;
  cards: Cards3;
  isTern: boolean;
  steps: readonly Step[];
};

export type ClosingScene = {
  kind: 'closing';
  name: string;
  heading: string;
  steps: readonly Step[];
};

export type Scene = ExampleScene | ClosingScene;

export const RULE_TEXT =
  'Every property: all the same, or all different. Never two and one.';

const check = (property: Property, durationMs: number): Step => ({
  kind: 'check',
  property,
  durationMs,
});

/** Shape and number differ, colour and fill match. */
const SCENE_A: ExampleScene = {
  kind: 'example',
  words: (app) => ({
    name: `Example 1: a ${app.match}`,
    heading: `A ${app.match}`,
    intro: `Check the ${propertyCountWord(app)} properties, one at a time.`,
    verdict: `That's a ${app.match}!`,
  }),
  cards: [
    { shape: 0, colour: 1, count: 0, fill: 0 },
    { shape: 1, colour: 1, count: 1, fill: 0 },
    { shape: 2, colour: 1, count: 2, fill: 0 },
  ],
  isTern: true,
  steps: [
    { kind: 'intro', durationMs: 900 },
    check('shape', 1300),
    check('colour', 1300),
    check('number', 1300),
    check('fill', 1300),
    { kind: 'verdict', durationMs: 1400 },
  ],
};

/** Three properties work but the fills are solid, outlined, solid. */
const SCENE_B: ExampleScene = {
  kind: 'example',
  words: (app) => ({
    name: `Example 2: not a ${app.match}`,
    heading: `Not a ${app.match}`,
    intro: 'Now check these three.',
    verdict: `Not a ${app.match}. Two the same and one different breaks it.`,
  }),
  cards: [
    { shape: 1, colour: 0, count: 2, fill: 0 },
    { shape: 2, colour: 0, count: 0, fill: 1 },
    { shape: 0, colour: 0, count: 1, fill: 0 },
  ],
  isTern: false,
  steps: [
    { kind: 'intro', durationMs: 700 },
    check('shape', 900),
    check('colour', 900),
    check('number', 900),
    check('fill', 2200),
    { kind: 'verdict', durationMs: 2000, hold: 'fill' },
  ],
};

/** Every property is all different, shown as one check since the player knows the checks by now. */
const SCENE_C: ExampleScene = {
  kind: 'example',
  words: (app) => ({
    name: 'Example 3: different in every way',
    heading: 'Every property different',
    intro: 'One more.',
    verdict: `Different in every way is a ${app.match} too.`,
  }),
  cards: [
    { shape: 1, colour: 0, count: 2, fill: 1 },
    { shape: 2, colour: 1, count: 0, fill: 2 },
    { shape: 0, colour: 2, count: 1, fill: 0 },
  ],
  isTern: true,
  steps: [
    { kind: 'intro', durationMs: 700 },
    { kind: 'checkAll', durationMs: 2000 },
    { kind: 'verdict', durationMs: 1600 },
  ],
};

const SCENE_D: ClosingScene = {
  kind: 'closing',
  name: 'The rule',
  heading: 'The rule',
  steps: [{ kind: 'rule', durationMs: 1800 }],
};

/** The scenes with all four properties; an app's story is cut from them. */
const SCENES: readonly Scene[] = [SCENE_A, SCENE_B, SCENE_C, SCENE_D];

export type TimelineStep = {
  sceneIndex: number;
  /** Index of the step within its scene. */
  stepIndex: number;
  startMs: number;
  durationMs: number;
  step: Step;
};

/** The tutorial as one app plays it. */
export type Story = {
  scenes: readonly Scene[];
  /** Every step of every scene in playing order with its start time. */
  timeline: readonly TimelineStep[];
  totalMs: number;
};

/** How much longer each step runs than the time written for it in SCENES. */
const PACE = 1.6;

const paced = <S extends Step>(step: S): S => ({
  ...step,
  durationMs: Math.round(step.durationMs * PACE),
});

/**
 * The scene as it plays: its cards as the app deals them, only the checks the app's rules have,
 * and each step at the tutorial's pace.
 */
const sceneFor = (app: AppInfo, scene: Scene): Scene => {
  if (scene.kind === 'closing') {
    return { ...scene, steps: scene.steps.map(paced) };
  }
  const shown = shownProperties(app);
  const [a, b, c] = scene.cards;
  return {
    ...scene,
    cards: [asDealt(app, a), asDealt(app, b), asDealt(app, c)],
    steps: scene.steps
      .filter((step) => step.kind !== 'check' || shown.includes(step.property))
      .map(paced),
  };
};

const buildStory = (app: AppInfo): Story => {
  const scenes = SCENES.map((scene) => sceneFor(app, scene));
  const timeline: TimelineStep[] = [];
  let at = 0;
  scenes.forEach((scene, sceneIndex) => {
    scene.steps.forEach((step, stepIndex) => {
      timeline.push({
        sceneIndex,
        stepIndex,
        startMs: at,
        durationMs: step.durationMs,
        step,
      });
      at += step.durationMs;
    });
  });
  return { scenes, timeline, totalMs: at };
};

const stories = new Map<string, Story>();

/** The app's story: the same object each time, so it can be compared and depended on. */
export const storyFor = (app: AppInfo): Story => {
  const known = stories.get(app.id);
  if (known !== undefined) return known;
  const story = buildStory(app);
  stories.set(app.id, story);
  return story;
};

/** Start time of a scene; 0 for an index outside the story. */
export const sceneStartMs = (story: Story, sceneIndex: number): number =>
  story.timeline.find((item) => item.sceneIndex === sceneIndex)?.startMs ?? 0;

/** End time of a scene (the start of the next, or the total for the last). */
export const sceneEndMs = (story: Story, sceneIndex: number): number =>
  sceneIndex >= story.scenes.length - 1
    ? story.totalMs
    : sceneStartMs(story, sceneIndex + 1);

/** Index into the timeline of the step showing at this time; the last step once time has run out. */
export const timelineIndexAt = (story: Story, elapsedMs: number): number => {
  let found = 0;
  story.timeline.forEach((item, index) => {
    if (item.startMs <= elapsedMs) found = index;
  });
  return found;
};

/** The look's name for a property, capitalised, for example "Roof". */
export const propertyLabel = (look: Look, property: Property): string =>
  look.labels[property];

export type Relation = 'same' | 'different' | 'mixed';

export const relationOf = (cards: Cards3, property: Property): Relation => {
  const [a, b, c] = cards.map((card) => propertyValue(card, property));
  if (a === b && b === c) return 'same';
  if (a !== b && b !== c && a !== c) return 'different';
  return 'mixed';
};

/** For a mixed property, the index of the card that differs from the other two. */
export const oddOneOut = (cards: Cards3, property: Property): number | null => {
  if (relationOf(cards, property) !== 'mixed') return null;
  const values = cards.map((card) => propertyValue(card, property));
  const index = values.findIndex(
    (value, i) =>
      values.filter((other, j) => j !== i && other === value).length === 0
  );
  return index < 0 ? null : index;
};

/** How a mixed property splits, for example "two red, one teal". */
export const mixedText = (
  cards: Cards3,
  property: Property,
  look: Look,
  palette: Palette
): string => {
  const odd = oddOneOut(cards, property);
  if (odd === null) return '';
  const oddCard = cards[odd];
  const pairCard = cards[odd === 0 ? 1 : 0];
  if (oddCard === undefined || pairCard === undefined) return '';
  const pair = valueName(look, pairCard, property, palette);
  const single = valueName(look, oddCard, property, palette);
  if (property === 'number' && look.counted) {
    return `two with ${pair}, one with ${single}`;
  }
  const plural = property === 'shape' && look.pluralShapes ? 's' : '';
  return `two ${pair}${plural}, one ${single}`;
};

/** The line for one checked property, for example "Colour: all the same ✓". */
export const checkLine = (
  cards: Cards3,
  property: Property,
  look: Look,
  palette: Palette
): { text: string; passes: boolean } => {
  const relation = relationOf(cards, property);
  const label = propertyLabel(look, property);
  if (relation === 'same') {
    return { text: `${label}: all the same ✓`, passes: true };
  }
  if (relation === 'different') {
    return { text: `${label}: all different ✓`, passes: true };
  }
  return {
    text: `${label}: ${mixedText(cards, property, look, palette)} ✗`,
    passes: false,
  };
};

/** "Shape, colour and fabric": the names of the properties the app checks, as a list. */
const propertyNames = (app: AppInfo, look: Look): string => {
  const names = shownProperties(app).map((property, i) =>
    i === 0 ? look.labels[property] : look.labels[property].toLowerCase()
  );
  const last = names[names.length - 1] ?? '';
  return names.length < 2
    ? last
    : `${names.slice(0, -1).join(', ')} and ${last}`;
};

/**
 * The line for every property checked at once, for example "Shape, colour and fill: all
 * different ✓". It takes its wording from the first property, so it is for cards whose properties
 * all relate the same way.
 */
export const checkAllLine = (
  app: AppInfo,
  cards: Cards3,
  look: Look
): string => {
  const [first] = shownProperties(app);
  const same = first !== undefined && relationOf(cards, first) === 'same';
  return `${propertyNames(app, look)}: all ${same ? 'the same' : 'different'} ✓`;
};

/** The scene's accessible name (the dot button), in the app's words. */
export const sceneName = (scene: Scene, app: AppInfo): string =>
  scene.kind === 'closing' ? scene.name : scene.words(app).name;

/** The short bold heading of a scene, in the app's words. */
export const sceneHeading = (scene: Scene, app: AppInfo): string =>
  scene.kind === 'closing' ? scene.heading : scene.words(app).heading;

/** The one caption line shown under the cards for a step. */
export const stepCaption = (
  app: AppInfo,
  scene: Scene,
  step: Step,
  look: Look,
  palette: Palette
): string => {
  if (scene.kind === 'closing') return RULE_TEXT;
  if (step.kind === 'intro') return scene.words(app).intro;
  if (step.kind === 'check') {
    return checkLine(scene.cards, step.property, look, palette).text;
  }
  if (step.kind === 'checkAll') return checkAllLine(app, scene.cards, look);
  return scene.words(app).verdict;
};

/** The whole scene as text: its cards, each property the app checks and the conclusion. */
export const sceneSummary = (
  app: AppInfo,
  scene: Scene,
  look: Look,
  palette: Palette
): string => {
  if (scene.kind === 'closing') return `${scene.heading}. ${RULE_TEXT}`;
  const lines = shownProperties(app).map(
    (property) => checkLine(scene.cards, property, look, palette).text
  );
  const { name, verdict } = scene.words(app);
  return `${name}. ${describeItems(look, scene.cards, palette)}. ${lines.join('. ')}. ${verdict}`;
};
