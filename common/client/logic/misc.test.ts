import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Leaderboard, LeaderboardEntry } from '../../shared/api.ts';
import { cardFromId, cardToId, isTern } from '../../shared/cards.ts';
import { describeCard } from './cardText.ts';
import { lookById } from './looks.ts';
import { DEFAULT_PALETTE, paletteById } from './palette.ts';
import { EXAMPLE_TERN, NON_EXAMPLE } from './examples.ts';
import { FIXTURE_BOARD, FIXTURE_TERNS } from '../testSupport/fixtures.ts';
import { initialGameState } from './gameState.ts';
import { initialScreen, reconcileScreen } from './screen.ts';
import { gameStatus } from './status.ts';
import {
  BOARD_GAP,
  MAX_CARD_WIDTH,
  MAX_MINI_WIDTH,
  MAX_RESULT_CARD_WIDTH,
  MIN_SPLIT_CARD_WIDTH,
  MINI_GAP,
  MINI_GROUP_GAP,
  SPLIT_COLUMN_GAP,
  SPLIT_TIME_GAP,
  STACK_GAP,
  choosePlacement,
  fitGrid,
  playLayout,
  splitTimeWidth,
  splitsLayout,
} from './layout.ts';
import type { SplitsLayout } from './layout.ts';
import { describeSplitRow, formatSplit, longestSplit } from './splits.ts';
import { leaderboardPages, pageOfMe } from './leaderboard.ts';
import { LEADERBOARD_SIZE } from '../../shared/constants.ts';
import { resultFromInit } from './result.ts';
import {
  elapsedMs,
  isRunning,
  resumeTimer,
  startTimer,
  stopTimer,
  timerFromServer,
} from './timer.ts';
import { PATCHWORK, TERN } from '../../shared/apps.ts';

void test('the example tern is a tern, the non-example is not', () => {
  const [d, e, f] = EXAMPLE_TERN.map(cardToId);
  const [g, h, i] = NON_EXAMPLE.map(cardToId);
  assert.ok(
    d !== undefined && e !== undefined && f !== undefined && isTern(d, e, f)
  );
  assert.ok(
    g !== undefined && h !== undefined && i !== undefined && !isTern(g, h, i)
  );
});

void test('describeCard names count, colour, fill and shape', () => {
  assert.equal(
    describeCard({ shape: 1, colour: 1, count: 1, fill: 2 }, paletteById('k1')),
    'two yellow striped bolts'
  );
  assert.equal(
    describeCard({ shape: 0, colour: 0, count: 0, fill: 0 }, paletteById('k1')),
    'one teal solid bar'
  );
  for (const id of FIXTURE_BOARD) {
    assert.ok(describeCard(cardFromId(id), paletteById('k1')).length > 0);
  }
});

void test('timer: elapsed adds local time to the base and freezes when stopped', () => {
  const timer = startTimer(5000, 1000);
  assert.equal(elapsedMs(timer, 1000), 5000);
  assert.equal(elapsedMs(timer, 3500), 7500);
  const stopped = stopTimer(timer, 3500);
  assert.equal(isRunning(stopped), false);
  assert.equal(elapsedMs(stopped, 99999), 7500);
  assert.equal(stopTimer(stopped, 99999), stopped);
  const resumed = resumeTimer(stopped);
  assert.equal(elapsedMs(resumed, 4500), 8500);
});

void test('timer: resumes from the server clocks at response time', () => {
  const timer = timerFromServer(10_000, 72_500, 500);
  assert.equal(elapsedMs(timer, 500), 62_500);
  assert.equal(elapsedMs(timer, 1500), 63_500);
  assert.equal(elapsedMs(timerFromServer(10_000, 9_000, 0), 0), 0);
});

void test('timer: a local clock that goes backwards never reduces elapsed time', () => {
  assert.equal(elapsedMs(startTimer(100, 5000), 4000), 100);
});

void test('fitGrid picks the limiting dimension and never overflows', () => {
  const wide = fitGrid(1000, 300, 4, 3, 10);
  assert.equal(wide.cardWidth, Math.floor(((300 - 20) / 3) * 1.5));
  assert.ok(wide.cardWidth * 4 + 30 <= 1000);
  const tall = fitGrid(300, 1000, 3, 4, 10);
  assert.equal(tall.cardWidth, Math.floor((300 - 20) / 3));
  assert.equal(fitGrid(0, 0, 3, 4, 10).cardWidth, 0);
});

