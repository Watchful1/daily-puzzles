// The only module that imports the Devvit Journeys client. It runs the calls the pure journey
// map (logic/journey.ts) asks for, one after another so they reach the server in order. Every
// call is wrapped: a thrown error or rejected promise is swallowed (the first is logged), so
// telemetry can never break the game. An app that Reddit has not yet approved for Journeys gets
// "denied" receipts; the first one switches telemetry off for the rest of the page load.
import { telemetry } from '@devvit/analytics/client/reddit';
import { initialJourneyState, nextJourney } from './logic/journey.ts';
import type {
  JourneyCall,
  JourneyEvent,
  JourneyState,
} from './logic/journey.ts';

/** Receipt statuses after which sending more events is pointless. */
const STOP_STATUSES: readonly string[] = [
  'JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED',
  'JOURNEY_RECEIPT_DENIED_DISABLED',
  'JOURNEY_RECEIPT_DENIED_PLAYTEST',
];

let queue: Promise<void> = Promise.resolve();
let stopped = false;
let logged = false;
let readySent = false;
let journey: JourneyState | null = null;

const logOnce = (what: string, detail: unknown): void => {
  if (logged) return;
  logged = true;
  console.warn(
    `Journeys telemetry ${what}; it will not be reported again.`,
    detail
  );
};

/** Looks at a call's receipt and stops further events if the app is not accepted. */
const checkReceipt = (response: {
  receipt: { status: string; message: string };
}): void => {
  const { status, message } = response.receipt;
  if (STOP_STATUSES.includes(status)) {
    stopped = true;
    logOnce('is not accepted for this app', message);
  }
};

const send = async (call: JourneyCall): Promise<void> => {
  switch (call.kind) {
    case 'start':
      checkReceipt(await telemetry.startJourney());
      return;
    case 'progress':
      checkReceipt(
        await telemetry.progress({
          progress: call.progress,
          action: call.action,
        })
      );
      return;
    case 'interaction':
      checkReceipt(await telemetry.interaction({ action: call.action }));
      return;
    case 'end':
      checkReceipt(
        await telemetry.endJourney({
          complete: call.complete,
          game: { win: call.win, score: call.score },
        })
      );
      return;
  }
};

/** Runs `task` after the earlier ones, swallowing any failure. */
const enqueue = (task: () => Promise<void>): void => {
  queue = queue.then(async () => {
    if (stopped) return;
    try {
      await task();
    } catch (error) {
      logOnce('failed', error);
    }
  });
};

/** Tells Reddit the game is loaded and interactive. Sent once per page load. */
export const reportAppReady = (): void => {
  if (readySent) return;
  readySent = true;
  enqueue(async () => {
    checkReceipt(await telemetry.appReady());
  });
};

/** Feeds a game event to the journey map and sends the calls it produces. */
export const reportJourneyEvent = (event: JourneyEvent): void => {
  try {
    journey ??= initialJourneyState(
      telemetry.getActiveJourneyId() !== undefined
    );
    const step = nextJourney(journey, event);
    journey = step.state;
    for (const call of step.calls) enqueue(() => send(call));
  } catch (error) {
    logOnce('failed', error);
  }
};
