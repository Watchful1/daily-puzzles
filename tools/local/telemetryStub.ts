// Stands in for @devvit/analytics/client/reddit in local play, where Reddit's telemetry service
// does not exist: every call is answered with a "recorded" receipt and printed to the browser
// console. The local Vite server aliases the package to this file.
type Receipt = { status: string; message: string };
type EventResponse = { receipt: Receipt };

const receipt: Receipt = {
  status: 'JOURNEY_RECEIPT_VALID',
  message: 'local stub',
};

let journeyId: string | undefined;
let counter = 0;

const record = (what: string, detail?: unknown): Promise<EventResponse> => {
  console.info(`[journey] ${what}`, detail ?? '');
  return Promise.resolve({ receipt });
};

export const telemetry = {
  getActiveJourneyId: (): string | undefined => journeyId,
  startJourney: async (): Promise<EventResponse & { journeyId: string }> => {
    if (journeyId === undefined) {
      counter += 1;
      journeyId = `local-journey-${counter}`;
      await record('Journey.Start', journeyId);
    }
    return { journeyId, receipt };
  },
  progress: (input: { progress: number; action?: string }) =>
    record('Journey.Progress', input),
  interaction: (input: { action: string }) =>
    record('Journey.Interaction', input),
  endJourney: (input?: { complete?: boolean; game?: unknown }) => {
    journeyId = undefined;
    return record('Journey.End', input);
  },
  appReady: () => record('App.Ready'),
};