void test('panel placement follows the area shape', () => {
  assert.equal(choosePlacement(800, 400), 'beside');
  assert.equal(choosePlacement(360, 640), 'below');
});

const entry = (rank: number, isMe = false): LeaderboardEntry => ({
  rank,
  username: `u${rank}`,
  timeMs: rank * 1000,
  hints: 0,
  hidden: false,
  isMe,
  avatarUrl: null,
});

const NO_STANDING = { percentile: null, histogram: null };
/** The init fields that do not matter to these tests. */
const INIT_EXTRA = {
  serverNow: 0,
  nextPuzzleAt: 0,
  joined: false,
  challenges: [],
  challengesLeft: 3,
  challengedBy: [],
  muted: null,
  timerHidden: null,
  admin: false,
};

void test('leaderboard shows every row and the pinned player when they fit', () => {
  const top = Array.from({ length: 12 }, (_, i) => entry(i + 1));
  const board: Leaderboard = {
    top,
    me: entry(40, true),
    totalPlayers: 50,
    standing: NO_STANDING,
  };
  const view = leaderboardPages(board, 13 * 28);
  assert.equal(view.pages.length, 1);
  assert.equal(view.pages[0]?.length, 12);
  assert.equal(view.me?.rank, 40);
  assert.equal(pageOfMe(view), 0);
});

void test('leaderboard pages the rows when they do not fit, keeping the player pinned', () => {
  const top = Array.from({ length: 12 }, (_, i) => entry(i + 1));
  const board: Leaderboard = {
    top,
    me: entry(40, true),
    totalPlayers: 50,
    standing: NO_STANDING,
  };
  // Room for 7 rows: one goes to the pager, one to the pinned row, leaving 4 rows per page.
  const view = leaderboardPages(board, 7 * 28);
  assert.equal(view.me?.rank, 40);
  assert.deepEqual(
    view.pages.map((page) => page.length),
    [4, 4, 4]
  );
  assert.equal(view.pages[0]?.[0]?.rank, 1);
  assert.equal(view.pages.flat().length, 12);
});

void test('leaderboard opens on the page that lists the player, and lists no more than the limit', () => {
  const top = Array.from({ length: LEADERBOARD_SIZE + 5 }, (_, i) =>
    entry(i + 1, i === 9)
  );
  const view = leaderboardPages(
    { top, me: entry(10, true), totalPlayers: 80, standing: NO_STANDING },
    7 * 28
  );
  assert.equal(view.pages.flat().length, LEADERBOARD_SIZE);
  // Four rows a page: rank 10 is on the third.
  assert.equal(pageOfMe(view), 2);
});

void test('leaderboard does not pin the player when they are on the only page', () => {
  const top = Array.from({ length: 12 }, (_, i) => entry(i + 1, i === 3));
  const view = leaderboardPages(
    { top, me: entry(4, true), totalPlayers: 12, standing: NO_STANDING },
    12 * 28
  );
  assert.equal(view.me, null);
  assert.equal(view.pages.length, 1);
});

void test('leaderboard with no entries has one empty page', () => {
  const view = leaderboardPages(
    { top: [], me: null, totalPlayers: 0, standing: NO_STANDING },
    100
  );
  assert.deepEqual(view, { pages: [[]], me: null });
});

void test('resultFromInit is null until the attempt is completed', () => {
  assert.equal(
    resultFromInit({
      puzzle: { date: '2026-11-20', number: 3, isCurrent: true },
      username: 'a',
      attempt: { status: 'not_started' },
      stats: null,
      totalPlayers: 1,
      shareAvailable: true,
      ...INIT_EXTRA,
    }),
    null
  );
});

void test('initialScreen picks ready, play or results from the attempt', () => {
  const base = {
    puzzle: { date: '2026-11-20', number: 3, isCurrent: true },
    username: 'a',
    stats: null,
    totalPlayers: 4,
    shareAvailable: true,
    ...INIT_EXTRA,
  };
  assert.equal(
    initialScreen({ ...base, attempt: { status: 'not_started' } }, 0).kind,
    'ready'
  );
  const play = initialScreen(
    {
      ...base,
      attempt: {
        status: 'in_progress',
        board: FIXTURE_BOARD,
        found: [],
        foundAtMs: [],
        startedAt: 1000,
        serverNow: 6000,
        hints: 0,
        hint: null,
      },
    },
    100
  );
  assert.equal(play.kind, 'play');
  if (play.kind === 'play') {
    assert.equal(elapsedMs(play.session.timer, 100), 5000);
    assert.equal(elapsedMs(play.session.timer, 600), 5500);
  }
  const done = initialScreen(
    {
      ...base,
      attempt: {
        status: 'completed',
        board: FIXTURE_BOARD,
        found: FIXTURE_TERNS,
        foundAtMs: FIXTURE_TERNS.map((_, i) => 10_000 * (i + 1)),
        timeMs: 83456,
        hints: 0,
        rank: 2,
        percentile: null,
        newBest: false,
        shared: true,
      },
    },
    0
  );
  assert.equal(done.kind, 'results');
  if (done.kind === 'results') {
    assert.equal(done.result.rank, 2);
    assert.equal(done.result.shared, true);
  }
});

