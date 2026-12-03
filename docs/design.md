# Tern: design decisions

Tern is a daily pattern-matching puzzle for Reddit, posted once a day in r/DailyTern by the app account u/DailyTern. Everyone gets the same board of 12 cards containing exactly 6 terns, and is timed finding all six.

## Two apps, one codebase

Tern and Patchwork are separate Devvit apps built from this repository. Everything in this document applies to both unless it says otherwise. What differs is in three places:

- `AppInfo` in `common/shared/apps.ts`: the name, the word for a match ("tern", "row"), the word for the items ("cards", "patches"), the id that salts the daily board, so the two apps never share a board, and `fixed`: property values every item of every board has, which therefore never decide a match. Tern fixes nothing; Patchwork fixes the count.
- The looks the app offers and the components that draw them (`apps/<app>/src/client`, plugged in through `common/client/kit.ts`).
- The app's `devvit.json` (app name, menu labels, playtest subreddit).

## Patchwork

- Game: **Patchwork**. A match of three patches is "a row". Subreddit: r/DailyPatchwork. App slug: `dailypatchwork`.
- It has one look, `quilt`, so there is no look switch and no colour choice.
- **Patches.** Each of the twelve items is a square of cream cloth with a shape pieced onto it.
- **Three properties, not four.** A row is judged on shape, colour and fabric. The card model still has four properties, but Patchwork holds the count at 0 (`fixed: { count: 0 }`), so every patch is solid: boards are dealt from the 27 solid patches, and the rules, the tutorial and the spoken names leave layers out. Four properties proved too hard to read in play. Removing `fixed.count` brings the layers back; the drawing and the wording for them are still there.

| Property (card id field) | Patchwork                                       |
| ------------------------ | ----------------------------------------------- |
| item is called           | patch                                           |
| shape                    | diamond, square, octagon                        |
| colour                   | red `#c8463a`, teal `#2a7f8c`, gold `#e0a22a`   |
| count ("layers")         | always solid (open and "centred" are not dealt) |
| fill ("fabric")          | clamshell, gingham, houndstooth                 |
| spoken name              | "red gingham diamond"                           |

