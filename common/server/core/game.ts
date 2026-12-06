import type {
  Attempt,
  CardId,
  Completion,
  GuessResponse,
  GuessResult,
  Hint,
  HintResponse,
  InitResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  PlayerStats,
  StartResponse,
  TernIds,
} from '../../shared/api.ts';
import {
  TERNS_PER_BOARD,
  isTern,
  normalizeTern,
  ternKey,
} from '../../shared/cards.ts';
import { LEADERBOARD_SIZE, MAX_TIME_MS } from '../../shared/constants.ts';
import { shareCommentText } from '../../shared/format.ts';
import { hintPenaltyMs, hintedCards, nextHint } from '../../shared/hints.ts';
import { nextPuzzleAt } from '../../shared/puzzle.ts';
import { readAvatars, refreshAvatar } from './avatars.ts';
import { bestEffort } from './bestEffort.ts';
import { boardFor } from './boards.ts';
import {
  challengesLeft,
  readIncoming,
  readOutgoing,
  settleIncoming,
  toChallengeInfo,
  toIncomingChallenges,
} from './challenges.ts';
import { MAX_TRANSACTION_ATTEMPTS } from './constants.ts';
import {
  attemptKey,
  doneKey,
  joinedKey,
  hiddenKey,
  hintsKey,
  mutedKey,
  timerHiddenKey,
  leaderboardKey,
  nameIdsKey,
  playersKey,
  namesKey,
  statsKey,
} from './keys.ts';
import { logError } from './log.ts';
import {
  MAX_GUESS_BATCH,
  parseHint,
  parseNumber,
  parseSplitList,
  parseTernList,
} from './parse.ts';
import { leaderboardScore, scoreTimeMs } from './score.ts';
import {
  getLatestNumber,
  getStickyCommentId,
  toPuzzleInfo,
} from './puzzles.ts';
import type { CommentPoster } from './redditActions.ts';
import { readStanding } from './standing.ts';
import type { StoreOp } from './store.ts';
import { fail, succeed } from './types.ts';
import { isAdmin } from './types.ts';
import type { Deps, Failure, Player, PuzzleRef, Result } from './types.ts';

const DELETED_NAME = '[deleted]';
/** The name other players are sent for a player who has hidden themselves. Not a Reddit username. */
const HIDDEN_NAME = 'Hidden player';

export type StoredAttempt = {
  startedAt: number;
  found: TernIds[];
  /** Split time of each found tern, the same length as `found`; null where unknown. */
  foundAtMs: (number | null)[];
  timeMs: number | null;
  /** True if the completion set the player's best time. Attempts from before it was stored read false. */
  newBest: boolean;
  shared: boolean;
  /** How many hints the player has taken; each adds HINT_PENALTY_MS to the time. */
  hints: number;
  /** The hint last taken, or null if none. Its tern may have been found since. */
  hint: Hint | null;
};

/** The hint an attempt has showing: the one last taken, until its tern is found. */
const shownHint = (stored: StoredAttempt): Hint | null =>
  hintedCards(stored.hint, stored.found).length === 0 ? null : stored.hint;

/**
 * The time on an attempt's clock at `now`: the time since it started plus the penalty of every
 * hint taken, and never more than MAX_TIME_MS.
 */
const elapsedOf = (stored: StoredAttempt, now: number): number =>
  Math.min(
    MAX_TIME_MS,
    Math.max(0, now - stored.startedAt) + hintPenaltyMs(stored.hints)
  );

export type StoredStats = {
  played: number;
  bestTimeMs: number | null;
  streak: number;
  bestStreak: number;
  lastStreakNumber: number;
};

