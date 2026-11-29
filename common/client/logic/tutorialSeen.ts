// Remembers on this device that the tutorial has been shown, so it opens by itself only once.

export const TUTORIAL_SEEN_KEY = 'tern.tutorialSeen';

/** True if the tutorial has been shown before; false if not or if storage is unavailable. */
export const readTutorialSeen = (): boolean => {
  try {
    return localStorage.getItem(TUTORIAL_SEEN_KEY) === '1';
  } catch {
    return false;
  }
};

/** Remembers that the tutorial was shown; does nothing if storage is unavailable. */
export const markTutorialSeen = (): void => {
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
  } catch {
    // Without storage the tutorial opens again on the next visit.
  }
};
