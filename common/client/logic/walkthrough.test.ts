import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TernIds } from '../../shared/api.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';
import { cardFromId, findTerns, ternKey } from '../../shared/cards.ts';
import { hintedCards } from '../../shared/hints.ts';
import { initialGameState, step } from './gameState.ts';
import type { GameState } from './gameState.ts';
import {
  DEFAULT_LOOK,
  QUILT_LOOK,
  shownProperties,
  valueName,
} from './looks.ts';
import { DEFAULT_PALETTE } from './palette.ts';
import { relationOf } from './relations.ts';
import {
  WALKTHROUGH_BOARD,
  WALKTHROUGH_STAGES,
  DEAD_PARTNER,
  coachFor as markedCoachFor,
  nextStage,
  onScript,
  stageBeats as markedStageBeats,
  hintMore,
  nearMisses,
  rulesSummary,
  stageHidden,
  stageHint,
  stageItems,
  thirdOf,
} from './walkthrough.ts';

const WORDS = { app: PATCHWORK, look: QUILT_LOOK, palette: DEFAULT_PALETTE };

/** The words without the marks round the ones that stand out. */
const plain = (text: string): string => text.replaceAll('**', '');

/** The coach's words as they read, so the tests are about what is said. */
const coachFor = (
  ...args: Parameters<typeof markedCoachFor>
): ReturnType<typeof markedCoachFor> => {
  const coach = markedCoachFor(...args);
  return {
    ...coach,
    text: plain(coach.text),
    detail: coach.detail === null ? null : plain(coach.detail),
  };
};

const stageBeats = (
  ...args: Parameters<typeof markedStageBeats>
): ReturnType<typeof markedStageBeats> =>
  markedStageBeats(...args).map((beat) => ({
    ...beat,
    lead: plain(beat.lead),
    detail: plain(beat.detail),
    ask:
      beat.ask === null
        ? null
        : {
            ...beat.ask,
            lead: plain(beat.ask.lead),
            detail: plain(beat.ask.detail),
            options: beat.ask.options.map((option) => ({
              ...option,
              why: option.why === null ? null : plain(option.why),
            })),
          },
  }));

const tapAll = (state: GameState, cards: readonly number[]): GameState =>
  cards.reduce(
    (current, card) => step(current, { type: 'tap', card, atMs: 0 }).state,
    state
  );

/** The game at the start of a stage, for a player who found each marked match in turn. */
const atStage = (stage: number): GameState => {
  let state = initialGameState(WALKTHROUGH_BOARD, [], [], stageHint(0, []));
  for (let i = 0; i < stage; i += 1) {
    const tern = state.hint?.tern ?? stageHint(i, state.found)?.tern;
    const last = findTerns(WALKTHROUGH_BOARD).find(
      (candidate) =>
        !state.found.some((known) => ternKey(known) === ternKey(candidate))
    );
    const next = tern ?? last;
    assert.ok(next);
    state = tapAll(state, next);
    state = { ...state, hint: stageHint(i + 1, state.found) };
  }
  return state;
};

const lineTexts = (stage: number, state: GameState): string[] =>
  coachFor(stage, state, WORDS).lines.map(
    (line) =>
      `${line.label}: ${line.relation === null ? '' : `[${line.relation}] `}${line.text}`
  );

void test('the board is twelve different items that every app can deal', () => {
  assert.equal(new Set(WALKTHROUGH_BOARD).size, 12);
  for (const id of WALKTHROUGH_BOARD) {
    assert.equal(cardFromId(id).count, PATCHWORK.fixed.count);
  }
});

void test('every stage has the whole board between what is out and what is not', () => {
  WALKTHROUGH_STAGES.forEach((stage, i) => {
    assert.equal(stageItems(i).length, stage.dealt);
    assert.deepEqual(
      [...stageItems(i), ...stageHidden(i)].sort((a, b) => a - b),
      [...WALKTHROUGH_BOARD].sort((a, b) => a - b)
    );
  });
});

void test('the first three deals each bring one match, and the last brings the rest', () => {
  assert.deepEqual(
    WALKTHROUGH_STAGES.map((_, i) => findTerns(stageItems(i)).length),
    [1, 2, 3, 6, 6, 6]
  );
});