void test('gameStatus reflects shake, notice, retry and finish', () => {
  const state = initialGameState(FIXTURE_BOARD);
  assert.equal(gameStatus(TERN, state, 'idle', true).tone, 'info');
  assert.equal(
    gameStatus(TERN, { ...state, shaking: [1, 2, 3] }, 'idle', true).text,
    'Not a tern'
  );
  assert.equal(gameStatus(TERN, state, 'retrying', true).tone, 'bad');
  const finished = initialGameState(FIXTURE_BOARD, FIXTURE_TERNS);
  assert.match(gameStatus(TERN, finished, 'idle', true).text, /Confirming/);
  assert.equal(
    gameStatus(TERN, finished, 'idle', false).text,
    'All six found!'
  );
});

void test('a failed queue is reported with its own message', () => {
  const state = initialGameState(FIXTURE_BOARD);
  const status = gameStatus(TERN, state, 'failed', true);
  assert.equal(status.text, 'Something went wrong saving your terns');
  assert.equal(status.tone, 'bad');
  assert.equal(status.announce, true);
  const finished = initialGameState(FIXTURE_BOARD, FIXTURE_TERNS);
  assert.equal(gameStatus(TERN, finished, 'failed', true).tone, 'bad');
});

// The play area of the web view: its padding (12), the header (44) and the status line (20).
const CHROME_HEIGHT = 12 + 44 + 20 + 4;
const CHROME_WIDTH = 16 + 12;

const viewports: [number, number][] = [
  [760, 512],
  [600, 512],
  [400, 512],
  [343, 512],
  [320, 512],
  [320, 320],
];

for (const [width, height] of viewports) {
  void test(`play layout at ${width}x${height} fits without scrolling`, () => {
    const areaWidth = width - CHROME_WIDTH;
    const areaHeight = height - CHROME_HEIGHT;
    const layout = playLayout(areaWidth, areaHeight);
    assert.ok(layout.cardWidth > 0);
    assert.ok(layout.miniWidth > 0);

    const { cols, rows } = layout;
    const boardWidth = cols * layout.cardWidth + (cols - 1) * BOARD_GAP;
    const boardHeight = rows * layout.cardHeight + (rows - 1) * BOARD_GAP;
    if (layout.panel === 'beside') {
      const panelWidth = 3 * layout.miniWidth + 2 * MINI_GAP;
      const panelHeight = 6 * layout.miniHeight + 5 * MINI_GAP;
      assert.ok(boardWidth + STACK_GAP + panelWidth <= areaWidth, 'too wide');
      assert.ok(Math.max(boardHeight, panelHeight) <= areaHeight, 'too tall');
    } else {
      const panelWidth = 6 * layout.miniWidth + 4 * MINI_GAP + MINI_GROUP_GAP;
      const panelHeight = 3 * layout.miniHeight + 2 * MINI_GAP;
      assert.ok(Math.max(boardWidth, panelWidth) <= areaWidth, 'too wide');
      assert.ok(
        boardHeight + STACK_GAP + panelHeight <= areaHeight,
        'too tall'
      );
    }
    assert.ok(layout.cardWidth > layout.cardHeight);
  });
}

void test('play layout: wide areas use a 4 x 3 board, with the panel beside it when that is not much smaller', () => {
  const desktop = playLayout(760 - CHROME_WIDTH, 512 - CHROME_HEIGHT);
  assert.equal(desktop.panel, 'beside');
  assert.equal(desktop.cols, 4);
  assert.ok(desktop.miniWidth >= 32);
  const mid = playLayout(600 - CHROME_WIDTH, 512 - CHROME_HEIGHT);
  assert.equal(mid.cols, 4);
  assert.ok(mid.cardHeight >= 44);
});

