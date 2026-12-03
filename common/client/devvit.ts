// The only module that imports the Devvit client effects.
import { navigateToPost, showLoginPrompt } from '@devvit/web/client';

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

const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');

/** Leaves this post for another Reddit post. Outside Reddit (local development) nothing opens. */
export const openPost = (postId: string): void => {
  if (!isPostId(postId)) return;
  try {
    navigateToPost(postId);
  } catch (error) {
    console.warn('The post could not be opened.', error);
  }
};