export const readAttempt = async (
  deps: Deps,
  puzzle: PuzzleRef,
  userId: string
): Promise<StoredAttempt | null> => {
  const hash = await deps.store.hGetAll(attemptKey(puzzle.date, userId));
  const startedAt = parseNumber(hash['startedAt'], -1);
  if (startedAt < 0) return null;
  const timeMs = parseNumber(hash['timeMs'], -1);
  const found = parseTernList(hash['found']);
  return {
    startedAt,
    found,
    foundAtMs: parseSplitList(hash['foundAtMs'], found.length),
    timeMs: timeMs >= 0 ? timeMs : null,
    newBest: hash['newBest'] === '1',
    shared: hash['shared'] === '1',
    hints: Math.max(0, Math.floor(parseNumber(hash['hints'], 0))),
    hint: parseHint(hash['hint']),
  };
};

export const readStats = async (
  deps: Deps,
  userId: string
): Promise<StoredStats> => {
  const hash = await deps.store.hGetAll(statsKey(userId));
  const best = parseNumber(hash['bestTimeMs'], -1);
  return {
    played: parseNumber(hash['played'], 0),
    bestTimeMs: best >= 0 ? best : null,
    streak: parseNumber(hash['streak'], 0),
    bestStreak: parseNumber(hash['bestStreak'], 0),
    lastStreakNumber: parseNumber(hash['lastStreakNumber'], 0),
  };
};

export const statsFields = (stats: StoredStats): Record<string, string> => ({
  played: String(stats.played),
  bestTimeMs: stats.bestTimeMs === null ? '' : String(stats.bestTimeMs),
  streak: String(stats.streak),
  bestStreak: String(stats.bestStreak),
  lastStreakNumber: String(stats.lastStreakNumber),
});

/** The streak as the player sees it: 0 once they have missed a puzzle. */
const toPlayerStats = (
  stats: StoredStats,
  latestNumber: number
): PlayerStats => ({
  currentStreak: stats.lastStreakNumber >= latestNumber - 1 ? stats.streak : 0,
  bestStreak: stats.bestStreak,
  bestTimeMs: stats.bestTimeMs,
  played: stats.played,
});

/** Applies a completion of puzzle `number` taking `timeMs` to the stored stats. */
const withCompletion = (
  stats: StoredStats,
  number: number,
  isCurrent: boolean,
  timeMs: number
): StoredStats => {
  const next: StoredStats = {
    ...stats,
    played: stats.played + 1,
    bestTimeMs:
      stats.bestTimeMs === null ? timeMs : Math.min(stats.bestTimeMs, timeMs),
  };
  if (!isCurrent) return next;
  next.streak = stats.lastStreakNumber === number - 1 ? stats.streak + 1 : 1;
  next.bestStreak = Math.max(stats.bestStreak, next.streak);
  next.lastStreakNumber = number;
  return next;
};

const rankOf = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: Player
): Promise<number> => {
  const index = await deps.store.zRank(leaderboardKey(puzzle.date), player.id);
  return index === undefined
    ? await deps.store.zCard(leaderboardKey(puzzle.date))
    : index + 1;
};

const completedAttempt = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: Player,
  stored: StoredAttempt,
  timeMs: number
): Promise<Attempt> => ({
  status: 'completed',
  board: boardFor(deps.app, puzzle.date),
  found: stored.found,
  foundAtMs: stored.foundAtMs,
  timeMs,
  hints: stored.hints,
  rank: await rankOf(deps, puzzle, player),
  percentile: (await readStanding(deps, puzzle, player.id)).percentile,
  newBest: stored.newBest,
  shared: stored.shared,
});