void test('play layout: phone widths stack a 3 x 4 board above the panel', () => {
  for (const width of [400, 343, 320]) {
    const layout = playLayout(width - CHROME_WIDTH, 512 - CHROME_HEIGHT);
    assert.equal(layout.panel, 'below');
    assert.equal(layout.cols, 3);
    assert.ok(layout.miniWidth >= 32);
    // Board cards are at least a 44 px touch target in both directions.
    assert.ok(layout.cardHeight >= 44);
  }
});

void test('play layout: a smaller area never gives larger cards', () => {
  for (const [width, height] of viewports) {
    const layout = playLayout(width - CHROME_WIDTH, height - CHROME_HEIGHT);
    const smaller = playLayout(
      width - CHROME_WIDTH - 8,
      height - CHROME_HEIGHT - 8
    );
    assert.ok(smaller.cardWidth <= layout.cardWidth);
  }
});

void test('play layout: an empty area gives no cards and a tiny one still fits', () => {
  assert.equal(playLayout(0, 0).cardWidth, 0);
  assert.ok(playLayout(120, 120).cardWidth > 0);
});

void test('reconcileScreen: only a ready or finished-elsewhere screen follows a refresh', () => {
  const base = {
    puzzle: { date: '2026-11-20', number: 3, isCurrent: true },
    username: 'a',
    stats: null,
    totalPlayers: 1,
    shareAvailable: true,
    ...INIT_EXTRA,
  };
  const inProgress = {
    ...base,
    attempt: {
      status: 'in_progress' as const,
      board: FIXTURE_BOARD,
      found: [],
      foundAtMs: [],
      startedAt: 1000,
      serverNow: 5000,
      hints: 0,
      hint: null,
    },
  };
  const done = {
    ...base,
    attempt: {
      status: 'completed' as const,
      board: FIXTURE_BOARD,
      found: FIXTURE_TERNS,
      foundAtMs: FIXTURE_TERNS.map((_, i) => 10_000 * (i + 1)),
      timeMs: 83456,
      hints: 0,
      rank: 2,
      percentile: null,
      newBest: false,
      shared: false,
    },
  };
  // Not started yet: opens on what the server says.
  assert.equal(reconcileScreen({ kind: 'ready' }, inProgress, 0).kind, 'play');
  assert.equal(reconcileScreen({ kind: 'ready' }, done, 0).kind, 'results');
  // Mid-game: kept while the server agrees it is in progress, replaced once it is finished.
  const playing = initialScreen(inProgress, 0);
  assert.equal(reconcileScreen(playing, inProgress, 9), playing);
  assert.equal(reconcileScreen(playing, done, 9).kind, 'results');
  // Results are kept.
  const results = initialScreen(done, 0);
  assert.equal(reconcileScreen(results, inProgress, 9), results);
  // After a moderator reset the server says not started: results and play stay until a reload.
  const notStarted = { ...base, attempt: { status: 'not_started' as const } };
  assert.equal(reconcileScreen(results, notStarted, 9), results);
  assert.equal(reconcileScreen(playing, notStarted, 9), playing);
  assert.equal(reconcileScreen({ kind: 'ready' }, notStarted, 9).kind, 'ready');
});

void test('play layout: cards stop growing at the compact maximum however large the area', () => {
  for (const [width, height] of [
    [744, 430],
    [1500, 430],
    [3000, 2000],
  ] as const) {
    const layout = playLayout(width, height);
    assert.equal(layout.cardWidth, MAX_CARD_WIDTH);
    assert.equal(layout.miniWidth, MAX_MINI_WIDTH);
    assert.equal(layout.panel, 'beside');
  }
  assert.ok(playLayout(384, 430).cardWidth <= MAX_CARD_WIDTH);
});

// The area the results "Terns" panel gets (its content box, measured in the real component) in a
// post that is 512 px tall: the narrow layout is the viewport minus 34 px of padding, borders and
// margins; from 640 px wide the result sits beside the panel.
const RESULT_PANES: [string, number, number][] = [
  ['320 x 512', 286, 330],
  ['380 x 512', 346, 330],
  ['600 x 512', 566, 344],
  ['760 x 512', 434, 394],
  ['1500 x 512', 1174, 394],
];

const rowWidth = (layout: SplitsLayout): number =>
  3 * layout.miniWidth + 2 * MINI_GAP + SPLIT_TIME_GAP + layout.timeWidth;

const layoutFits = (layout: SplitsLayout, width: number, height: number) => {
  const rows = layout.columns === 1 ? 6 : 3;
  const across =
    layout.columns === 1
      ? rowWidth(layout)
      : 2 * rowWidth(layout) + SPLIT_COLUMN_GAP;
  return (
    across <= width &&
    rows * layout.miniHeight + (rows - 1) * MINI_GAP <= height
  );
};

