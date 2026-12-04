// Recording fakes for AppActions and UserActions, used by tests (and as the base of the logging
// fakes in tools/local). Nothing here talks to Reddit.
import type { AppActions, UserActions } from './redditActions.ts';

export type FakeApp = {
  actions: AppActions;
  flairs: { username: string; played: number }[];
  replies: { parentCommentId: string; text: string }[];
  /**
   * Names (lower case) for which `userExists` answers false and `getUserId` null. Everything
   * else exists, with the id `t2_` and the name in lower case.
   */
  missingUsers: Set<string>;
  /** User ids for which `accountExists` answers false. Every other account exists. */
  deletedAccounts: Set<string>;
  /** User ids for which `accountExists` throws. */
  unknownAccounts: Set<string>;
  /** Snoovatar URLs by lower-case username. Names not listed have no avatar (null). */
  avatars: Map<string, string>;
  /** Set to make the matching action throw. */
  failing: {
    flair: boolean;
    reply: boolean;
    userExists: boolean;
    avatar: boolean;
  };
};

export const createFakeApp = (): FakeApp => {
  const fake: FakeApp = {
    flairs: [],
    replies: [],
    missingUsers: new Set(),
    deletedAccounts: new Set(),
    unknownAccounts: new Set(),
    avatars: new Map(),
    failing: { flair: false, reply: false, userExists: false, avatar: false },
    actions: {
      getAvatarUrl: (username) => {
        if (fake.failing.avatar) {
          return Promise.reject(new Error('avatar lookup failed'));
        }
        return Promise.resolve(
          fake.avatars.get(username.toLowerCase()) ?? null
        );
      },
      setPlayedFlair: (username, played) => {
        if (fake.failing.flair)
          return Promise.reject(new Error('flair failed'));
        fake.flairs.push({ username, played });
        return Promise.resolve();
      },
      replyAsApp: (reply) => {
        if (fake.failing.reply)
          return Promise.reject(new Error('reply failed'));
        fake.replies.push(reply);
        return Promise.resolve();
      },
      userExists: (username) => {
        if (fake.failing.userExists) {
          return Promise.reject(new Error('lookup failed'));
        }
        return Promise.resolve(!fake.missingUsers.has(username.toLowerCase()));
      },
      getUserId: (username) =>
        Promise.resolve(
          fake.missingUsers.has(username.toLowerCase())
            ? null
            : `t2_${username.toLowerCase()}`
        ),
      accountExists: (userId) => {
        if (fake.unknownAccounts.has(userId)) {
          return Promise.reject(new Error('lookup failed'));
        }
        return Promise.resolve(!fake.deletedAccounts.has(userId));
      },
    },
  };
  return fake;
};

/** AppActions that do nothing and find every user, for tests that do not look at them. */
export const quietApp: AppActions = {
  setPlayedFlair: () => Promise.resolve(),
  replyAsApp: () => Promise.resolve(),
  getAvatarUrl: () => Promise.resolve(null),
  userExists: () => Promise.resolve(true),
  getUserId: (username) => Promise.resolve(`t2_${username.toLowerCase()}`),
  accountExists: () => Promise.resolve(true),
};

export type FakeUser = {
  actions: UserActions;
  /** Replies to the pinned comment. */
  replies: { parentCommentId: string; text: string }[];
  /** Top-level comments, with the ids handed out. */
  topLevel: { postId: string; text: string; id: string }[];
  subscribed: { count: number };
  /** Set to make the matching action throw. */
  failing: { reply: boolean; topLevel: boolean; subscribe: boolean };
};

export const createFakeUser = (): FakeUser => {
  const fake: FakeUser = {
    replies: [],
    topLevel: [],
    subscribed: { count: 0 },
    failing: { reply: false, topLevel: false, subscribe: false },
    actions: {
      postComment: (comment) => {
        if (fake.failing.reply)
          return Promise.reject(new Error('reddit is down'));
        fake.replies.push(comment);
        return Promise.resolve();
      },
      postTopLevelComment: (comment) => {
        if (fake.failing.topLevel) {
          return Promise.reject(new Error('reddit is down'));
        }
        const id = `t1_top${fake.topLevel.length + 1}`;
        fake.topLevel.push({ ...comment, id });
        return Promise.resolve(id);
      },
      subscribe: () => {
        if (fake.failing.subscribe) {
          return Promise.reject(new Error('reddit is down'));
        }
        fake.subscribed.count += 1;
        return Promise.resolve();
      },
    },
  };
  return fake;
};
