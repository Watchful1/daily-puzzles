// The server half of Devvit Journeys: the routes the telemetry client in @devvit/analytics posts
// to (under /api/telemetry), forwarded to Devvit's telemetry service. This is the only module
// that imports the analytics server package. Every route answers with a receipt and never lets
// an error escape, so telemetry cannot break a request.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';
import {
  parseEnd,
  parseInteraction,
  parseProgress,
} from '../core/telemetryParse.ts';
import type { Parsed } from '../core/telemetryParse.ts';
import { logError } from '../core/log.ts';

/** The receipt the SDK uses when the outcome is unknown. */
const UNKNOWN_RECEIPT = {
  status: 'JOURNEY_RECEIPT_UNSPECIFIED',
  message: 'Unknown: Telemetry recording status could not be confirmed.',
} as const;

const INVALID_RECEIPT = {
  status: 'JOURNEY_RECEIPT_INVALID',
  message: 'Invalid: Event payload was not recorded.',
} as const;

/** Reads the body, runs `send` on it, and turns any failure into an error body with a receipt. */
const handle = async <T>(
  c: Context,
  parse: (body: unknown) => Parsed<T>,
  send: (value: T) => Promise<object>
): Promise<Response> => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = parse(body);
    if (!parsed.ok) {
      return c.json({ error: parsed.error, receipt: INVALID_RECEIPT }, 400);
    }
    return c.json(await send(parsed.value));
  } catch (error) {
    logError('telemetry', error, { path: c.req.path });
    return c.json(
      { error: 'Internal server error', receipt: UNKNOWN_RECEIPT },
      500
    );
  }
};

const noBody = (): Parsed<null> => ({ ok: true, value: null });

/** The telemetry routes, to be mounted under /api/telemetry. */
export const createTelemetryRoutes = (): Hono => {
  const telemetryRoutes = new Hono();

  telemetryRoutes.post('/journey/start', (c) =>
    handle(c, noBody, async () => {
      const started = await telemetry.startJourney();
      if (started.journeyId === '') throw new Error('No journey id was issued');
      return started;
    })
  );

  telemetryRoutes.post('/journey/progress', (c) =>
    handle(c, parseProgress, (body) =>
      telemetry.journeyProgress({
        journeyId: body.journeyId,
        progress: body.progress,
        action: body.action,
        actionDetails: body.actionDetails,
      })
    )
  );

  telemetryRoutes.post('/journey/interaction', (c) =>
    handle(c, parseInteraction, (body) => telemetry.journeyInteraction(body))
  );

  telemetryRoutes.post('/journey/end', (c) =>
    handle(c, parseEnd, (body) =>
      telemetry.endJourney({
        journeyId: body.journeyId,
        complete: body.complete,
        game: body.game,
      })
    )
  );

  telemetryRoutes.post('/journey/app-ready', (c) =>
    handle(c, noBody, () => telemetry.appReady())
  );
  return telemetryRoutes;
};
