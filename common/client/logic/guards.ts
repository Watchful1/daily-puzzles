// Runtime checks for everything the server sends, so a malformed response becomes an error
// instead of a crash further in.
import type {
  AdminResponse,
  ChallengeResponse,
  CollectionResponse,
  CollectionResultsResponse,
  ErrorCode,
  ErrorResponse,
  GuessResponse,
  HiddenResponse,
  HintResponse,
  GuessResult,
  InitResponse,
  JoinResponse,
  LeaderboardResponse,
  ShareResponse,
  SoundResponse,
  StartResponse,
  TernIds,
  TimerResponse,
} from '../../shared/api.ts';
import { ERROR_CODES } from '../../shared/api.ts';
import { BOARD_SIZE, TERNS_PER_BOARD } from '../../shared/cards.ts';
import { HISTOGRAM_MAX_BUCKETS } from '../../shared/constants.ts';
import {
  isCardId,
  isRecord,
  isTernIds,
  isTernList,
} from '../../shared/guards.ts';
import { HINTS_PER_TERN } from '../../shared/hints.ts';

export type Guard<T> = (value: unknown) => value is T;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isCount = (value: unknown): value is number =>
  isNumber(value) && Number.isInteger(value) && value >= 0;

/** A whole percentage from 0 to 100, or null while there are too few finishers. */
const isPercentile = (value: unknown): boolean =>
  value === null || (isCount(value) && value <= 100);

/** A snoovatar URL, or null when the player has none. */
const isAvatarUrl = (value: unknown): boolean =>
  value === null || typeof value === 'string';

const isChallengeInfo = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value['username'] === 'string' &&
  isAvatarUrl(value['avatarUrl']) &&
  (value['result'] === 'pending' ||
    value['result'] === 'won' ||
    value['result'] === 'lost' ||
    value['result'] === 'tied') &&
  (value['theirTimeMs'] === null || isNumber(value['theirTimeMs']));

const isChallengeList = (value: unknown): boolean =>
  Array.isArray(value) && value.every(isChallengeInfo);

const isIncomingChallenge = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value['username'] === 'string' &&
  isAvatarUrl(value['avatarUrl']) &&
  isNumber(value['timeMs']);

/** Equal buckets: a positive width, a start of zero or more, one to ten counts. */
export const isHistogram = (value: unknown): boolean =>
  isRecord(value) &&
  isNumber(value['bucketMs']) &&
  value['bucketMs'] > 0 &&
  isNumber(value['startMs']) &&
  value['startMs'] >= 0 &&
  Array.isArray(value['counts']) &&
  value['counts'].length >= 1 &&
  value['counts'].length <= HISTOGRAM_MAX_BUCKETS &&
  value['counts'].every(isCount) &&
  (value['mine'] === null ||
    (isCount(value['mine']) && value['mine'] < value['counts'].length));

export const isStanding = (value: unknown): boolean =>
  isRecord(value) &&
  isPercentile(value['percentile']) &&
  (value['histogram'] === null || isHistogram(value['histogram']));

/** Twelve distinct card ids. */
export const isBoard = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length === BOARD_SIZE &&
  value.every(isCardId) &&
  new Set(value).size === BOARD_SIZE;

/** At most six terns, each of three distinct cards. */
export const isFoundList = (value: unknown): value is TernIds[] =>
  isTernList(value) && value.length <= TERNS_PER_BOARD;

/** One split time per found tern: a non-negative number, or null where it is unknown. */
export const isSplitList = (
  value: unknown,
  length: number
): value is (number | null)[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((split) => split === null || (isNumber(split) && split >= 0));

/** True when `found` and `foundAtMs` of a response are a valid list and its split times. */
const hasFoundAndSplits = (value: Record<string, unknown>): boolean =>
  isFoundList(value['found']) &&
  isSplitList(value['foundAtMs'], value['found'].length);

/** A hint: a tern with its first one or two items marked. */
const isHint = (value: unknown): boolean =>
  isRecord(value) &&
  isTernIds(value['tern']) &&
  isCount(value['shown']) &&
  value['shown'] >= 1 &&
  value['shown'] <= HINTS_PER_TERN;

/** True when `hints` and `hint` of a response are a count and a hint or null. */
const hasHints = (value: Record<string, unknown>): boolean =>
  isCount(value['hints']) && (value['hint'] === null || isHint(value['hint']));

export const isHintResponse: Guard<HintResponse> = (
  value
): value is HintResponse => isRecord(value) && hasHints(value);

export const isStats = (value: unknown): boolean =>
  isRecord(value) &&
  isNumber(value['currentStreak']) &&
  isNumber(value['bestStreak']) &&
  (value['bestTimeMs'] === null || isNumber(value['bestTimeMs'])) &&
  isNumber(value['played']);

const isPuzzle = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value['date'] === 'string' &&
  isNumber(value['number']) &&
  typeof value['isCurrent'] === 'boolean';

const isEntry = (value: unknown): boolean =>
  isRecord(value) &&
  isNumber(value['rank']) &&
  typeof value['username'] === 'string' &&
  isAvatarUrl(value['avatarUrl']) &&
  isNumber(value['timeMs']) &&
  isCount(value['hints']) &&
  typeof value['isMe'] === 'boolean' &&
  typeof value['hidden'] === 'boolean';

const isAttempt = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  switch (value['status']) {
    case 'not_started':
      return true;
    case 'in_progress':
      return (
        isBoard(value['board']) &&
        hasFoundAndSplits(value) &&
        isNumber(value['startedAt']) &&
        isNumber(value['serverNow']) &&
        hasHints(value)
      );
    case 'completed':
      return (
        isBoard(value['board']) &&
        hasFoundAndSplits(value) &&
        isNumber(value['timeMs']) &&
        isCount(value['hints']) &&
        isNumber(value['rank']) &&
        isPercentile(value['percentile']) &&
        typeof value['newBest'] === 'boolean' &&
        typeof value['shared'] === 'boolean'
      );
    default:
      return false;
  }
};