export const getInit = async (
  deps: Deps,
  input: { player: Player | null; puzzle: PuzzleRef }
): Promise<InitResponse> => {
  const { player, puzzle } = input;
  const { store, now } = deps;
  const [latestNumber, totalPlayers, stickyCommentId] = await Promise.all([
    getLatestNumber(store),
    store.zCard(leaderboardKey(puzzle.date)),
    getStickyCommentId(store, puzzle.date),
  ]);
  const info = toPuzzleInfo(puzzle, latestNumber);
  const serverNow = now();
  const clock = { serverNow, nextPuzzleAt: nextPuzzleAt(serverNow) };
  if (!player) {
    return {
      puzzle: info,
      username: null,
      attempt: { status: 'not_started' },
      stats: null,
      totalPlayers,
      shareAvailable: false,
      ...clock,
      joined: false,
      challenges: [],
      challengesLeft: 0,
      challengedBy: [],
      muted: null,
      timerHidden: null,
      admin: false,
    };
  }
  const [stored, stats, joined, muted, timerHidden, outgoing, incoming] =
    await Promise.all([
      readAttempt(deps, puzzle, player.id),
      readStats(deps, player.id),
      store.hGet(joinedKey, player.id),
      store.hGet(mutedKey, player.id),
      store.hGet(timerHiddenKey, player.id),
      readOutgoing(deps, puzzle, player.id),
      readIncoming(deps, puzzle, player.name),
    ]);
  let attempt: Attempt = { status: 'not_started' };
  if (stored && stored.timeMs !== null) {
    attempt = await completedAttempt(
      deps,
      puzzle,
      player,
      stored,
      stored.timeMs
    );
  } else if (stored) {
    attempt = {
      status: 'in_progress',
      board: boardFor(deps.app, puzzle.date),
      found: stored.found,
      foundAtMs: stored.foundAtMs,
      startedAt: stored.startedAt,
      serverNow: now(),
      hints: stored.hints,
      hint: shownHint(stored),
    };
  }
  return {
    puzzle: info,
    username: player.name,
    attempt,
    stats: toPlayerStats(stats, latestNumber),
    totalPlayers,
    shareAvailable: stickyCommentId !== undefined && stickyCommentId !== '',
    ...clock,
    joined: joined === '1',
    challenges: await toChallengeInfo(deps, outgoing),
    challengesLeft: challengesLeft(outgoing),
    challengedBy: await toIncomingChallenges(deps, incoming),
    muted: muted === undefined ? null : muted === '1',
    timerHidden: timerHidden === undefined ? null : timerHidden === '1',
    admin: isAdmin(deps, player),
  };
};

export const startAttempt = async (
  deps: Deps,
  input: { player: Player | null; puzzle: PuzzleRef }
): Promise<StartResponse> => {
  const { player, puzzle } = input;
  const board: CardId[] = boardFor(deps.app, puzzle.date);
  const serverNow = deps.now();
  if (!player) {
    return {
      board,
      found: [],
      foundAtMs: [],
      startedAt: serverNow,
      serverNow,
      hints: 0,
      hint: null,
    };
  }

  // Only the first call writes; later calls read the same start time back.
  await deps.store.hSetIfAbsent(
    attemptKey(puzzle.date, player.id),
    'startedAt',
    String(serverNow)
  );
  await deps.store.hSetIfAbsent(playersKey, player.id, '1');
  const stored = await readAttempt(deps, puzzle, player.id);
  return {
    board,
    found: stored?.found ?? [],
    foundAtMs: stored?.foundAtMs ?? [],
    startedAt: stored?.startedAt ?? serverNow,
    serverNow,
    hints: stored?.hints ?? 0,
    hint: stored ? shownHint(stored) : null,
  };
};

/**
 * Takes a hint on the player's attempt (see HintRequest): records the hint now showing and
 * counts it, which adds its penalty to the attempt's clock from then on.
 */
