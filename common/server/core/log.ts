// The server's log lines. Every line has the same shape so that a report from a player can be
// traced: `[event] key=value key=value`, with the event name first and one line per event.
// Players are named by user id (`user`) and username (`name`), puzzles by number (`puzzle`).

export type LogValue = string | number | boolean | null | undefined;
export type LogFields = Record<string, LogValue>;

const PLAIN = /^[\w.,:/@+-]*$/;

/** A value as it is written: bare when it is only letters, digits and a few signs, otherwise as a JSON string. */
const written = (value: string | number | boolean): string => {
  const text = String(value);
  return PLAIN.test(text) && text !== '' ? text : JSON.stringify(text);
};

/** The line for an event. Fields that are null or undefined are left out. */
export const logLine = (event: string, fields: LogFields = {}): string =>
  [
    `[${event}]`,
    ...Object.entries(fields).flatMap(([key, value]) =>
      value === null || value === undefined ? [] : [`${key}=${written(value)}`]
    ),
  ].join(' ');

/** The text of something thrown, cut to a length that fits a log line. */
export const errorText = (error: unknown): string =>
  (error instanceof Error ? `${error.name}: ${error.message}` : String(error))
    .replace(/\s+/g, ' ')
    .slice(0, 500);

/** Logs something that happened. */
export const logEvent = (event: string, fields: LogFields = {}): void => {
  console.log(logLine(event, fields));
};

/** Logs something that went wrong; `error` is what was thrown, when something was. */
export const logError = (
  event: string,
  error: unknown,
  fields: LogFields = {}
): void => {
  console.error(
    logLine(event, {
      ...fields,
      error: error === undefined ? undefined : errorText(error),
    })
  );
};
