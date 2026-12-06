# Tern

Tern is a daily pattern-matching puzzle that runs inside Reddit. Every day everyone gets the same board of 12 cards, and the aim is to find all six hidden matches, called terns, as fast as you can.

## How to play

Each card has four features: a shape (bar, bolt or crystal), a colour (teal, red or indigo by default), a count (1, 2 or 3) and a fill (solid, outline or striped).

Three cards make a tern when, for each feature, the three cards are either all the same or all different. For example, three cards with three different shapes, all the same colour, all showing two symbols and all striped make a tern.

1. Find the day's post and tap Play right in it. The board appears and the timer starts.
2. Tap three cards you think make a tern. A wrong guess costs no time, but the cards shake for about half a second.
3. Find all six terns to finish. Your time goes on that day's leaderboard, and the results screen lists your six terns with the time you found each one (the last matches your finishing time).

New players are offered a walkthrough first: a whole practice puzzle with no timer, dealt three cards at a time, that explains every guess. How to play has the written rules.

The whole game is played in the post itself, and the post never scrolls: the rules, your result, your six terns and the leaderboard each fit on their own view.

If you get stuck, Hint marks one card of a tern you haven't found, and a second card of the same tern if you ask again. Each hint adds 30 seconds to your time, and the leaderboard and your comments show how many you took.

Tap the timer to hide it if you'd rather not watch it; your time still counts. Tap it again to bring it back.

The clock keeps running if you leave the post, close the app or lose your connection: your time is measured from when you started to when the app records your sixth tern. Only your first finish of each puzzle is ranked. You can play it again for practice, but a replay is not ranked. Old puzzles stay open and keep their own leaderboards.

## What the app does in a subreddit

- **Daily post.** At 10:00 UTC every day the app account posts that day's puzzle, titled like "Tern #12 · Friday, November 20, 2026". It also posts one when the app is installed. Each post gets a pinned comment inviting players to share their times.
- **Leaderboard.** Each puzzle has a leaderboard of the top 10 players, plus your own position. Players with the same time rank by who finished first.
- **Streaks.** Finishing a puzzle before the next one is posted keeps your streak going.
- **Comment my result (optional).** After finishing, you can share your result in two taps: the first tap on the button shows you the exact comment and asks you to confirm, and the second posts it as a reply to the app's pinned comment. The comment has your time, your rank (once at least two players have finished), the share of other players you beat (once at least five have finished) and one coloured square per tern, from green (found within 10 seconds of the one before) through yellow and orange to red (40 seconds or more). You can add a short note of your own (up to 200 characters, one line, with formatting characters and `u/` mentions stripped). It posts as you, and only when you confirm. If your rank changed while you were looking at the comment, nothing is posted and you are shown the updated comment to confirm again. The app never comments for you otherwise. Sharing is unavailable on a post that has no pinned comment.
- **Challenge a friend (optional).** After finishing, you can call out a Reddit user by name, up to three per puzzle. This posts a **public comment from your own account** on the puzzle post, mentioning them ("u/name, I found all six terns in 1:23.4 on Tern #12. Can you beat it?"), so they get a notification. You see the exact comment and confirm first. When they finish that puzzle, the app replies to your comment with who was faster. Players who have been challenged see who challenged them before they play.
- **Games-played flair.** After each ranked finish the app sets your user flair in the subreddit to how many puzzles you have finished, for example "🎴 12 played".
- **Join button.** After finishing, you can tap Join to subscribe to the subreddit from your own account. It only happens when you tap it.
- **Standing.** Once at least five players have finished a puzzle, the results show what share of the other players you were faster than and how the times were spread. With fewer players these numbers would mean little, so they are not shown.
- **Personal best and next puzzle.** The results say when a finish is your fastest time yet and when the next puzzle posts.
- **Logged-out visitors** can play, but nothing is saved and their times are not ranked.

## Moderators

Moderators get one menu item in the subreddit menu, "Post today's Tern". It creates the current puzzle's post if it is missing, or takes you to it if it already exists. It never creates a second post for the same puzzle, and before 10:00 UTC it still means the previous day's puzzle.

On a puzzle post, the post menu also has "Tern: reset my attempt". It clears your own attempt on that puzzle, including your leaderboard entry, so you can play it again while testing, and updates your games-played flair. It never touches anyone else's data. Comments already posted (a shared result, a challenge) are public and stay.

The app account needs to be a moderator with the flair permission, and user flair must be enabled in the subreddit, for the games-played flair to work.

## What data the app stores

Within the subreddit's app storage, the app stores:

- When you press Play to start a puzzle: your Reddit user ID, the time you started, the terns you have found so far and when you found each.
- When you finish it: your username (used to show you on leaderboards), your finishing time and your stats (puzzles completed, fastest time, current streak and best streak).
- Whether you have shared your result as a comment and whether the finish was your best time.
- Your lower-cased username next to your user ID, so a challenge to you can find you.
- The web address of your Reddit avatar (snoovatar), if you have one, saved each time you finish so it can show beside your name on leaderboards and challenges. The image itself stays on Reddit.
- Whether you joined the subreddit through the app (Reddit does not say whether someone is subscribed).
- The challenges you send: who you challenged, your time, the id of the comment and, once they finish, their time and who was faster. The challenged user can see the same on their side.

Leaderboards show usernames, avatars and times. The app also sends Reddit anonymous usage events (when the game loads, when you press Play, how many terns you have found, a wrong guess, opening the rules and your finishing time) through Reddit's Devvit Journeys, which Reddit uses for the app's analytics. The app does not collect anything else and does not share data outside Reddit.