export const takeHint = async (
  deps: Deps,
  input: {
    player: Player | null;
    puzzle: PuzzleRef;
    /** Every tern the client says it has found; only real terns of the board count. */
    found: readonly TernIds[];
    /** How many hints the client knows it has taken. */
    have: number;
  }
): Promise<Result<HintResponse>> => {
  const { player, puzzle } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to play');
  const board = boardFor(deps.app, puzzle.date);
  const claimed = input.found.filter(
    (tern) => tern.every((id) => board.includes(id)) && isTern(...tern)
  );
  const key = attemptKey(puzzle.date, player.id);
  const answer = (stored: StoredAttempt): Result<HintResponse> =>
    succeed({ hints: stored.hints, hint: shownHint(stored) });

  for (let tries = 0; tries < MAX_TRANSACTION_ATTEMPTS; tries += 1) {
    const box: { result: Result<HintResponse> | null; wrote: boolean } = {
      result: null,
      wrote: false,
    };
    const committed = await deps.store.transact([key], async () => {
      box.wrote = false;
      const stored = await readAttempt(deps, puzzle, player.id);
      if (!stored) {
        box.result = fail(409, 'not_started', 'Start the puzzle first');
        return null;
      }
      if (stored.timeMs !== null) {
        box.result = fail(
          409,
          'already_completed',
          'This puzzle is already completed'
        );
        return null;
      }
      const known = [
        ...stored.found,
        ...claimed.filter((tern) => !hasTern(stored.found, ternKey(tern))),
      ];
      // A request that is behind the recorded count is a repeat: it takes nothing.
      const hint =
        stored.hints === input.have
          ? nextHint(board, known, stored.hint)
          : null;
      if (hint === null) {
        box.result = answer(stored);
        return null;
      }
      const hints = stored.hints + 1;
      box.result = succeed({ hints, hint });
      box.wrote = true;
      return [
        {
          kind: 'hSet',
          key,
          fields: { hints: String(hints), hint: JSON.stringify(hint) },
        },
      ];
    });
    if (box.result !== null && (committed || !box.wrote)) return box.result;
    // Not reported as committed. If the hint is recorded all the same, that is the answer.
    const stored = await readAttempt(deps, puzzle, player.id);
    if (stored && stored.timeMs === null && stored.hints > input.have) {
      return answer(stored);
    }
  }
  return retryLater();
};

type Completing = {
  timeMs: number;
  hints: number;
  stats: StoredStats;
  latest: number;
  newBest: boolean;
};

/** What a batch does to an attempt: the answer for each tern and the terns it would add. */
type BatchPlan = {
  results: GuessResult[];
  /** Every tern the attempt would hold afterwards, in found order. */
  found: TernIds[];
  /** The terns the batch records that were not recorded before. */
  added: TernIds[];
  /** The client's own reading for each tern in `added`, as sent. */
  addedAtMs: number[];
};

type GuessStep =
  | { kind: 'refused'; failure: Failure }
  | {
      kind: 'recorded';
      plan: BatchPlan;
      /** Every split the attempt holds afterwards, in found order. */
      foundAtMs: (number | null)[];
      completing: Completing | null;
    }
  /** The batch records nothing new for the stored attempt. */
  | { kind: 'nothing_new'; plan: BatchPlan }
  /** The batch would complete the attempt but the stats and leaderboard are not watched yet. */
  | { kind: 'watch_more' }
  | { kind: 'unchanged' };

const retryLater = (): Failure =>
  fail(503, 'retry', 'Please try again. Nothing was changed.');

const hasTern = (found: readonly TernIds[], key: string): boolean =>
  found.some((known) => ternKey(known) === key);

/**
 * Works out the answer for each tern of a batch, in order, against the terns already found.
 * A board holds exactly six terns, so the terns recorded can never go past six.
 */
const planBatch = (
  board: readonly CardId[],
  before: readonly TernIds[],
  terns: readonly TernIds[],
  atMs: readonly number[]
): BatchPlan => {
  const found = [...before];
  const addedAtMs: number[] = [];
  const results = terns.map((tern, index): GuessResult => {
    if (hasTern(found, ternKey(tern))) return 'already_found';
    if (!tern.every((id) => board.includes(id)) || !isTern(...tern)) {
      return 'not_a_tern';
    }
    found.push(tern);
    addedAtMs.push(atMs[index] ?? 0);
    return 'found';
  });
  return { results, found, added: found.slice(before.length), addedAtMs };
};

