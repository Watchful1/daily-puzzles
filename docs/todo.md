# To do (Tern and Patchwork)

Work that is decided but not done yet. Design decisions and how things work are in [design.md](design.md).

## Hackathon: Reddit's Game of the Day (deadline 8 December 2026, 6pm Pacific)

Submission needs the app listing on developers.reddit.com and a link to a public subreddit post running the game. The app must be uploaded and playtested, not submitted for publishing, until the event ends.

- **Public demo post.** r/dailytern_dev is private. Create r/DailyTern as a public subreddit, install the app there and have a puzzle post running before the deadline.
- **One clear result card.** Judges ask for a single result card with a meaningful next step and warn against overwhelming end screens.
- **First impression.** The Ready screen is what people see in the feed; make it show the game (cards or a looping tutorial clip), and give posts a title that reads as a challenge.
- **Snoovatars.** Done in code: each finish saves the player's snoovatar URL (`reddit.getSnoovatarUrl`), and leaderboard rows and the challenge lists show it as a small round image with a grey circle when there is none or it fails to load. Still to check on Reddit: that the images load inside the inline post (Reddit's docs say Reddit-hosted image URLs are fine but give no image allow-list), and which of the real players have an avatar.
- **Devvit Journeys.** Done in code (the map is in design.md, "How it works"): `permissions.journeys` is on and the events are sent. Still needs the owner: the app is not allow-listed yet, so Reddit drops the events (each reply says `JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED`) until the journey map is reviewed and approved. The docs give no form for this: the receipt text says to contact the Devvit team, so send them the journey map (r/Devvit modmail or the Devvit Discord) and ask for the app to be allow-listed. Then play once after an upload and check the Journeys tab under Analytics on the app's page.
- **Clone risk.** Judges mark down clones of popular games; the submission write-up should lead with what is distinct (Reddit-native challenges, flair, split times, the tutorial).
- **Not eligible for "Best Ported Daily Game".** That award requires owning the original.
- Choose the look for the entry (Cards or Wheel, or one of the concepts still being sketched) and make it the default.

## Patchwork

The app is built and plays in local mode (`npm run dev:local:patchwork`). Not done yet:

- **Create it on Reddit.** Create the `dailypatchwork` app and r/DailyPatchwork, then playtest with `npm run dev:patchwork`. Nothing of Patchwork has run on Reddit.
- **Decide which app enters the hackathon** and apply the hackathon items above to it.
- **README for the app listing** (`apps/patchwork/README.md`), in Patchwork's words.
- **Quilt collection.** A first version is the Quilts tab on the results screen. Still open: what a quilt shows when tapped, more than 60 quilts, and whether the collection should also be reachable before playing.
- **Admin tools before launch.** The in-app admin panel is keyed on a username in `ADMIN_USERNAMES`; decide whether it stays, and remove the sample history tools once the collection is settled.
- **Sounds and animations on Reddit.** Listen to the sounds and watch the sewing and quilting animations in the Reddit apps, including that a phone on silent stays silent.
- **Tutorial and rules wording.** They use the common text with Patchwork's words; read them through once for sense.
- **Difficulty.** Patchwork now plays with three properties (all patches solid) because four were too hard to read. Play a few days and decide whether that is right, or too easy.
- **Share text.** The flair is Patchwork's own (`🧵 N quilts`). The share comment still uses the speed squares; squares in the rows' colours would tell readers what the rows are.
- **Narrow and short views.** Checked at 720 x 512 and 340 x 512 only.

## Before launch

- **Account deletion.** Removing data for deleted Reddit accounts is required by Reddit's Devvit rules and is not done. `deleteUserData` in `common/server/core/userData.ts` exists and is tested, but nothing calls it. Devvit has no account-deletion trigger, so this needs a scheduled sweep (check stored user ids against Reddit and delete those that no longer exist) or a data-expiry policy.
- **Reset tool.** Review the "Tern: reset my attempt" moderator tool. It exists for testing; decide whether it stays, is limited, or is removed.
- **Palette.** Choose between the Classic and Sunset palettes, then remove the other and the Card colours switch (or keep both on purpose).
- **Challenge misuse.** Review challenge-a-friend for misuse (mention spam): limits are 3 per player per puzzle.
- **Launch runbook.** Write a runbook of the setup steps for r/DailyTern, covering at least the subreddit setup list below.

## Subreddit setup (goes into the launch runbook)

- A "Daily" post flair, applied to each puzzle post.
- A how-to-play block in the sidebar.
- Short community rules, including a no-spoilers rule for comments.
- A listing in the r/GamesOnReddit launchpad, tagged "Daily" and "Puzzle".
- The app account (u/dailytern) as a moderator with the permissions the app uses: pinning its comment and setting user flair (the "flair" moderator permission).
- User flair turned on for the subreddit (so the "🎴 N played" flair can be set), with users allowed to see it; no flair templates are needed.
- The app version needs Reddit approval before commenting as the player, replying to challenge comments and subscribing the player work for everyone (in playtest they act as the app owner).

## Later, once there are enough players

- **Difficulty read.** After solving, show the puzzle's median time and whether it was harder or easier than usual. Needs enough daily players for a meaningful median; assume about two players a day until the game takes off.
- **Streak reminders.** Opt-in reminders before a streak expires. Reddit's push notifications are a gated beta for established games.
- **Unlockable palettes.** Extra palettes or card styles earned by streaks or games played, with no gameplay advantage.
- **Colour-blind palette.** A dedicated colour-blind-friendly palette as a further option.
- **More moderator tools.** Leaderboard editing and other admin functions, alongside the reset tool in `common/server/core/admin.ts`.

## Revisit only if it becomes a problem

- **Precomputed boards.** Boards depend only on the date, so anyone with the source can compute them in advance. Accepted for now; revisit with a server-held secret or a minimum plausible time only if cheating shows up on the leaderboards.
- **Sunset palette contrast.** Yellow outline and striped fills are faint on the pale card. Only matters if Sunset is the palette that stays.
