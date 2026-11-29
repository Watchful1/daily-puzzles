// The only module that imports the Devvit client effects.
import { showLoginPrompt } from '@devvit/web/client';

/**
 * Opens Reddit's log in or sign up prompt. Reddit reloads the page once the player is in, so
 * anything worth keeping must already be stored. Outside Reddit (local development) nothing shows.
 */
export const promptLogin = (): void => {
  try {
    showLoginPrompt();
  } catch (error) {
    console.warn('The login prompt could not be opened.', error);
  }
};