/**
 * The splits an attempt holds after a batch: the earlier ones unchanged, then one for each new
 * tern. The client's reading is rounded and kept between the previous recorded split (or 0) and
 * the server's elapsed time; the sixth tern's split is the final time itself. Split times are
 * display only, so a wrong reading can never change the ranked time.
 */
const withSplits = (
  before: readonly (number | null)[],
  readings: readonly number[],
  elapsedMs: number,
  finalTimeMs: number | null
): (number | null)[] => {
  const splits = [...before];
  let previous = before.reduce<number>((last, split) => split ?? last, 0);
  for (const reading of readings) {
    const isSixth = splits.length === TERNS_PER_BOARD - 1;
    const split =
      isSixth && finalTimeMs !== null
        ? finalTimeMs
        : Math.max(previous, Math.min(elapsedMs, Math.round(reading)));
    splits.push(split);
    previous = split;
  }
  return splits;
};

const completionOf = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: Player,
  timeMs: number,
  hints: number,
  newBest: boolean,
  stats: StoredStats,
  latestNumber: number
): Promise<Completion> => ({
  timeMs,
  hints,
  rank: await rankOf(deps, puzzle, player),
  totalPlayers: await deps.store.zCard(leaderboardKey(puzzle.date)),
  percentile: (await readStanding(deps, puzzle, player.id)).percentile,
  newBest,
  stats: toPlayerStats(stats, latestNumber),
});

/**
 * Work that follows a ranked completion once it is committed and must never fail or undo it:
 * the games-played flair, saving the player's avatar, and settling (and replying to) challenges
 * sent to this player. All are awaited, so a response can wait for them (the avatar is one
 * Reddit call), but their errors are logged and swallowed.
 */
const afterCompletion = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: Player,
  timeMs: number,
  hints: number,
  played: number
): Promise<void> => {
  await Promise.all([
    bestEffort('Setting the played flair', () =>
      deps.reddit.setPlayedFlair(player.name, played)
    ),
    refreshAvatar(deps, player),
    settleIncoming(deps, puzzle, player, timeMs, hints),
  ]);
};

/**
 * The successful response for a batch whose terns the stored attempt already holds. Used when a
 * transaction was not reported as committed but the terns are recorded (or the attempt is
 * complete), so the player gets the answer the recording request would have given.
 */
const responseFromStored = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: Player,
  stored: StoredAttempt,
  results: GuessResult[]
): Promise<GuessResponse> => {
  if (stored.timeMs === null) {
    return {
      results,
      found: stored.found,
      foundAtMs: stored.foundAtMs,
      completed: null,
    };
  }
  const [stats, latestNumber] = await Promise.all([
    readStats(deps, player.id),
    getLatestNumber(deps.store),
  ]);
  // The completion may have been committed by a request whose own success was not reported, so
  // its follow-up work is run here too; both parts are safe to repeat.
  await afterCompletion(
    deps,
    puzzle,
    player,
    stored.timeMs,
    stored.hints,
    stats.played
  );
  return {
    results,
    found: stored.found,
    foundAtMs: stored.foundAtMs,
    completed: await completionOf(
      deps,
      puzzle,
      player,
      stored.timeMs,
      stored.hints,
      stored.newBest,
      stats,
      latestNumber
    ),
  };
};

/**
 * Records a batch of terns (oldest first) in one pass and at most one transaction. A batch that
 * records the sixth tern also completes the attempt: time, leaderboard entry, the player's index
 * of finished puzzles, name and stats.
 */
