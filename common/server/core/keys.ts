// Redis key layout. All values are strings; hashes hold string fields.
//
//   tern:meta                      hash    counter       last puzzle number handed out
//                                          sweepCursor   the last user id the sweep for deleted
//                                                        accounts looked at
//                                          latestNumber  number of the most recently posted puzzle
//   tern:dates                     hash    puzzle number -> puzzle date, for every claimed puzzle
//   tern:puzzle:<date>             hash    number        puzzle number for this puzzle date
//                                          claimedAt     ms epoch while a post is being created
//                                          claimToken    unique to the call that wrote claimedAt
//                                          postId        Reddit post id once the post exists
//                                          stickyCommentId  the app's pinned comment, if any
//                                          stickyClaimedAt, stickyClaimToken
//                                                        same as claimedAt/claimToken, for adding
//                                                        the pinned comment
//   tern:post:<postId>             string  the puzzle date (fallback when postData is missing)
//   tern:posts                     hash    puzzle date -> Reddit post id, for every puzzle with a
//                                          post (the same ids as in tern:puzzle:<date>, in one read)
//   tern:attempt:<date>:<userId>   hash    startedAt     ms epoch of the ranked attempt's start
//                                          found         JSON array of terns, in found order
//                                          foundAtMs     JSON array of split times in ms from
//                                                        startedAt, parallel to found (null where
//                                                        unknown); display only, never ranked
//                                          timeMs        set once, when the sixth tern is found
//                                          newBest       "1" if the completion set the best time
//                                          shared        "1" once the time has been commented
//                                          hints         how many hints the player has taken;
//                                                        each adds HINT_PENALTY_MS to the time
//                                          hint          JSON { tern, shown } of the hint last
//                                                        taken (see hints.ts)
//   tern:lb:<date>                 zset    member = userId (or "gone:<random>" for a player
//                                          whose account was deleted, so the others keep their
//                                          places),
//                                          score = timeMs + finishOrder / 1e6 (timeMs includes
//                                          the hint penalties; lower is better;
//                                          finishOrder is the number of players already on that
//                                          leaderboard, so an earlier finisher ranks ahead on
//                                          equal times)
//   tern:hints:<date>              hash    leaderboard member -> how many hints they took, for
//                                          the finishers who took any
//   tern:players                   hash    userId -> "1" once the player has started a puzzle, so
//                                          that a player who never finishes is still known to the
//                                          sweep for deleted accounts
//   tern:gone                      hash    userId -> ms epoch when the sweep first found the
//                                          account gone; dropped if the account is back
//   tern:names                     hash    userId -> username, written when a player finishes
//   tern:avatars                   hash    userId -> snoovatar image URL, written (and refreshed) when
//                                          a player finishes; no field for players without one
//   tern:ids                     hash    lower-case username -> userId, written with tern:names
//   tern:joined                    hash    userId -> "1" once the player joined the subreddit
//                                          through the app (Reddit cannot be asked)
//   tern:muted                     hash    userId -> "1" (sounds off) or "0" (on), once the player
//                                          has chosen; no field before that
//   tern:notimer                   hash    userId -> "1" (timer hidden while playing) or "0"
//                                          (shown), once the player has chosen; no field before
//   tern:hidden                    hash    userId -> "1" while the player has hidden themselves from
//                                          the leaderboards; no field otherwise. Their times stay
//                                          in tern:lb:<date> and are still listed; other players
//                                          are sent their rows without the name and avatar
//   tern:chal:<date>:by:<userId>   hash    lower-case challenged username -> JSON challenge
//                                          record, for the challenges this player sent
//   tern:chal:<date>:to:<lowerName> hash   challenger userId -> the same JSON record, for the
//                                          challenges sent to this username
//   tern:stats:<userId>            hash    played, bestTimeMs, streak, bestStreak,
//                                          lastStreakNumber (last puzzle that counted to the streak)
//   tern:done:<userId>             zset    member = puzzle date of a puzzle the player finished,
//                                          score = minus the puzzle number (so the lowest score is
//                                          the newest puzzle); written with the completion
//
// Dates are puzzle dates (see puzzleDateAt in src/shared/puzzle.ts), as YYYY-MM-DD.
// User ids are Reddit account ids such as t2_abc.

export const metaKey = 'tern:meta';
export const datesKey = 'tern:dates';
export const postsKey = 'tern:posts';
export const namesKey = 'tern:names';
export const playersKey = 'tern:players';
export const goneKey = 'tern:gone';
export const puzzleKey = (date: string): string => `tern:puzzle:${date}`;
export const postKey = (postId: string): string => `tern:post:${postId}`;
export const attemptKey = (date: string, userId: string): string =>
  `tern:attempt:${date}:${userId}`;
export const leaderboardKey = (date: string): string => `tern:lb:${date}`;
export const hintsKey = (date: string): string => `tern:hints:${date}`;
export const statsKey = (userId: string): string => `tern:stats:${userId}`;
export const doneKey = (userId: string): string => `tern:done:${userId}`;
export const nameIdsKey = 'tern:ids';
export const avatarsKey = 'tern:avatars';
export const joinedKey = 'tern:joined';
export const mutedKey = 'tern:muted';
export const timerHiddenKey = 'tern:notimer';
export const hiddenKey = 'tern:hidden';
export const challengesByKey = (date: string, challengerId: string): string =>
  `tern:chal:${date}:by:${challengerId}`;
export const challengesToKey = (
  date: string,
  challengedLower: string
): string => `tern:chal:${date}:to:${challengedLower}`;
