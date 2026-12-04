// Fills the in-memory store with puzzles and players by driving the real game functions with a
// controllable clock, so the data has the same shape as production data.
import { TERNS_PER_BOARD, findTerns } from '../../common/shared/cards.ts';
import {
  PUZZLE_DAY_START_HOUR_UTC,
  generateBoard,
  puzzleDateAt,
  utcDateString,
} from '../../common/shared/puzzle.ts';
import {
  readAttempt,
  startAttempt,
  submitGuess,
} from '../../common/server/core/game.ts';
import { sendChallenge } from '../../common/server/core/social.ts';
import { challengeCommentText } from '../../common/shared/format.ts';
import { ensureDailyPost } from '../../common/server/core/puzzles.ts';
import type { PostCreator } from '../../common/server/core/puzzles.ts';
import type {
  Deps,
  Player,
  PuzzleRef,
} from '../../common/server/core/types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** How many earlier puzzles are seeded; the default player finishes each, giving a streak of this length. */
const EARLIER_DAYS = 3;

/** Fake players and their times, fastest first. */
const FAKE_PLAYERS: { name: string; seconds: number }[] = [
  { name: 'quickfox', seconds: 38.4 },
  { name: 'tern_fan', seconds: 52.1 },
  { name: 'pattern_pete', seconds: 61.7 },
  { name: 'marsh_hawk', seconds: 74.9 },
  { name: 'cardshark', seconds: 88.2 },
  { name: 'seabird', seconds: 97.5 },
  { name: 'nightowl', seconds: 112.8 },
  { name: 'puzzlemum', seconds: 131.3 },
  { name: 'slowburn', seconds: 158.6 },
  { name: 'coffee_first', seconds: 187.0 },
  { name: 'lunchbreak', seconds: 224.4 },
  { name: 'zen_solver', seconds: 301.9 },
];

export const playerNamed = (name: string): Player => ({
  id: `t2_${name}`,
  name,
});

export type LocalPuzzle = PuzzleRef & { postId: string };

export type Clock = {
  /** When set, the time the game functions see; otherwise the real time. */
  override: number | null;
};

export type SeedResult = {
  /** Every seeded puzzle by date. */
  puzzles: Map<string, LocalPuzzle>;
  today: string;
};

const postIdFor = (date: string): string => `t3_local_${date}`;

/** Posts get a pinned comment, except those whose date is in `withoutComment`. */
const postCreatorWithout = (withoutComment: Set<string>): PostCreator => ({
  createPost: (post) => Promise.resolve(postIdFor(post.date)),
  addPinnedComment: (postId) =>
    Promise.resolve(
      withoutComment.has(postId) ? undefined : postId.replace('t3_', 't1_')
    ),
});

/**
 * When, as fractions of the whole time, each of six terns is found. The gaps between terns vary
 * with the player's name (so players differ) and the last is always 1.
 */
const splitFractions = (name: string): number[] => {
  const seed = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const gaps = Array.from(
    { length: TERNS_PER_BOARD },
    (_, i) => 1 + ((seed + i * 3) % 5) * 0.3
  );
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  let elapsed = 0;
  return gaps.map((gap) => {
    elapsed += gap;
    return elapsed / total;
  });
};

/**
 * Starts an attempt at `startAt` and finds the six terns one at a time, the last `durationMs`
 * after the start, reporting each as the client's stopwatch would.
 */
const playThrough = async (
  deps: Deps,
  clock: Clock,
  player: Player,
  puzzle: PuzzleRef,
  startAt: number,
  durationMs: number
): Promise<void> => {
  clock.override = startAt;
  await startAttempt(deps, { player, puzzle });
  const terns = findTerns(generateBoard(deps.app, puzzle.date));
  const fractions = splitFractions(player.name);
  let completed = false;
  for (const [index, tern] of terns.entries()) {
    const atMs = Math.round(durationMs * (fractions[index] ?? 1));
    clock.override = startAt + atMs;
    const result = await submitGuess(deps, {
      player,
      puzzle,
      terns: [tern],
      atMs: [atMs],
    });
    if (!result.ok) {
      throw new Error(`Seeding ${player.name} failed: ${result.message}`);
    }
    completed = result.value.completed !== null;
  }
  if (!completed) throw new Error(`Seeding ${player.name} did not complete`);
};