void test('no two items of the first two deals are neighbours on the board', () => {
  for (const deal of [stageItems(0), stageItems(1).slice(3)]) {
    const places = deal
      .map((id) => WALKTHROUGH_BOARD.indexOf(id))
      .sort((a, b) => a - b);
    places.forEach((place, i) => {
      const before = places[i - 1];
      if (before !== undefined) assert.ok(place - before > 1);
    });
  }
});

void test('the first two matches differ in two properties and the third in every one', () => {
  const differing = [0, 1, 2].map((i) => {
    const before = new Set(findTerns(stageItems(i - 1)).map(ternKey));
    const [added] = findTerns(stageItems(i)).filter(
      (tern) => !before.has(ternKey(tern))
    );
    assert.ok(added);
    const [a, b, c] = added.map(cardFromId);
    assert.ok(a && b && c);
    return shownProperties(PATCHWORK).filter(
      (property) => relationOf([a, b, c], property) === 'different'
    ).length;
  });
  assert.deepEqual(differing, [2, 2, 3]);
});

void test('each stage marks fewer items of a match not found yet', () => {
  const marks = WALKTHROUGH_STAGES.map((_, stage) => {
    const state = atStage(stage);
    return hintedCards(state.hint, state.found).length;
  });
  assert.deepEqual(marks, [3, 2, 2, 2, 1, 0]);
  assert.deepEqual(stageHint(0, [])?.tern, [3, 31, 59]);
});

void test('the coach says why the marked items are a match, then offers the next step', () => {
  const start = atStage(0);
  const asked = coachFor(0, start, WORDS);
  assert.equal(asked.next, null);
  assert.match(asked.text, /^Tap the three glowing patches/);
  assert.deepEqual(lineTexts(0, start), [
    'Shape: [different] one of each',
    'Colour: [same] all teal',
    'Fabric: [different] one of each',
  ]);
  const found = tapAll(start, stageItems(0));
  const lesson = coachFor(0, found, WORDS);
  assert.equal(lesson.next, 'step');
  assert.match(lesson.text, /all the same or all different/);
});

void test('with two items marked the coach gives the reasoning for the third', () => {
  for (const stage of [2, 3]) {
    const state = atStage(stage);
    const hint = state.hint;
    assert.ok(hint);
    const [third] = hint.tern.slice(2).map(cardFromId);
    assert.ok(third);
    const lines = lineTexts(stage, state);
    assert.equal(lines.length, 3);
    for (const property of shownProperties(PATCHWORK)) {
      const name = valueName(QUILT_LOOK, third, property, DEFAULT_PALETTE);
      assert.ok(lines.some((line) => line.endsWith(`→ ${name}`)));
    }
  }
});

