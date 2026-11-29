/**
 * Runs work that must never fail the request it follows (setting flair, replying to a
 * comment). A failure is logged and swallowed.
 */
export const bestEffort = async (
  what: string,
  action: () => Promise<void>
): Promise<void> => {
  try {
    await action();
  } catch (error) {
    console.error(`${what} failed: ${error}`);
  }
};
