// Checks for the request bodies the Devvit Journeys client posts to /api/telemetry/journey/*.
// The route wiring that forwards them to Devvit is in src/server/routes/telemetry.ts.
import { isRecord } from '../../shared/guards.ts';

/** The longest id, action or detail string accepted. */
const MAX_TEXT_LENGTH = 200;

export type ProgressBody = {
  journeyId: string;
  progress: number;
  action: string | undefined;
  actionDetails: string | undefined;
};
export type InteractionBody = {
  /** Empty when the client has no active journey. */
  journeyId: string;
  action: string;
  actionDetails: string;
};
export type EndBody = {
  journeyId: string;
  complete: boolean;
  game: { win: boolean; score: number } | undefined;
};

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const text = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.length <= MAX_TEXT_LENGTH;

const bad = <T>(error: string): Parsed<T> => ({ ok: false, error });

const optionalText = (value: unknown): string | undefined | null =>
  value === undefined ? undefined : text(value) ? value : null;

export const parseProgress = (body: unknown): Parsed<ProgressBody> => {
  if (!isRecord(body)) return bad('Expected a JSON object body.');
  const { journeyId, progress } = body;
  if (!text(journeyId)) return bad('journeyId is required.');
  if (typeof progress !== 'number' || !(progress >= 0 && progress <= 1)) {
    return bad('progress must be a number between 0 and 1.');
  }
  const action = optionalText(body['action']);
  const actionDetails = optionalText(body['actionDetails']);
  if (action === null) return bad('action must be a non-empty string.');
  if (actionDetails === null) {
    return bad('actionDetails must be a non-empty string.');
  }
  return { ok: true, value: { journeyId, progress, action, actionDetails } };
};

export const parseInteraction = (body: unknown): Parsed<InteractionBody> => {
  if (!isRecord(body)) return bad('Expected a JSON object body.');
  const { journeyId, action } = body;
  if (journeyId !== undefined && typeof journeyId !== 'string') {
    return bad('journeyId must be a string.');
  }
  if (!text(action)) return bad('action is required.');
  const actionDetails = optionalText(body['actionDetails']);
  if (actionDetails === null) {
    return bad('actionDetails must be a non-empty string.');
  }
  return {
    ok: true,
    value: {
      journeyId: text(journeyId) ? journeyId : '',
      action,
      actionDetails: actionDetails ?? '',
    },
  };
};

export const parseEnd = (body: unknown): Parsed<EndBody> => {
  if (!isRecord(body)) return bad('Expected a JSON object body.');
  const { journeyId, complete, game } = body;
  if (!text(journeyId)) return bad('journeyId is required.');
  if (complete !== undefined && typeof complete !== 'boolean') {
    return bad('complete must be a boolean.');
  }
  if (game === undefined) {
    return {
      ok: true,
      value: { journeyId, complete: complete ?? false, game: undefined },
    };
  }
  if (
    !isRecord(game) ||
    typeof game['win'] !== 'boolean' ||
    typeof game['score'] !== 'number' ||
    !Number.isFinite(game['score'])
  ) {
    return bad('game must be { win: boolean, score: number }.');
  }
  return {
    ok: true,
    value: {
      journeyId,
      complete: complete ?? false,
      game: { win: game['win'], score: game['score'] },
    },
  };
};