export const submitGuess = async (
  deps: Deps,
  input: {
    player: Player | null;
    puzzle: PuzzleRef;
    terns: readonly TernIds[];
    /** The client's stopwatch reading for each tern, in the same order. */
    atMs: readonly number[];
  }
): Promise<Result<GuessResponse>> => {
  const { player, puzzle } = input;
  const { store, now } = deps;
  if (!player) return fail(401, 'unauthorized', 'Log in to play');

  let terns: TernIds[];
  try {
    if (
      input.terns.length < 1 ||
      input.terns.length > MAX_GUESS_BATCH ||
      input.atMs.length !== input.terns.length
    ) {
      throw new RangeError('Wrong number of terns or times');
    }
    terns = input.terns.map(normalizeTern);
  } catch {
    return fail(
      400,
      'bad_request',
      'Send one to six terns, each of three different cards, with one time for each'
    );
  }
  const board = boardFor(deps.app, puzzle.date);

  // Answers that need no transaction: only recording a new tern writes anything.
  const current = await readAttempt(deps, puzzle, player.id);
  if (!current) {
    return fail(409, 'not_started', 'Start the puzzle before guessing');
  }
  if (current.timeMs !== null) {
    return fail(409, 'already_completed', 'This puzzle is already completed');
  }
  let plan = planBatch(board, current.found, terns, input.atMs);
  if (plan.added.length === 0) {
    return succeed({
      results: plan.results,
      found: current.found,
      foundAtMs: current.foundAtMs,
      completed: null,
    });
  }

  const attemptRecord = attemptKey(puzzle.date, player.id);
  const stats = statsKey(player.id);
  const leaderboard = leaderboardKey(puzzle.date);
  // Only a batch that completes the attempt touches the stats and leaderboard, so only that
  // transaction watches them. This is re-checked inside the transaction.
  let watchAll = plan.found.length >= TERNS_PER_BOARD;

  for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    const box: { step: GuessStep } = { step: { kind: 'unchanged' } };
    const watched = watchAll
      ? [attemptRecord, stats, leaderboard]
      : [attemptRecord];

    const committed = await store.transact(watched, async () => {
      const stored = await readAttempt(deps, puzzle, player.id);
      if (!stored) {
        box.step = {
          kind: 'refused',
          failure: fail(409, 'not_started', 'Start the puzzle before guessing'),
        };
        return null;
      }
      // Completed by another request since the cheap read; answered from stored state below.
      if (stored.timeMs !== null) return null;

      const next = planBatch(board, stored.found, terns, input.atMs);
      if (next.added.length === 0) {
        box.step = { kind: 'nothing_new', plan: next };
        return null;
      }
      const elapsedMs = elapsedOf(stored, now());
      const completes = next.found.length >= TERNS_PER_BOARD;
      const foundAtMs = withSplits(
        stored.foundAtMs,
        next.addedAtMs,
        elapsedMs,
        completes ? elapsedMs : null
      );
      const ops: StoreOp[] = [
        {
          kind: 'hSet',
          key: attemptRecord,
          fields: {
            found: JSON.stringify(next.found),
            foundAtMs: JSON.stringify(foundAtMs),
          },
        },
      ];
      if (!completes) {
        box.step = {
          kind: 'recorded',
          plan: next,
          foundAtMs,
          completing: null,
        };
        return ops;
      }
      if (!watchAll) {
        box.step = { kind: 'watch_more' };
        return null;
      }

      const timeMs = elapsedMs;
      const [latest, finishOrder, before] = await Promise.all([
        getLatestNumber(store),
        store.zCard(leaderboard),
        readStats(deps, player.id),
      ]);
      const after = withCompletion(
        before,
        puzzle.number,
        puzzle.number === latest,
        timeMs
      );
      // A first completion has nothing to beat, so it is not called a new best.
      const newBest = before.bestTimeMs !== null && timeMs < before.bestTimeMs;
      ops.push(
        {
          kind: 'hSet',
          key: attemptRecord,
          fields: { timeMs: String(timeMs), newBest: newBest ? '1' : '0' },
        },
        {
          kind: 'zAdd',
          key: leaderboard,
          member: player.id,
          score: leaderboardScore(timeMs, finishOrder),
        },
        {
          kind: 'zAdd',
          key: doneKey(player.id),
          member: puzzle.date,
          score: -puzzle.number,
        },
        { kind: 'hSet', key: namesKey, fields: { [player.id]: player.name } },
        {
          kind: 'hSet',
          key: nameIdsKey,
          fields: { [player.name.toLowerCase()]: player.id },
        },
        { kind: 'hSet', key: stats, fields: statsFields(after) }
      );
      if (stored.hints > 0) {
        ops.push({
          kind: 'hSet',
          key: hintsKey(puzzle.date),
          fields: { [player.id]: String(stored.hints) },
        });
      }
      box.step = {
        kind: 'recorded',
        plan: next,
        foundAtMs,
        completing: {
          timeMs,
          hints: stored.hints,
          stats: after,
          latest,
          newBest,
        },
      };
      return ops;
    });

    const { step } = box;
    if (step.kind === 'refused') return step.failure;
    if (step.kind === 'watch_more') {
      watchAll = true;
      continue;
    }
    if (step.kind === 'recorded' || step.kind === 'nothing_new') {
      plan = step.plan;
    }
    if (committed && step.kind === 'recorded') {
      const { completing } = step;
      if (completing) {
        await afterCompletion(
          deps,
          puzzle,
          player,
          completing.timeMs,
          completing.hints,
          completing.stats.played
        );
      }
      return succeed({
        results: plan.results,
        found: plan.found,
        foundAtMs: step.foundAtMs,
        completed: completing
          ? await completionOf(
              deps,
              puzzle,
              player,
              completing.timeMs,
              completing.hints,
              completing.newBest,
              completing.stats,
              completing.latest
            )
          : null,
      });
    }

    // Not reported as committed. The stored attempt is the truth: if it holds the terns this
    // batch records or is complete, the write landed (or another request made it) and the
    // answer is a success.
    const stored = await readAttempt(deps, puzzle, player.id);
    if (!stored) {
      return fail(409, 'not_started', 'Start the puzzle before guessing');
    }
    if (
      stored.timeMs !== null ||
      plan.added.every((tern) => hasTern(stored.found, ternKey(tern)))
    ) {
      return succeed(
        await responseFromStored(deps, puzzle, player, stored, plan.results)
      );
    }
  }
  return retryLater();
};

