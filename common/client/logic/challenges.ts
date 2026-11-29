// Wording and validation for challenges: the lines on the results screen, the incoming-challenge
// line on the ready screen and the checks on the challenge dialog's username.
import type { ChallengeInfo, IncomingChallenge } from '../../shared/api.ts';
import {
  challengeOutcome,
  formatTime,
  normalizeUsername,
} from '../../shared/format.ts';

/** One line about a challenge the player sent, for example "u/friend: you won, 1:23.4 vs 1:40.0". */
export const outgoingLine = (
  challenge: ChallengeInfo,
  myTimeMs: number
): string => {
  const who = `u/${challenge.username}`;
  if (challenge.result === 'pending') return `${who}: waiting`;
  const mine = formatTime(myTimeMs);
  const theirs =
    challenge.theirTimeMs === null ? null : formatTime(challenge.theirTimeMs);
  if (challenge.result === 'tied') return `${who}: tied at ${mine}`;
  const verb = challenge.result === 'won' ? 'you won' : 'you lost';
  return theirs === null
    ? `${who}: ${verb}`
    : `${who}: ${verb}, ${mine} vs ${theirs}`;
};

/**
 * A short summary of the challenges the player sent: the one line for a single challenge,
 * otherwise a count with the outcomes ("3 challenges: 1 won, 1 waiting"). Null for none.
 */
export const outgoingSummary = (
  challenges: readonly ChallengeInfo[],
  myTimeMs: number
): string | null => {
  const [only] = challenges;
  if (only === undefined) return null;
  if (challenges.length === 1) return outgoingLine(only, myTimeMs);
  const count = (result: ChallengeInfo['result']): number =>
    challenges.filter((challenge) => challenge.result === result).length;
  const parts: string[] = [];
  const add = (n: number, word: string) => {
    if (n > 0) parts.push(`${n} ${word}`);
  };
  add(count('won'), 'won');
  add(count('lost'), 'lost');
  add(count('tied'), 'tied');
  add(count('pending'), 'waiting');
  return `${challenges.length} challenges: ${parts.join(', ')}`;
};

/** The challengers, fastest first (the one to beat comes first). */
export const fastestFirst = (
  incoming: readonly IncomingChallenge[]
): IncomingChallenge[] => [...incoming].sort((a, b) => a.timeMs - b.timeMs);

/**
 * The line for the ready screen: "u/quickfox challenged you: beat 0:38.4", with "(and 2 more)"
 * when several players challenged the viewer. Null for none.
 */
export const incomingReadyLine = (
  incoming: readonly IncomingChallenge[]
): string | null => {
  const [first] = fastestFirst(incoming);
  if (first === undefined) return null;
  const more = incoming.length > 1 ? ` (and ${incoming.length - 1} more)` : '';
  return `u/${first.username} challenged you: beat ${formatTime(first.timeMs)}${more}`;
};

/** A time gap of `tenths` tenths of a second: "3.2 s", or "1:05.0" from a minute up. */
const formatGap = (tenths: number): string =>
  tenths < 600
    ? `${Math.floor(tenths / 10)}.${tenths % 10} s`
    : formatTime(tenths * 100);

const tenthsOf = (ms: number): number => Math.floor(Math.max(0, ms) / 100);

export type IncomingResult = {
  /** True when the viewer was faster than the challenger at the displayed tenth of a second. */
  beat: boolean;
  line: string;
};

/**
 * How the viewer did against one challenger: "You beat u/quickfox by 3.2 s", "u/quickfox's
 * 0:38.4 stands" or "You tied u/quickfox at 0:38.4".
 */
export const incomingResult = (
  challenge: IncomingChallenge,
  myTimeMs: number
): IncomingResult => {
  const who = `u/${challenge.username}`;
  const theirs = formatTime(challenge.timeMs);
  const outcome = challengeOutcome(challenge.timeMs, myTimeMs);
  if (outcome === 'lost') {
    const gap = tenthsOf(challenge.timeMs) - tenthsOf(myTimeMs);
    return { beat: true, line: `You beat ${who} by ${formatGap(gap)}` };
  }
  if (outcome === 'tied') {
    return { beat: false, line: `You tied ${who} at ${theirs}` };
  }
  return { beat: false, line: `${who}'s ${theirs} stands` };
};

/**
 * The headline for the results card: the single line for one challenger, otherwise how many the
 * viewer beat ("You beat 2 of 3 challengers"). Null for none.
 */
export const incomingSummary = (
  incoming: readonly IncomingChallenge[],
  myTimeMs: number
): string | null => {
  const [first] = fastestFirst(incoming);
  if (first === undefined) return null;
  if (incoming.length === 1) return incomingResult(first, myTimeMs).line;
  const beaten = incoming.filter(
    (challenge) => incomingResult(challenge, myTimeMs).beat
  ).length;
  return beaten === incoming.length
    ? `You beat all ${beaten} challengers`
    : `You beat ${beaten} of ${incoming.length} challengers`;
};

export type NameCheck =
  | { status: 'empty' }
  | { status: 'ok'; name: string }
  | { status: 'invalid' | 'self' | 'repeat'; message: string };

const sameName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();

/**
 * Checks the username typed in the challenge dialog: `name`, `u/name` and `/u/name` are accepted,
 * and the player's own name and a user already challenged on this puzzle are refused (names
 * compare without regard to case).
 */
export const checkChallengeName = (
  raw: string,
  me: string,
  already: readonly string[]
): NameCheck => {
  if (raw.trim() === '') return { status: 'empty' };
  const name = normalizeUsername(raw);
  if (name === null) {
    return {
      status: 'invalid',
      message: 'Reddit usernames are 3 to 20 letters, numbers, _ or -',
    };
  }
  if (sameName(name, me)) {
    return { status: 'self', message: 'That is you. Challenge someone else.' };
  }
  if (already.some((other) => sameName(other, name))) {
    return {
      status: 'repeat',
      message: `You already challenged u/${name} on this puzzle`,
    };
  }
  return { status: 'ok', name };
};