- **The table.** The twelve patches lie loose on a green cutting mat, four across and three down, each turned a few degrees. A patch picked up straightens, lifts and gets a dark and yellow ring. Patches stay on the table after a row is found, since a patch can be in more than one row.
- **The quilt.** Each row found is sewn into the quilt as a horizontal row of its three patches, each drawn to the edges of its block so that neighbouring patches touch, in the order found, so the finished quilt is six rows of three and is different every day. Rows not found yet are bare backing cloth. Where the view is wide the quilt sits beside the table with the six rows under each other; where it is narrow it sits under the table with two rows to a line (`quiltLayout` in `apps/patchwork/src/client/quiltLayout.ts`).
- **Results.** The results card is drawn as a quilt label (cream cloth in a blue binding with stitches) and shows the finished quilt as its figure. The Rows tab is the finished quilt laid on the cutting mat, with a cloth tag beside each row giving the time it was found at (`PatchworkRecord`, plugged in as the look's `Record`).
- **A row guessed again.** Its three patches nod in a yellow ring and the row pulses where it is sewn into the quilt.
- **Sewing a row in.** Copies of the row's three patches leave the table, straighten and shrink onto their place in the quilt in 0.4 s, and the row appears as they land. The patches themselves stay on the table.
- **Quilting.** When the sixth row is in, stitches are sewn over the whole quilt in 1.5 s, as two threads at once (lines across and lines down; for the crosshatch, its two diagonals), then the quilt is flicked like a blanket (`QuiltWave`: the whole quilt is drawn again in slices 3 px wide, and each slice rises and settles just after the one above it, so a smooth wave runs down the cloth in 0.7 s under a band of light, with a soft thump; the admin panel can switch to an earlier version that lifts a strip of blocks at a time), and the results wait for both (`finishMs` in the look's kit, `useFinishShown`); a tap or a key skips the wait, and with reduced motion there is none. The finished quilt keeps its quilting on the results card and the Rows tab. The stitches are bright while they are sewn and then fade to a hint, which is how every finished quilt shows them. The pattern (zigzag, waves, crosshatch, loops or petals) is chosen from the six rows the quilt holds, so it is the same for every player of a puzzle and changes from day to day (`apps/patchwork/src/client/quilting.ts`).
- **Ready screen.** Where there is room it shows a small quilt of four fixed rows, quilted as it appears (the look's `Hero`). It never shows the day's patches.

## Naming

- Game: **Tern**. A match of three cards is "a tern".
- Subreddit: r/DailyTern. App slug: `dailytern`.
- Never call the game or a match by the name of another card game, in the app, README or posts.

## Cards

Each card has four properties with three values each (81 possible cards).

| Property | Values                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Shape    | bar, bolt, crystal                                                                                                               |
| Colour   | Classic (default): teal `#0e8f8f`, red `#e8452c`, indigo `#4b3fc7`; Sunset: dark teal `#0b6e75`, yellow `#f2b705`, red `#c8463a` |
| Count    | 1, 2, 3                                                                                                                          |
| Fill     | solid, outline, striped (horizontal stripes)                                                                                     |

Both palettes ship for now and the player can switch between them under Card colours; the choice is stored in the browser. One will be removed once the owner decides.

Three cards form a tern when, for each property, the three values are all the same or all different.

Symbols are tall (about 24 wide by 50 tall), placed side by side on a landscape card, and fill roughly three-quarters of the card height. SVG paths, centred on 0,0:

```
bar:     <rect x="-9" y="-25" width="18" height="50" rx="1.5"/>
bolt:    <path d="M-2-25H11L3-5H12L-7 25-3 4H-12z"/>
crystal: <path d="M0-25 11-13V13L0 25-11 13V-13z"/>
```

Card background is `#fffdf8`.

## Looks

A look is how the twelve items and the board are drawn. The rules, the board and the server never change; a look is client-side only (`common/client/logic/looks.ts` and the board and item components) and the player switches it under "Look" on the Ready screen and in "How to play", even mid-game. The choice is stored in the browser (`tern.look`); an unknown stored value falls back to Cards. Cards is the default. Both looks draw the same symbols with the active palette (Classic or Sunset), and the colour choice sits under the Look control for both. The hackathon entry will pick one look and drop the switch.

| Property (card id field) | Cards                       | Wheel    |
| ------------------------ | --------------------------- | -------- |
| item is called           | card                        | token    |
| shape                    | bar, bolt, crystal          | the same |
| colour                   | palette (Classic or Sunset) | the same |
| count                    | 1, 2, 3 symbols             | the same |
| fill                     | solid, outline, striped     | the same |
| spoken name              | "two red striped bolts"     | the same |

- **Wheel board.** Twelve round nodes (a card face, `#fffdf8`, in light and dark mode) sit on a ring, item i at 30 degrees times i from the top, clockwise, in the same place all game. The wheel is the largest square the play area holds (`wheelLayout` in `apps/tern/src/client/wheel.ts`); the node radius is about 9.5% of its side, so three symbols always fit inside a node and neighbours never touch. A faint ring line joins the nodes. The running timer and "n / 6" sit in the middle of the ring, so the header leaves them out and keeps the title and How to play.
- **Wheel triangles.** Every tern found draws a thin triangle between its three nodes, inside the ring and behind the nodes, with a very faint fill, and it stays for the rest of the game; each of the six has its own neutral tint so overlapping triangles can be told apart. Two chosen nodes show a dashed line between them. A wrong guess flashes that triangle in the error colour and shakes it with its nodes (no shake under reduced motion); a repeated guess pulses its existing triangle and announces "Already found". Because the triangles are the record, the found-terns panel is shown only on wide panes with clear room beside the wheel, and never takes room from the wheel.
- **Wheel results.** The Result tab shows the day's finished figure (the six triangles in the ring, with a small dot in each node's colour) where there is room.
- The tutorial and the written rules take the item noun and property names from the active look.

## Daily puzzle

- A new post goes up at 10:00 UTC (6am US Eastern in summer, 5am in winter), and one when the app is installed.
- The puzzle day runs from 10:00 UTC to 10:00 UTC. The date of the current puzzle is the UTC calendar date of (now minus 10 hours) (`puzzleDateAt` in `common/shared/puzzle.ts`), so the cron at exactly 10:00:00 gets the new date, and a moderator click or an install before 10:00 UTC resolves to the previous date's puzzle (created only if missing), never the next one early.
- The board is generated from the puzzle date alone, and only on the server (the client never imports the generator). Any day's puzzle can be regenerated from its date.
- A board is 12 distinct cards containing exactly 6 terns.

## Rules of play

- The whole game is played inline in the post: Ready, Play, the board and the results. The post's web view has a fixed size (the `tall` height, about 512 px, and a width from about 320 to 760 px) and **never scrolls**, so every screen is laid out to fit: the board and the found-terns panel are sized together from the measured area, and the results are one card with tabs (Result, Terns, Leaderboard) instead of one long page.
- The board is hidden until the player taps Play; the timer starts then.
- **Guess feedback.** A wrong guess shakes in red and the status line says why, and keeps saying it until the next tap: "Not a tern: two red, one teal" when one property breaks the rule, "colour and fill are two and one" for two, and a count for more (`whyNot` in `common/client/logic/status.ts`). A match guessed again nods in a neutral ring with "Already found".
- **Tutorial.** A short animated tutorial (about 21 seconds in Tern and 19 in Patchwork, three scenes then a closing rule card: a tern with some properties the same and some different, checked one property at a time; a near miss that breaks on one property, which is held longest; and a tern that is different in every way, shown as one check of every property). No caption is on screen for less than 0.9 seconds, apart from the short lead-in to each scene. It opens by itself the first time a device reaches the Ready screen (`tern.tutorialSeen` in local storage) and never starts the timer. It can be replayed from "Watch the tutorial" on the Ready screen and is the first page of "How to play", which is also available mid-game without affecting the timer. A scene picked by hand loops until the player moves on; with reduced motion nothing plays by itself and the player steps through still frames. The storyboard is data in `common/client/logic/tutorialStory.ts`.
- A wrong guess has no time penalty. The cards shake for about half a second and taps are ignored during the shake.
- Timing and tern validation happen on the server.
- Only a player's first completion of a puzzle is ranked. Replays are allowed and unranked.
- Old puzzles stay playable and ranked: each puzzle has its own leaderboard, which never closes.
- A day counts towards a streak only if the puzzle is finished before the next one posts.
- **Results screen.** One result card (time, "New best!", rank with "faster than N%" once the server has a percentile, the six split squares, streak and games played, how the player did against incoming challenges, and a countdown to the next Tern) with one main action, "Share my result". "Challenge a friend" and "Join the community" are quieter, "Practice (unranked)" and "How to play" quieter still. The card shows only the rows that fit the measured height, in priority order; below 420 px tall the countdown moves to the header and the actions are shown on the Result tab only. A single finisher reads "First to finish", and statistics the server returns as null are not shown. Logged out, the card shows the local time and a note to log in, with no share, challenge or join.
- Players can share their result from "Share my result". It opens a dialog with the exact comment (built with `shareCommentText`) and an optional message; it posts as the player, only when they press "Post comment as me", as a reply to one stickied comment. If the rank changed meanwhile the server answers 409 `share_changed`, the dialog shows the new text and asks again.

## How it works

- **Ranked time** is the server's clock from the player's Play to the server recording the sixth tern, including any time away from the post.
- **Split times** (the results "Terns" view) show when each tern was found. The client records its own stopwatch reading as it finds each tern and sends it with the guess; the server clamps it between the previous split and its own elapsed time, and sets the sixth split to the ranked time. They are for display only and never affect ranking. Attempts recorded before this feature show an em dash.
- **Tie-break:** on equal times the earlier finisher ranks first (the leaderboard score is the time plus a small fraction from the finishing order).
- **Leaderboard** shows the top 10 plus the viewer's own entry. When the rows do not fit the view they are paged with Prev and Next and the viewer's own row stays pinned.
- **Refreshing.** When the post becomes visible or focused again the client loads its state again (at most every few seconds), so a puzzle finished on another device shows up. A player who has not started, or who is mid-game on a puzzle the server says is finished, moves to what the server says; any other screen is left alone.
- **Stats:** each ranked finish adds to puzzles completed and updates the fastest time. Only finishing the current puzzle extends the streak (by one if the previous puzzle was also finished in its day, otherwise it restarts at 1); a streak reads as 0 once a whole puzzle has been missed.
- **Guesses** are checked locally first, so the board responds instantly, and are confirmed by the server in batches (up to six terns per request, oldest first). The server checks every tern, records the new ones in order and completes the attempt when the sixth is recorded.
- **Practice and logged-out play** are local only: nothing is sent to or stored on the server.
- **Logged-out visitors** can play the whole puzzle. The ready screen says the time will not be ranked and has a "Log in" button; the results screen's main action is "Log in to play ranked". Both open Reddit's login prompt (`promptLogin` in `common/client/devvit.ts`), which reloads the page. A finished logged-out result (time, board, matches and splits) is kept in the browser's `localStorage`, one at a time (`common/client/logic/loggedOutResult.ts`): a visitor who is still logged out comes back to that result, and one who has logged in sees the ready screen with a note naming the unranked time. The time is never put on the leaderboard, because ranked times are timed by the server; the note goes when the ranked attempt starts.
- **Post creation is idempotent.** A claim on the date's record means only one caller creates the post, whether it is the scheduler, a moderator click or the install trigger. A claim is released only if creating the post failed, and a post that exists is never created again.
- **Pinned comment and sharing.** Each post gets a pinned comment from the app (if it is missing later, the next run tries once to add it). A player can share their time after finishing, behind a confirm step, as a reply to that pinned comment; a post without one cannot be shared on. The share is claimed before posting, so a double tap posts once, and a comment Reddit rejects is released so the player can try again.
- **Share comment.** `shareCommentText` in `common/shared/format.ts` builds the whole comment (title line with the time; a rank line once two players have finished, with "faster than N%" once five have; one coloured square per tern, coloured by the time since the previous tern, green under 10 s, yellow under 20 s, orange under 40 s, else red, left out if any split is unknown; the player's optional message cleaned by `cleanMessage`: one line, at most 200 characters, no markdown or mention characters). The client builds the preview from data it already has; `POST /api/share` rebuilds it from current data and posts only if it equals the preview, otherwise it posts nothing and answers 409 `share_changed` with the new text in `detail`. "N played" is not in the comment because the flair shows it.
- **Standing.** `GET /api/leaderboard` carries `standing`: the percentage of other finishers the viewer was strictly faster than (rounded down) and a histogram of at most 10 equal buckets of a round width (5 s, 10 s, 15 s, 30 s, 1 min, 2 min, 5 min and so on) with the viewer's bucket. Both are null below `MIN_PLAYERS_FOR_STATS` (5) finishers, and the percentile is null for a viewer who has not finished. They are worked out at read time from all scores of the puzzle (one sorted-set read, capped at 3000 entries, past which they are null); the percentile is also on the completion and on the completed attempt. Pure maths in `common/shared/standing.ts`.
- **Sounds.** Short, quiet effects made with Web Audio in `common/client/sound.ts`, with no audio files: picking a patch up and putting it back, a row found, a wrong guess, a row guessed again, and the puzzle finished. In Patchwork (`machineSounds` in the kit) a sewing machine runs briefly as a row is sewn in and for the length of the quilting. `useGame` plays them from the tap that causes them, so ranked play and practice have them and the tutorial has none. Nothing sounds before the player's first tap. A Sound button on the ready screen and in the game header turns them off; the choice is kept in local storage (`tern.muted`) and, for a logged-in player, on the server (`POST /api/sound`, `tern:muted`), from where init applies it on every device.
- **The collection.** Each completion adds the puzzle to the player's own index (`tern:done:<userId>`), in the same transaction as the leaderboard entry. `GET /api/collection` returns every posted puzzle, oldest first (the 60 newest when there are more), each with its post id and, where the player finished it, the six matches, their split times and the time (`getCollection` in `common/server/core/collection.ts`). A look can draw it (`collection` in its kit); the results screen then has a tab for it, for logged-in players. With four tabs across a narrow view the Leaderboard tab is labelled "Ranks".
- **Patchwork's quilts.** The tab is "Quilts": every puzzle's quilt small on the cutting mat, the first puzzle at the top left and later ones after it, a blank quilt with its number for a puzzle not finished, and the quilt of the puzzle on screen ringed. The quilts keep one size; when there are more lines than fit, the newest lines show and two buttons page through the rest (the tab does not scroll). Tapping a quilt opens that puzzle's post (`openPost` in `common/client/devvit.ts`). On the Rows tab the quilts of up to five puzzles before the one on screen are fanned out behind the finished quilt's left edge like a hand of cards, each smaller, darker, leaning further and sitting lower than the one in front, so the far ones dip out of the bottom of the mat; they spread to fill the width there is (up to most of a quilt showing each) and a narrow view holds fewer of them rather than thinner slivers, and those of the puzzles after it are stacked to the right beyond the time tags; they open their posts too (`QuiltHistory.tsx`).
- **The longest time.** A time is at most one hour (`MAX_TIME_MS`): the server records a later finish as exactly an hour, and `formatTime` writes an hour as "over an hour" everywhere, including the running timer (a split tag says "1h+"). Players at the cap rank among themselves by who finished first, as with any equal times.
- **In-app admin tools.** Players the server names as admins (`ADMIN_USERNAMES` in `common/server/core/constants.ts`; `deps.admins`, and the default player in local play) get `admin: true` from init and a small gear button in the corner. It opens a panel that does not cover the game: reset my attempt, solve the puzzle (the client taps the missing rows as a player would, so the animations, sounds and server see a normal game), add and clear sample history (made-up finished puzzles on the days before puzzle 1, numbered 0 and below, in no leaderboard or statistic), and the look's own tools (Patchwork: choose the quilting pattern for every quilt on screen, sewn again at each choice). The tools that change data are `POST /api/admin/*` and answer 401 to anyone else.
- **Games-played flair.** After a ranked completion commits, the app sets the player's user flair to the app's text (`AppInfo.flairText` through `playedFlairText`: `🎴 N played` in Tern, `🧵 N quilts` in Patchwork), best effort: a failure is logged and swallowed and never fails or undoes the completion. Core calls it through `deps.reddit.setPlayedFlair`; the reset tool sets it to the new count, clearing it at 0.
- **Personal best and next puzzle.** A completion that beats the player's best time (the first ever counts) stores `newBest` with the attempt, so a revisit reads the same. `InitResponse` carries `serverNow` and `nextPuzzleAt` (`nextPuzzleAt` in `common/shared/puzzle.ts`: the next 10:00 UTC after now).
- **Joining.** `POST /api/join` subscribes the player to the subreddit as the player, only on an explicit tap of "Join the community" (a separate choice that gates nothing), and stores `joined`; the button then reads "Joined" on later visits.
- **Challenge a friend.** `POST /api/challenge` posts a top-level comment as the player calling out one named user (a personal call-out, which Reddit allows at top level). The player must have finished the puzzle; at most 3 challenges per puzzle, one per user, not themselves, and the user must exist. The preview check works as for sharing. The challenge is stored under the puzzle date, under both the challenger and the challenged username. When the challenged player finishes (ranked), or at once if they already had, the outcome is stored (times compared at the displayed tenth of a second) and the app replies to the challenge comment as itself, best effort. `InitResponse` lists the player's own challenges with results, how many are left, and who has challenged them. The reset tool does not undo shared or challenge comments or records. On the client, "Challenge a friend" opens a dialog with a username field (`name`, `u/name` or `/u/name`, checked as the player types), an optional message, the exact comment and a disclosure that the named user will be notified; the results card summarises the challenges sent ("waiting", "you won", ...) and how the player did against those received, and the ready screen calls out the fastest incoming challenge.
- **Journey map (Devvit Journeys).** The pure map is `common/client/logic/journey.ts`; `common/client/telemetry.ts` sends it through `@devvit/analytics/client/reddit`, and `common/server/routes/telemetry.ts` forwards to Reddit under `/api/telemetry`. `App.Ready` once when the first screen is up. `Journey.Start` when a logged-in player presses Play (not practice, not logged-out play, not a resume after reload, which carries on a journey the browser session still holds). `Journey.Progress` on each tern found (`found / 6`, action `tern_found`). `Journey.Interaction` for `wrong_guess` and `tutorial_opened` during a journey, at most 8 per journey. `Journey.End` when the server confirms the sixth tern (complete, win, score = the time in ms). Leaving mid-game sends no end event. Events only count once Reddit has approved the app's journey map; until then they are dropped without any effect on the game.
- **Error codes** live in `common/shared/api.ts`.
- **Redis key layout** lives in `common/server/core/keys.ts`.

## Moderator tools

These are menu items that Reddit only shows to moderators. Their handlers live under `/internal/menu/admin/` and the logic in `common/server/core/admin.ts`; each acts only on the invoking user's own data.

- **Post today's Tern** (subreddit menu): creates the current puzzle's post if it is missing.
- **Tern: reset my attempt** (post menu): removes the moderator's own attempt on that post's puzzle (found terns and their split times, completion, shared flag) and their leaderboard entry in one transaction, so they can replay it. It exists for testing. For a finished attempt it also rolls the stats back: `played` goes down by one (never below 0) and, if that puzzle was the last one that counted towards the streak, the streak steps back by one. It does **not** roll back `bestTimeMs` or `bestStreak`, which cannot be recomputed from what is stored, and it keeps the name entry. Other players' ranks follow from the leaderboard order, but the finish-order tie-break in their scores is not rewritten. Resetting a puzzle that was not started does nothing.

More tools, such as leaderboard editing, are planned.

## To do

Outstanding work, including what must happen before launch, is tracked in [todo.md](todo.md).