void test('splits layout: every result pane gets one column of readable cards with the times', () => {
  for (const [label, width, height] of RESULT_PANES) {
    for (const chars of [1, 6, 7]) {
      const layout = splitsLayout(width, height, chars);
      assert.equal(layout.columns, 1, `${label}, ${chars} chars`);
      assert.ok(layout.miniWidth >= MIN_SPLIT_CARD_WIDTH, label);
      assert.ok(layout.miniWidth <= MAX_RESULT_CARD_WIDTH, label);
      assert.equal(layout.timeWidth, splitTimeWidth(chars));
      assert.ok(layoutFits(layout, width, height), `${label} fits`);
    }
  }
  // The largest panes are held to the results card cap.
  assert.equal(splitsLayout(1174, 394, 6).miniWidth, MAX_RESULT_CARD_WIDTH);
});

void test('splits layout: a wide, short area uses two columns and a narrow one shrinks the cards', () => {
  const wide = splitsLayout(400, 140, 6);
  assert.equal(wide.columns, 2);
  assert.ok(layoutFits(wide, 400, 140));
  assert.ok(wide.miniWidth > splitsLayout(400, 140, 6).miniHeight);

  const tiny = splitsLayout(200, 120, 7);
  assert.ok(tiny.miniWidth > 0);
  assert.ok(layoutFits(tiny, 200, 120));
  assert.equal(splitsLayout(0, 0, 6).miniWidth, 0);
});

void test('split text: times, dashes and the spoken reading of a strip', () => {
  assert.equal(formatSplit(12_345), '0:12.3');
  assert.equal(formatSplit(null), '—');
  assert.equal(longestSplit([1000, null]), 6);
  assert.equal(longestSplit([null, null]), 1);
  assert.equal(longestSplit([601_000, 5000]), 7);
  const tern = FIXTURE_TERNS[2];
  assert.ok(tern);
  const palette = paletteById('k1');
  const spoken = describeSplitRow(
    TERN,
    2,
    41_234,
    tern,
    lookById('cards'),
    palette
  );
  assert.ok(spoken.startsWith('Tern 3, found at 0:41.2: '), spoken);
  assert.equal(spoken.split(': ')[1]?.split(', ').length, 3);
  assert.ok(
    describeSplitRow(
      TERN,
      0,
      null,
      tern,
      lookById('cards'),
      palette
    ).startsWith('Tern 1, time not recorded: ')
  );
});

void test('gameStatus and describeSplitRow use the app\x27s words', () => {
  const state = initialGameState(FIXTURE_BOARD);
  assert.equal(
    gameStatus(PATCHWORK, { ...state, shaking: [1, 2, 3] }, 'idle', true).text,
    'Not a strip'
  );
  assert.equal(
    gameStatus(PATCHWORK, state, 'idle', true, false, 'cards').text,
    'Tap three cards that make a strip'
  );
  assert.equal(
    gameStatus(PATCHWORK, state, 'failed', true).text,
    'Something went wrong saving your strips'
  );
});

void test('a guess is shown one property at a time, right or wrong', () => {
  const state = initialGameState(FIXTURE_BOARD);
  const words = { look: lookById('quilt'), palette: DEFAULT_PALETTE };
  const status = (changes: object) =>
    gameStatus(
      PATCHWORK,
      { ...state, ...changes },
      'idle',
      true,
      false,
      'patches',
      words
    );
  // A teal clamshell diamond, a teal gingham square and a gold gingham octagon.
  const wrong = status({ shaking: [3, 31, 35] });
  assert.equal(wrong.head, 'Not a strip');
  assert.deepEqual(
    wrong.lines?.map((line) => [line.label, line.relation, line.text]),
    [
      ['Shape', 'different', 'one of each'],
      ['Colour', null, 'two teal, one gold'],
      ['Fabric', null, 'two gingham, one clamshell'],
    ]
  );
  // With a teal houndstooth octagon the three are a row.
  const found = status({ lastFound: [3, 31, 59] });
  assert.equal(found.head, 'Strip found!');
  assert.deepEqual(
    found.lines?.map((line) => line.relation),
    ['different', 'same', 'different']
  );
  // The resting line and a guess with no look to name it in have no lines.
  assert.equal(status({}).lines, undefined);
  assert.deepEqual(
    gameStatus(PATCHWORK, { ...state, shaking: [3, 31, 35] }, 'idle', true)
      .lines,
    []
  );
});
