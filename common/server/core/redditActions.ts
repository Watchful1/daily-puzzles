// The things the game asks Reddit to do, as types, so core stays free of Devvit. The Devvit
// implementations are in src/server/reddit.ts; tests use the fakes in fakeReddit.ts.

/** Actions the app takes as itself. They are the same for every request. */
export type AppActions = {
  /**
   * Sets the player's user flair in the subreddit to their games-played count
   * (`playedFlairText`), or clears it when `played` is 0.
   */
  setPlayedFlair: (username: string, played: number) => Promise<void>;
  /** Replies to a comment as the app account. */
  replyAsApp: (reply: {
    parentCommentId: string;
    text: string;
  }) => Promise<void>;
  /**
   * The user's snoovatar image URL (https), or null if they have none. Throws if Reddit cannot
   * say.
   */
  getAvatarUrl: (username: string) => Promise<string | null>;
  /** True if a Reddit user of that name exists (not suspended or deleted). Throws if Reddit cannot say. */
  userExists: (username: string) => Promise<boolean>;
  /**
   * The id (t2_...) of the Reddit account of that name, or null if there is none (or it is
   * suspended or deleted). Throws if Reddit cannot say.
   */
  getUserId: (username: string) => Promise<string | null>;
  /**
   * True if Reddit has an account with this id (t2_...). False for a deleted account and also
   * for a suspended one, which Reddit does not tell apart. Throws if Reddit cannot say.
   * The sweep for deleted accounts removes a player's data once this has stayed false.
   */
  accountExists: (userId: string) => Promise<boolean>;
};

/** Replies to a comment as the current user. Only the share endpoint uses this. */
export type CommentPoster = (comment: {
  text: string;
  /** The app's pinned comment, which the text is posted as a reply to. */
  parentCommentId: string;
}) => Promise<void>;

/**
 * Actions taken as the user making the request. Each is only ever called from its own explicit
 * endpoint (share, challenge, join), never automatically.
 */
export type UserActions = {
  /** Replies to a comment as the user. */
  postComment: CommentPoster;
  /** Posts a top-level comment on a post as the user and returns the new comment's id. */
  postTopLevelComment: (comment: {
    postId: string;
    text: string;
  }) => Promise<string>;
  /** Subscribes the user to the subreddit. */
  subscribe: () => Promise<void>;
};