export const getLeaderboard = async (
  deps: Deps,
  input: { player: Player | null; puzzle: PuzzleRef }
): Promise<LeaderboardResponse> => {
  const { player, puzzle } = input;
  const { store } = deps;
  const key = leaderboardKey(puzzle.date);
  const [lowest, totalPlayers] = await Promise.all([
    store.zLowest(key, LEADERBOARD_SIZE),
    store.zCard(key),
  ]);
  const members = lowest.map((entry) => entry.member);
  const [names, avatars, hidden, hints, hideMe] = await Promise.all([
    store.hMGet(namesKey, members),
    readAvatars(deps, members),
    members.length === 0
      ? Promise.resolve([])
      : store.hMGet(hiddenKey, members),
    members.length === 0
      ? Promise.resolve([])
      : store.hMGet(hintsKey(puzzle.date), members),
    player === null
      ? Promise.resolve(undefined)
      : store.hGet(hiddenKey, player.id),
  ]);
  const iAmHidden = hideMe !== undefined;
  // A player who has hidden themselves keeps their row, place and time. Everyone but them is
  // sent the row without their name and avatar.
  const top: LeaderboardEntry[] = lowest.map((entry, index) => {
    const isMe = player !== null && entry.member === player.id;
    const isHidden = hidden[index] !== undefined;
    const nameless = isHidden && !isMe;
    return {
      rank: index + 1,
      username: nameless ? HIDDEN_NAME : (names[index] ?? DELETED_NAME),
      timeMs: scoreTimeMs(entry.score),
      hints: parseNumber(hints[index], 0),
      isMe,
      avatarUrl: nameless ? null : (avatars[index] ?? null),
      hidden: isHidden,
    };
  });

  let me: LeaderboardEntry | null = null;
  if (player) {
    const [score, index, myHints] = await Promise.all([
      store.zScore(key, player.id),
      store.zRank(key, player.id),
      store.hGet(hintsKey(puzzle.date), player.id),
    ]);
    if (score !== undefined && index !== undefined) {
      me = {
        rank: index + 1,
        username: player.name,
        timeMs: scoreTimeMs(score),
        hints: parseNumber(myHints, 0),
        isMe: true,
        avatarUrl: (await readAvatars(deps, [player.id]))[0] ?? null,
        hidden: iAmHidden,
      };
    }
  }
  const standing = await readStanding(deps, puzzle, player?.id ?? null);
  return { top, me, totalPlayers, standing };
};