void test('the last stage marks nothing until the player asks', () => {
  const state = atStage(5);
  const last = stageBeats(5, WORDS).length - 1;
  const coach = coachFor(5, state, WORDS, at(last));
  assert.match(coach.text, /That's the last strip\.$/);
  assert.equal(coach.next, null);
  assert.equal(coach.lines.length, 0);
  const one = hintMore(5, state);
  assert.equal(one?.shown, 1);
  const two = hintMore(5, { ...state, hint: one });
  assert.equal(two?.shown, 2);
  const three = hintMore(5, { ...state, hint: two });
  assert.equal(three?.shown, 3);
  assert.equal(hintMore(5, { ...state, hint: three })?.shown, 3);
});

void test('a match found off the marked one still ends the step, and the next marks another', () => {
  const state = atStage(3);
  const marked = state.hint?.tern;
  assert.ok(marked);
  const other = findTerns(WALKTHROUGH_BOARD).find(
    (tern: TernIds) =>
      ternKey(tern) !== ternKey(marked) &&
      !state.found.some((known) => ternKey(known) === ternKey(tern))
  );
  assert.ok(other);
  const found = tapAll(state, other);
  assert.equal(coachFor(3, found, WORDS).next, 'step');
  const next = stageHint(4, found.found)?.tern;
  assert.ok(next);
  assert.ok(!found.found.some((known) => ternKey(known) === ternKey(next)));
});

void test('the next stage skips the steps a player is already past', () => {
  assert.equal(nextStage(0, 1), 1);
  assert.equal(nextStage(3, 5), 5);
  assert.equal(nextStage(5, 6), 5);
});

void test('the coach says which property breaks a wrong guess', () => {
  const state = tapAll(atStage(1), [3, 31, 27]);
  const coach = coachFor(1, state, WORDS);
  assert.equal(coach.tone, 'bad');
  assert.ok(coach.lines.some((line) => line.kind === 'fail'));
});

void test('the coach ends the walkthrough when all six are found', () => {
  let state = initialGameState(WALKTHROUGH_BOARD);
  for (const tern of findTerns(WALKTHROUGH_BOARD)) state = tapAll(state, tern);
  assert.equal(state.finished, true);
  assert.equal(coachFor(5, state, WORDS).next, 'finish');
});

void test('the coach has four lines for an app with four properties', () => {
  const coach = coachFor(0, atStage(0), {
    app: TERN,
    look: DEFAULT_LOOK,
    palette: DEFAULT_PALETTE,
  });
  assert.equal(coach.lines.length, 4);
  assert.match(coach.text, /tern/);
});

void test('the two steps that mark two items leave different items to find', () => {
  const thirds = [2, 3].map((stage) => atStage(stage).hint?.tern[2]);
  assert.deepEqual(thirds, [58, 2]);
});

void test('with one item marked and no script the coach gives a method, not the answer', () => {
  const state = atStage(4);
  assert.deepEqual(hintedCards(state.hint, state.found), [58]);
  const coach = coachFor(4, state, WORDS);
  assert.match(coach.text, /Pair it with another, work out the third/);
  assert.equal(coach.lines.length, 0);
});

void test('the item the fifth step starts from has one match left to find', () => {
  const state = atStage(4);
  const open = findTerns(WALKTHROUGH_BOARD).filter(
    (tern) =>
      tern.includes(58) &&
      !state.found.some((known) => ternKey(known) === ternKey(tern))
  );
  assert.equal(open.length, 1);
  assert.equal(state.found.filter((tern) => tern.includes(58)).length, 1);
});

void test('the rules on the last page name the app and what a hint costs', () => {
  const rules = rulesSummary(WORDS);
  assert.ok(
    rules.some((rule) => rule.includes('the shape, the colour and the fabric'))
  );
  assert.ok(rules.some((rule) => rule.includes('30 seconds')));
});

const TERN_WORDS = { app: TERN, look: DEFAULT_LOOK, palette: DEFAULT_PALETTE };

/** The player at a thought of a step, with nothing answered. */
const at = (beat: number, answered = false, wrong: number | null = null) => ({
  beat,
  answered,
  wrong,
});

const texts = (words: typeof WORDS, stage: number): string[] =>
  stageBeats(stage, words).flatMap((beat) => [
    beat.lead,
    beat.detail,
    ...(beat.ask === null || beat.ask.quick
      ? []
      : [beat.ask.lead, beat.ask.detail]),
    ...(beat.ask?.options.flatMap((o) => [o.label, o.why ?? 'right']) ?? []),
  ]);

void test('every step has thoughts with words in both apps, and ends with one to act on', () => {
  for (const words of [WORDS, TERN_WORDS]) {
    WALKTHROUGH_STAGES.forEach((_, i) => {
      const beats = stageBeats(i, words);
      assert.ok(beats.length > 0);
      // The last thought asks nothing: the board is the answer.
      assert.equal(beats.at(-1)?.ask, null);
      for (const text of texts(words, i)) {
        assert.ok(text.length > 0);
        assert.doesNotMatch(text, /undefined| {2}/);
      }
    });
  }
});

void test('every question has one right answer and a reason for each wrong one', () => {
  for (const words of [WORDS, TERN_WORDS]) {
    WALKTHROUGH_STAGES.forEach((_, i) => {
      for (const beat of stageBeats(i, words)) {
        if (beat.ask === null) continue;
        const { options } = beat.ask;
        assert.equal(options.filter((o) => o.why === null).length, 1);
        assert.equal(new Set(options.map((o) => o.label)).size, options.length);
        assert.ok(options.length <= 3);
      }
    });
  }
});

void test('the panel has room for every thought on the smallest view', () => {
  // About three lines beside the answer buttons, and four with the way on.
  WALKTHROUGH_STAGES.forEach((_, i) => {
    for (const beat of stageBeats(i, WORDS)) {
      const length = `${beat.lead} ${beat.detail}`.length;
      assert.ok(length <= (beat.ask === null ? 165 : 140), beat.lead);
      for (const option of beat.ask?.options ?? []) {
        assert.ok((option.why ?? '').length <= 100, option.why ?? '');
      }
    }
  });
});

void test('the first match shows every shape and every fabric, and nothing glows until it is checked', () => {
  const [a, b, c] = stageItems(0).map(cardFromId);
  assert.ok(a && b && c);
  assert.equal(relationOf([a, b, c], 'shape'), 'different');
  assert.equal(relationOf([a, b, c], 'colour'), 'same');
  assert.equal(relationOf([a, b, c], 'fill'), 'different');
  const beats = stageBeats(0, WORDS);
  assert.deepEqual(
    beats.map((beat) => beat.shown),
    [0, 0, 0, 0, 3]
  );
  assert.equal(
    stageBeats(0, TERN_WORDS).length,
    shownProperties(TERN).length + 2
  );
});

void test('a thought never rules out an item of the match of its step, or one that is not out', () => {
  WALKTHROUGH_STAGES.forEach((_, i) => {
    const tern = atStage(i).hint?.tern ?? [4, 28, 61];
    for (const beat of stageBeats(i, WORDS)) {
      for (const id of [...beat.dim, ...(beat.ask?.after ?? [])]) {
        assert.ok(!tern.includes(id));
        assert.ok(stageItems(i).includes(id));
      }
      for (const id of beat.pulse) assert.ok(stageItems(i).includes(id));
    }
  });
});

void test('what an answer rules out stays ruled out in the thoughts after it', () => {
  WALKTHROUGH_STAGES.forEach((_, i) => {
    const beats = stageBeats(i, WORDS);
    beats.forEach((beat, n) => {
      const next = beats[n + 1];
      if (beat.ask === null || next === undefined) return;
      // The fifth step's last thought sends the player to look over the whole table again.
      if (i === 4 && n + 1 === beats.length - 1) {
        assert.deepEqual(next.dim, []);
        return;
      }
      assert.deepEqual([...next.dim].sort(), [...beat.ask.after].sort());
    });
  });
});

void test('every question of the second step rules something out, and the last decides', () => {
  const asks = stageBeats(1, WORDS).filter((beat) => beat.ask !== null);
  assert.equal(asks.length, 3);
  const sizes = asks.map((beat) => beat.ask?.after.length ?? 0);
  assert.deepEqual(sizes, [2, 3, 4]);
  // Before the last question two items are still in it; after it, one.
  const final = stageBeats(1, WORDS).at(-1);
  assert.deepEqual(final?.pulse, [35]);
  assert.equal(final?.pick, true);
  assert.equal(stageItems(1).length - 2 - (final?.dim.length ?? 0), 1);
});

void test('the third step asks about each property, then leaves four items to choose from', () => {
  const beats = stageBeats(2, WORDS);
  assert.deepEqual(
    beats.slice(0, 3).map((beat) => beat.ask?.options.map((o) => o.label)),
    [
      ['Same shape', 'Different shapes'],
      ['Same colour', 'Different colours'],
      ['Same fabric', 'Different fabrics'],
    ]
  );
  assert.ok(beats.slice(0, 4).every((beat) => beat.ask?.quick === true));
  const final = beats.at(-1);
  assert.equal(final?.pulse.length, 4);
  assert.ok(final?.pulse.includes(58));
  assert.ok(
    final?.pulse.every((id) => cardFromId(id).colour === cardFromId(58).colour)
  );
  assert.equal(final?.pick, true);
});

void test('the fourth step offers the third item beside two near misses on the board', () => {
  const [only] = stageBeats(3, WORDS);
  const tern = atStage(3).hint?.tern ?? [0, 0, 0];
  assert.equal(stageBeats(3, WORDS).length, 1);
  assert.equal(only?.pulse.length, 3);
  assert.equal(only?.pulse[0], tern[2]);
  assert.equal(only?.pick, true);
  const misses = nearMisses(tern[0], tern[1]);
  assert.equal(misses.length, 2);
  for (const id of misses) {
    assert.ok(WALKTHROUGH_BOARD.includes(id));
    assert.ok(!tern.includes(id));
    assert.equal(thirdOf(tern[0], tern[1]) === id, false);
  }
});

void test('the fifth step tries a partner that leads nowhere, then one that works', () => {
  const state = atStage(4);
  const [start, partner, last] = [58, 4, 31];
  // The item is in one match found, with the two items the first question points at.
  const [first, second, third, fourth, final] = stageBeats(4, WORDS);
  const known: readonly number[] =
    state.found.find((tern) => tern.includes(start)) ?? [];
  assert.deepEqual(
    [...(first?.pulse ?? [])].sort(),
    known.filter((id) => id !== start).sort()
  );
  assert.equal(first?.ask?.options.find((o) => o.why === null)?.label, 'No');
  // The dead end: the third the two need is not on the board.
  assert.deepEqual(second?.pulse, [DEAD_PARTNER]);
  const missing = thirdOf(start, DEAD_PARTNER);
  assert.ok(!WALKTHROUGH_BOARD.includes(missing));
  assert.ok(!known.includes(DEAD_PARTNER));
  assert.equal(second?.ask?.options.find((o) => o.why === null)?.card, missing);
  assert.equal(third?.lead, "Yes, they'd need a teal gingham octagon.");
  assert.equal(third?.ask?.options.find((o) => o.why === null)?.label, 'No');
  // The partner that works.
  assert.deepEqual(fourth?.pulse, [partner]);
  assert.equal(thirdOf(start, partner), last);
  assert.equal(fourth?.ask?.options.find((o) => o.why === null)?.card, last);
  assert.equal(final?.shown, 2);
  assert.equal(final?.pick, true);
  assert.deepEqual(final?.pulse, []);
  assert.equal(
    stageBeats(4, TERN_WORDS)[2]?.lead,
    "Yes, they'd need a card with one red outlined crystal."
  );
});

void test('the last step points at nothing, and names the third for a pair the player picks', () => {
  const beats = stageBeats(5, WORDS);
  const end = beats.length - 1;
  const [intro, colour, rest, shape, squares, third, final] = beats;
  assert.equal(beats.length, 7);
  // Nothing of the match is ever marked or ruled out; a group blinks only while it is asked about.
  for (const beat of beats) assert.deepEqual([beat.shown, beat.dim], [0, []]);
  assert.deepEqual([intro?.pulse, final?.pulse], [[], []]);
  // The three gold items are not a match, and there are too few diamonds for one.
  assert.deepEqual([...(colour?.pulse ?? [])].sort(), [35, 61, 8].sort());
  assert.equal(colour?.ask?.options.find((o) => o.why === null)?.label, 'No');
  assert.equal(
    colour?.ask?.options[0]?.why,
    'Not quite. They are two octagons and one square.'
  );
  assert.deepEqual([...(shape?.pulse ?? [])].sort(), [27, 3].sort());
  assert.equal(
    shape?.detail,
    "Could the strip be all diamonds? They're blinking."
  );
  // The other colours are passed over: the last match has one item of each.
  assert.match(rest?.detail ?? '', /^You'd check red and teal the same way\./);
  assert.equal(
    relationOf([cardFromId(4), cardFromId(28), cardFromId(61)], 'colour'),
    'different'
  );
  assert.equal(shape?.ask?.options.find((o) => o.why === null)?.label, 'No');
  // The octagons made a match in an earlier step, and the last match is all squares.
  assert.equal(squares?.lead, 'No, only two. Try the squares next.');
  assert.deepEqual(squares?.pulse, third?.pulse);
  // The only red square and the only gold one have to be in it, and the player works out the third.
  assert.deepEqual([...(third?.pulse ?? [])].sort(), [28, 61].sort());
  assert.equal(
    third?.ask?.options.find((o) => o.why === null)?.card,
    thirdOf(28, 61)
  );
  assert.equal(thirdOf(28, 61), 4);
  assert.equal(
    final?.lead,
    "Yes, a teal clamshell square. That's the last strip."
  );
  assert.ok(
    [4, 28, 61].every((id) => cardFromId(id).shape === cardFromId(4).shape)
  );
  const state = { ...atStage(5), hint: null };
  const pair = tapAll(state, [4, 28]);
  const coach = coachFor(5, pair, WORDS, at(end));
  assert.equal(
    coach.text,
    'Those two would need a gold houndstooth square as a third.'
  );
  assert.deepEqual([coach.dim, coach.pulse, coach.pick], [[], [], []]);
  const known = tapAll(state, [3, 31]);
  assert.match(
    coachFor(5, known, WORDS, at(end)).text,
    /already in a strip you found/
  );
});

void test('the coach follows the script only while the player is on it', () => {
  assert.equal(onScript(3, atStage(3).found), true);
  const state = atStage(3);
  const other = findTerns(WALKTHROUGH_BOARD).find(
    (tern) =>
      !tern.includes(2) &&
      !state.found.some((known) => ternKey(known) === ternKey(tern))
  );
  assert.ok(other);
  assert.equal(onScript(4, tapAll(state, other).found), false);
});

void test('the coach asks, explains a wrong answer, and rules out on the right one', () => {
  const state = atStage(1);
  const told = coachFor(1, state, WORDS, at(0));
  assert.equal(told.options, null);
  assert.equal(told.go, 'Tap to continue');
  assert.equal(told.next, 'beat');

  const asked = coachFor(1, state, WORDS, at(1));
  assert.equal(
    asked.text,
    'One selected patch is a square and the other is a diamond.'
  );
  assert.equal(
    asked.detail,
    'They differ, so the third has to be different from both. What shape is that?'
  );
  assert.deepEqual(
    asked.options?.map((option) => [option.label, option.right, option.named]),
    [
      ['Diamond', false, true],
      ['Square', false, true],
      ['Octagon', true, true],
    ]
  );
  // Each answer is drawn as its shape alone.
  assert.deepEqual(
    asked.options?.map((option) => option.only),
    ['shape', 'shape', 'shape']
  );
  assert.deepEqual(
    asked.options?.map((option) => option.card),
    [30, 31, 32]
  );
  assert.equal(asked.quick, false);
  assert.equal(asked.go, null);
  assert.deepEqual(asked.dim, []);

  const wrong = coachFor(1, state, WORDS, at(1, false, 1));
  assert.equal(wrong.tone, 'bad');
  assert.equal(
    wrong.text,
    "Not quite. That would make two squares and one diamond, which a strip can't have."
  );
  assert.equal(wrong.detail, 'Try again.');
  assert.equal(wrong.options?.length, 3);

  const right = coachFor(1, state, WORDS, at(1, true));
  assert.equal(right.tone, 'good');
  assert.match(right.text, /^Yes, it has to be an octagon/);
  assert.equal(right.options, null);
  assert.equal(right.go, 'Tap to continue');
  assert.deepEqual([...right.dim].sort(), [3, 61]);

  // A question whose answer the next thought confirms goes straight on.
  assert.equal(coachFor(1, state, WORDS, at(2)).quick, true);
});

void test('the board waits for the reasoning, and the last thought hands it over', () => {
  WALKTHROUGH_STAGES.forEach((_, i) => {
    const beats = stageBeats(i, WORDS);
    beats.forEach((beat, n) => {
      const coach = coachFor(i, atStage(i), WORDS, at(n));
      const waits = coach.options !== null || coach.go !== null;
      assert.equal(waits, n < beats.length - 1);
      if (beat.ask !== null) assert.ok(coach.options !== null);
      // The first step's items are the player's to tap; after it the coach selects them.
      const state = atStage(i);
      assert.deepEqual(
        coach.pick,
        i === 0 ? [] : hintedCards(state.hint, state.found)
      );
    });
  });
});

void test('the coach selects the glowing items and keeps them through a wrong guess', () => {
  const last = stageBeats(2, WORDS).length - 1;
  const state = {
    ...atStage(2),
    hint: stageHint(2, atStage(2).found, stageBeats(2, WORDS)[last]?.shown),
  };
  const coach = coachFor(2, state, WORDS, at(last));
  assert.deepEqual(coach.pick, [8, 27]);
  assert.equal(coach.pulse.length, 4);
  const wrong = tapAll(state, [8, 27, 3]);
  const after = coachFor(2, wrong, WORDS, at(last));
  assert.equal(after.tone, 'bad');
  assert.equal(after.go, null);
  assert.deepEqual(after.pick, [8, 27]);
  assert.equal(after.dim.length, coach.dim.length);
  const settled = step(wrong, { type: 'shakeDone' }).state;
  const found = tapAll(settled, [8, 27, 58]);
  const done = coachFor(2, found, WORDS, at(last));
  assert.deepEqual([done.dim, done.pulse, done.pick], [[], [], []]);
});

void test('in an app with a fourth property the coach asks about it too', () => {
  assert.equal(
    stageBeats(1, TERN_WORDS).length,
    stageBeats(1, WORDS).length + 1
  );
  assert.equal(
    stageBeats(2, TERN_WORDS).length,
    stageBeats(2, WORDS).length + 1
  );
  assert.match(
    stageBeats(2, TERN_WORDS).at(-2)?.lead ?? '',
    /^They only share the number/
  );
  assert.match(stageBeats(2, WORDS).at(-2)?.lead ?? '', /^They share nothing/);
});