export const isInitResponse: Guard<InitResponse> = (
  value
): value is InitResponse =>
  isRecord(value) &&
  isPuzzle(value['puzzle']) &&
  (typeof value['username'] === 'string' || value['username'] === null) &&
  isAttempt(value['attempt']) &&
  (value['stats'] === null || isStats(value['stats'])) &&
  isNumber(value['totalPlayers']) &&
  typeof value['shareAvailable'] === 'boolean' &&
  isNumber(value['serverNow']) &&
  isNumber(value['nextPuzzleAt']) &&
  typeof value['joined'] === 'boolean' &&
  isChallengeList(value['challenges']) &&
  isCount(value['challengesLeft']) &&
  Array.isArray(value['challengedBy']) &&
  value['challengedBy'].every(isIncomingChallenge) &&
  (value['muted'] === null || typeof value['muted'] === 'boolean') &&
  (value['timerHidden'] === null ||
    typeof value['timerHidden'] === 'boolean') &&
  typeof value['admin'] === 'boolean';

export const isStartResponse: Guard<StartResponse> = (
  value
): value is StartResponse =>
  isRecord(value) &&
  isBoard(value['board']) &&
  hasFoundAndSplits(value) &&
  isNumber(value['startedAt']) &&
  isNumber(value['serverNow']) &&
  hasHints(value);

const isGuessResult = (value: unknown): value is GuessResult =>
  value === 'found' || value === 'already_found' || value === 'not_a_tern';

export const isGuessResponse: Guard<GuessResponse> = (
  value
): value is GuessResponse =>
  isRecord(value) &&
  Array.isArray(value['results']) &&
  value['results'].length >= 1 &&
  value['results'].length <= TERNS_PER_BOARD &&
  value['results'].every(isGuessResult) &&
  hasFoundAndSplits(value) &&
  (value['completed'] === null ||
    (isRecord(value['completed']) &&
      isNumber(value['completed']['timeMs']) &&
      isCount(value['completed']['hints']) &&
      isNumber(value['completed']['rank']) &&
      isNumber(value['completed']['totalPlayers']) &&
      isPercentile(value['completed']['percentile']) &&
      typeof value['completed']['newBest'] === 'boolean' &&
      isStats(value['completed']['stats'])));

export const isLeaderboardResponse: Guard<LeaderboardResponse> = (
  value
): value is LeaderboardResponse =>
  isRecord(value) &&
  Array.isArray(value['top']) &&
  value['top'].every(isEntry) &&
  (value['me'] === null || isEntry(value['me'])) &&
  isNumber(value['totalPlayers']) &&
  isStanding(value['standing']);

export const isShareResponse: Guard<ShareResponse> = (
  value
): value is ShareResponse => isRecord(value) && value['status'] === 'ok';

export const isJoinResponse: Guard<JoinResponse> = (
  value
): value is JoinResponse => isRecord(value) && value['status'] === 'ok';

export const isSoundResponse: Guard<SoundResponse> = (
  value
): value is SoundResponse => isRecord(value) && value['status'] === 'ok';

export const isTimerResponse: Guard<TimerResponse> = (
  value
): value is TimerResponse => isRecord(value) && value['status'] === 'ok';

export const isHiddenResponse: Guard<HiddenResponse> = (
  value
): value is HiddenResponse =>
  isRecord(value) &&
  value['status'] === 'ok' &&
  typeof value['hidden'] === 'boolean';

export const isAdminResponse: Guard<AdminResponse> = (
  value
): value is AdminResponse => isRecord(value) && value['status'] === 'ok';

const isCollectionPuzzle = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value['date'] === 'string' &&
  isNumber(value['number']) &&
  (value['postId'] === null || typeof value['postId'] === 'string') &&
  typeof value['finished'] === 'boolean';

const isCollectionResult = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value['date'] === 'string' &&
  isNumber(value['timeMs']) &&
  isCount(value['hints']) &&
  hasFoundAndSplits(value);

export const isCollectionResultsResponse: Guard<CollectionResultsResponse> = (
  value
): value is CollectionResultsResponse =>
  isRecord(value) &&
  Array.isArray(value['results']) &&
  value['results'].every(isCollectionResult);

export const isCollectionResponse: Guard<CollectionResponse> = (
  value
): value is CollectionResponse =>
  isRecord(value) &&
  Array.isArray(value['puzzles']) &&
  value['puzzles'].every(isCollectionPuzzle);

export const isChallengeResponse: Guard<ChallengeResponse> = (
  value
): value is ChallengeResponse =>
  isRecord(value) &&
  value['status'] === 'ok' &&
  isChallengeList(value['challenges']) &&
  isCount(value['challengesLeft']);

export const isErrorCode = (value: unknown): value is ErrorCode =>
  ERROR_CODES.some((code) => code === value);

export const isErrorResponse: Guard<ErrorResponse> = (
  value
): value is ErrorResponse =>
  isRecord(value) &&
  value['status'] === 'error' &&
  isErrorCode(value['code']) &&
  typeof value['message'] === 'string';
