// Remembers on this device that the player has finished the walkthrough or chosen to play without
// it, so the ready screen stops putting it first.

export const WALKTHROUGH_DONE_KEY = 'tern.walkthroughDone';

/** True if the walkthrough is done with; false if not or if storage is unavailable. */
export const readWalkthroughDone = (): boolean => {
  try {
    return localStorage.getItem(WALKTHROUGH_DONE_KEY) === '1';
  } catch {
    return false;
  }
};

/** Remembers that the walkthrough is done with; does nothing if storage is unavailable. */
export const markWalkthroughDone = (): void => {
  try {
    localStorage.setItem(WALKTHROUGH_DONE_KEY, '1');
  } catch {
    // Without storage the ready screen offers the walkthrough first again on the next visit.
  }
};