/** The fastest fake player calls out the default player, so an incoming challenge shows on the Ready screen. */
const seedChallenge = async (
  deps: Deps,
  puzzle: LocalPuzzle,
  challenger: Player,
  friend: string
): Promise<void> => {
  const stored = await readAttempt(deps, puzzle, challenger.id);
  if (stored?.timeMs == null) throw new Error('The challenger did not finish');
  const message = 'Bet you cannot beat this.';
  const result = await sendChallenge(deps, {
    player: challenger,
    puzzle,
    postId: puzzle.postId,
    username: friend,
    message,
    preview: challengeCommentText(deps.app, {
      friend,
      puzzleNumber: puzzle.number,
      timeMs: stored.timeMs,
      message,
    }),
    confirmed: true,
    postTopLevelComment: () => Promise.resolve('t1_local_seed_challenge'),
  });
  if (!result.ok)
    throw new Error(`Seeding the challenge failed: ${result.message}`);
};

/**
 * Posts the puzzles for the last few puzzle days, ending today, fills their leaderboards with
 * fake players and gives the default player a streak through the earlier days. The oldest
 * puzzle has no pinned comment, so sharing is unavailable on it.
 */
export const seedLocalData = async (
  deps: Deps,
  clock: Clock,
  defaultUser: string
): Promise<SeedResult> => {
  const today = puzzleDateAt(Date.now());
  const todayStart = Date.parse(`${today}T00:00:00Z`);
  const puzzles = new Map<string, LocalPuzzle>();
  const you = playerNamed(defaultUser);
  const oldest = utcDateString(todayStart - EARLIER_DAYS * DAY_MS);
  const postCreator = postCreatorWithout(new Set([postIdFor(oldest)]));

  for (let offset = -EARLIER_DAYS; offset <= 0; offset += 1) {
    const dayStart = todayStart + offset * DAY_MS;
    const opening = dayStart + PUZZLE_DAY_START_HOUR_UTC * HOUR_MS;
    clock.override = opening;
    const posted = await ensureDailyPost(deps, postCreator);
    if (posted.status !== 'created') {
      throw new Error(`Could not create the puzzle for ${posted.date}`);
    }
    const puzzle: LocalPuzzle = {
      date: posted.date,
      number: posted.number,
      postId: posted.postId,
    };
    puzzles.set(puzzle.date, puzzle);

    // Today gets the full field; earlier days a smaller, slightly different one.
    const field = offset === 0 ? FAKE_PLAYERS : FAKE_PLAYERS.slice(2, 8);
    for (const [index, fake] of field.entries()) {
      const skew = 1 + (offset === 0 ? 0 : (index % 3) * 0.07);
      await playThrough(
        deps,
        clock,
        playerNamed(fake.name),
        puzzle,
        opening + (index + 1) * MINUTE_MS,
        Math.round(fake.seconds * skew * 1000)
      );
    }
    if (offset === 0) {
      clock.override = opening + 20 * MINUTE_MS;
      const challenger = FAKE_PLAYERS[0];
      if (!challenger) throw new Error('No fake players');
      await seedChallenge(
        deps,
        puzzle,
        playerNamed(challenger.name),
        defaultUser
      );
    }
    if (offset < 0) {
      await playThrough(
        deps,
        clock,
        you,
        puzzle,
        opening + 30 * MINUTE_MS,
        (70 + 9 * offset) * 1000
      );
    }
  }
  clock.override = null;
  return { puzzles, today };
};