/** The raw message of a share or challenge request: a string, or null for none. */
export type MessageInput = string | null;

/**
 * The text a player's share comment would have right now, built from current data. Null if the
 * player has not finished the puzzle.
 */
export const currentShareText = async (
  deps: Deps,
  puzzle: PuzzleRef,
  player: Player,
  message: MessageInput
): Promise<string | null> => {
  const stored = await readAttempt(deps, puzzle, player.id);
  if (!stored || stored.timeMs === null) return null;
  const [rank, totalPlayers, standing] = await Promise.all([
    rankOf(deps, puzzle, player),
    deps.store.zCard(leaderboardKey(puzzle.date)),
    readStanding(deps, puzzle, player.id),
  ]);
  return shareCommentText(deps.app, {
    puzzleNumber: puzzle.number,
    timeMs: stored.timeMs,
    hints: stored.hints,
    rank,
    totalPlayers,
    percentile: standing.percentile,
    splits: stored.foundAtMs,
    message,
  });
};

/**
 * Comments the player's result. Only called from the explicit share endpoint. The text is
 * built from current data and posted only if it equals the `preview` the player confirmed;
 * otherwise nothing is posted and the new text comes back as the failure's `detail`. A marker on
 * the attempt is claimed first, so a double tap cannot post twice.
 */
export const shareTime = async (
  deps: Deps,
  input: {
    player: Player | null;
    puzzle: PuzzleRef;
    message: MessageInput;
    preview: string;
    postComment: CommentPoster;
  }
): Promise<Result<{ status: 'ok' }>> => {
  const { player, puzzle, postComment } = input;
  if (!player) return fail(401, 'unauthorized', 'Log in to share your time');

  const stored = await readAttempt(deps, puzzle, player.id);
  if (!stored || stored.timeMs === null) {
    return fail(
      409,
      'not_started',
      'Complete the puzzle before sharing your time'
    );
  }
  if (stored.shared) {
    return fail(409, 'already_shared', 'Your time has already been shared');
  }
  // Reddit only allows these comments as replies to the pinned comment.
  const parentCommentId = await getStickyCommentId(deps.store, puzzle.date);
  if (!parentCommentId) {
    return fail(
      409,
      'share_unavailable',
      'Sharing is not available for this puzzle'
    );
  }

  const text = await currentShareText(deps, puzzle, player, input.message);
  if (text === null) {
    return fail(
      409,
      'not_started',
      'Complete the puzzle before sharing your time'
    );
  }
  if (text !== input.preview) {
    return fail(
      409,
      'share_changed',
      'The comment changed since you looked at it. Check it and try again.',
      text
    );
  }

  const key = attemptKey(puzzle.date, player.id);
  const claimed = await deps.store.hSetIfAbsent(key, 'shared', '1');
  if (!claimed) {
    return fail(409, 'already_shared', 'Your time has already been shared');
  }

  try {
    await postComment({
      text,
      parentCommentId,
    });
  } catch (error) {
    // Release the claim so the player can try again.
    await deps.store.hDel(key, ['shared']);
    logError('share', error, {
      user: player.id,
      puzzle: puzzle.number,
      parent: parentCommentId,
    });
    return fail(
      409,
      'share_unavailable',
      "Reddit didn't accept the comment. Try again later."
    );
  }
  return succeed({ status: 'ok' });
};
