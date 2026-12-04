// The parts of the server that talk to Reddit. Core game logic never imports this file.
import { context, reddit } from '@devvit/web/server';
import { isT1, isT2, isT3 } from '@devvit/web/shared';
import type { AppInfo } from '../shared/apps.ts';
import type { PostCreator } from './core/puzzles.ts';
import type { AppActions, UserActions } from './core/redditActions.ts';
import { logError } from './core/log.ts';
import type { Player } from './core/types.ts';
import { playedFlairText } from '../shared/format.ts';

const PINNED_COMMENT_TEXT = 'Share your times as replies to this comment.';

/**
 * The signed-in player, or null for logged-out visitors. Throws if the request has a user id
 * but no username can be found, so that a signed-in player is never treated as logged out.
 */
export const getPlayer = async (): Promise<Player | null> => {
  const { userId, username } = context;
  if (!userId) return null;
  if (username) return { id: userId, name: username };
  const name = await reddit.getCurrentUsername();
  if (!name) throw new Error(`No username found for user ${userId}`);
  return { id: userId, name };
};

export const redditPostCreator: PostCreator = {
  createPost: async (post) => {
    const created = await reddit.submitCustomPost({
      title: post.title,
      postData: { date: post.date, number: post.number },
      textFallback: { text: post.fallbackText },
    });
    return created.id;
  },
  addPinnedComment: async (postId) => {
    if (!isT3(postId)) return undefined;
    let comment: Awaited<ReturnType<typeof reddit.submitComment>>;
    try {
      comment = await reddit.submitComment({
        id: postId,
        text: PINNED_COMMENT_TEXT,
      });
    } catch (error) {
      logError('pinned_comment', error, { post: postId, what: 'add' });
      return undefined;
    }
    // Replies to the comment still work if pinning fails, so the id is kept either way.
    try {
      await comment.distinguish(true);
    } catch (error) {
      logError('pinned_comment', error, { post: postId, what: 'pin' });
    }
    return comment.id;
  },
};

/**
 * What the app does as itself. The flair calls need the app account to be a moderator of the
 * subreddit with the flair permission, and user flair enabled on the subreddit.
 */
export const createAppActions = (app: AppInfo): AppActions => ({
  setPlayedFlair: async (username, played) => {
    const subredditName = context.subredditName;
    if (played <= 0) {
      await reddit.removeUserFlair(subredditName, username);
      return;
    }
    await reddit.setUserFlair({
      subredditName,
      username,
      text: playedFlairText(app, played),
    });
  },
  replyAsApp: async ({ parentCommentId, text }) => {
    if (!isT1(parentCommentId)) {
      throw new Error(`Not a comment id: ${parentCommentId}`);
    }
    await reddit.submitComment({ id: parentCommentId, text, runAs: 'APP' });
  },
  getAvatarUrl: async (username) => {
    const url = await reddit.getSnoovatarUrl(username);
    return url !== undefined && url.startsWith('https://') ? url : null;
  },
  userExists: async (username) =>
    (await reddit.getUserByUsername(username)) !== undefined,
  getUserId: async (username) =>
    (await reddit.getUserByUsername(username))?.id ?? null,
  accountExists: async (userId) => {
    if (!isT2(userId)) throw new Error(`Not a user id: ${userId}`);
    return (await reddit.getUserById(userId)) !== undefined;
  },
});

/**
 * What the app does as the current user (needs the SUBMIT_COMMENT and SUBSCRIBE_TO_SUBREDDIT
 * asUser permissions in devvit.json). Each is called only from its own explicit endpoint.
 */
export const userActions: UserActions = {
  // The share comment: a reply to the app's pinned comment.
  postComment: async ({ text, parentCommentId }) => {
    if (!isT1(parentCommentId)) {
      throw new Error(`Not a comment id: ${parentCommentId}`);
    }
    await reddit.submitComment({ id: parentCommentId, text, runAs: 'USER' });
  },
  // The challenge comment: top level, because it calls out a named user.
  postTopLevelComment: async ({ postId, text }) => {
    if (!isT3(postId)) throw new Error(`Not a post id: ${postId}`);
    const comment = await reddit.submitComment({
      id: postId,
      text,
      runAs: 'USER',
    });
    return comment.id;
  },
  subscribe: () => reddit.subscribeToCurrentSubreddit(),
};
