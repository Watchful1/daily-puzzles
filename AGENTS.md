# Daily puzzles: Tern and Patchwork

Two daily pattern-matching puzzles for Reddit, built from one codebase as two Devvit Web apps (React 19, Vite, Tailwind on the client; Hono on the server). The rules, the server and almost all of the client are common; an app differs only in its name and words, its daily boards, and how the game is drawn.

- **Tern** (`apps/tern`, app `dailytern`, r/DailyTern): cards with symbols, in a grid or on a wheel.
- **Patchwork** (`apps/patchwork`, app `dailypatchwork`, r/DailyPatchwork): quilt patches on a table; each match found is sewn into a quilt as a strip of three.

`docs/design.md` has the rules and decisions and `docs/todo.md` what is left; `docs/` is working notes kept on disk and not committed. Never call either game or a match by the name of another card game. A match of three is "a tern" in Tern and "a strip" in Patchwork; in code it is always a tern (`TernIds`, `findTerns`).

## Layout

- `common/shared`: code and types used by both sides. `apps.ts` holds what differs between the apps (`AppInfo`: id, name, the words for a match and for the items, and `fixed`, the property values every item has; `TERN`, `PATCHWORK`). Patchwork fixes the count, so its patches are all solid and a strip is judged on shape, colour and fabric. `api.ts` is the HTTP contract (including the error codes); `cards.ts`, `puzzle.ts` (board and puzzle-day rules; the board is seeded from the app's id and the date), `format.ts` (times, and the exact text of the share, challenge and reply comments and the flair), `hints.ts` (which item a hint marks, and the 30 seconds each hint adds to the time), `standing.ts`, `guards.ts` and `constants.ts` are the game rules and shared helpers.
- `common/server/core`: game logic written against the `Store` type in `store.ts`, with the app in `Deps.app`. Core modules never import `@devvit/web/server`.
  - `game.ts` (init, start, guesses, hints, leaderboard, share), `social.ts` (challenge a friend, join, and hiding a player's name on the leaderboards: the row keeps its place and time and is sent to other players as "Hidden player"), `challenges.ts` (challenge records), `standing.ts` (percentile and histogram from the leaderboard), `redditActions.ts` (the Reddit actions core is given: `deps.reddit` for the app, `UserActions` per request for the player; `fakeReddit.ts` has test fakes), `puzzles.ts` (daily post creation and its claim), `collection.ts` (every posted puzzle, and a player's results on the ones they finished), `accountSweep.ts` (removes the data of Reddit accounts that have stayed gone, on a schedule), `userData.ts`, `log.ts` (the one shape of every server log line: `logEvent` and `logError` write `[event] key=value ...`; use them instead of `console`), `score.ts`, `parse.ts`, `boards.ts`, `keys.ts` (the Redis key layout), `types.ts`, `constants.ts`.
  - `admin.ts` holds the moderator and admin tools (`resetAttempt`, `removePlayer`, which removes a named player's data as the account sweep does, and `addSampleHistory` and `clearSampleHistory`, which no route uses), written Devvit-free like the rest of core. The menu endpoints live under `/internal/menu/admin/` in `internalRoutes.ts`; the in-app admin panel (`AdminPanel`, shown to the usernames in `ADMIN_USERNAMES`) uses `/api/admin/*` in `apiRoutes.ts`.
  - `apiRoutes.ts` serves `/api/*` and `internalRoutes.ts` serves `/internal/*` (menu, scheduler, install trigger); the `/internal` paths must match every app's `devvit.json`.
  - `redisStore.ts` is the Redis implementation and `memoryStore.ts` the in-memory one used by tests and local play.
- `common/server/routes`: the Devvit wiring only, as factories that take the app (`deps.ts`, `api.ts`, `internal.ts`, `telemetry.ts`). `common/server/start.ts` has `startServer(app)`. `common/server/reddit.ts` is everything that calls Reddit (player identity, creating the post and pinned comment, commenting as the user).
- `common/client`: the React UI, run inside the post's web view on reddit.com: `logic/` holds the pure game and timing logic (including `loggedOutResult.ts`, the result a logged-out visitor's browser keeps across login), `hooks/` the React hooks that talk to the server, `components/` the views. The game is played entirely inline (`tall` height, about 512 px) and the view never scrolls.
  - `kit.ts` is the seam an app plugs its drawing into: a `GameKit` lists the app's looks, and each `LookKit` gives the look's `Item` (one item), `PlayArea` (the board and the found record), an optional results `Figure`, an optional `Record` (the found matches with their times on the results screen, when the look draws them its own way), an optional `Hero` (a picture of the game for the ready screen), an optional `collection` (every puzzle with the player's result on the finished ones, a tab on the results screen), `finishMs` (how long the play area shows a finished puzzle before the results) and a `Preview`. Common components draw through it (`ItemView`, `GameView`, `LookSwitch`, `ResultsScreen`).
  - `logic/looks.ts` holds every look's wording and colours (`cards`, `wheel`, `quilt`); the components that draw a look live in its app.
  - `sound.ts` makes the sound effects with Web Audio and holds the mute choice; `useGame` plays them and `MuteButton` turns them off.
  - `timerChoice.ts` holds the choice to play without seeing the timer, which `TimerDisplay` (the timer, a button) turns on and off with a tap (a small eye beside the time says so, and the ready screen has the same choice as a link); the time is measured and ranked either way. Like the sound choice it is kept on the device and, for a logged-in player, on the server (`POST /api/timer`, `InitResponse.timerHidden`).
  - `Walkthrough` is the untimed practice puzzle a new player is offered on the ready screen before Play (`logic/walkthrough.ts` holds its hand-made board, its six steps, one per match, with the items each deals and how many it marks, and what the coach says; a look leaves the places of the items in `PlayAreaProps.hidden` empty, dims the ones in `dimmed` and blinks the ones in `pulsing`, and a look's `Item` can draw one property alone (`ItemProps.only`) for the answer buttons; `logic/walkthroughDone.ts` remembers on the device that it is done with). It never talks to the server.
  - `HintButton` is the Hint button of the playing screen and its panel, which also opens by itself after five minutes without a match found. A ranked hint is taken with `POST /api/hint`, so its penalty is on the server's time; an unranked one is worked out in the browser by the same rule. A look marks the hinted items itself, from `hintedCards(state.hint, state.found)`.
  - `useApp()` gives the `AppInfo`; pure logic takes the app as a parameter.
- `apps/<app>`: one Devvit app. `devvit.json`, `package.json` (scripts only; dependencies are in the root `package.json`), `vite.config.ts`, `src/server/index.ts` (`startServer(APP)`), `src/client/index.html` and `index.tsx` (the providers and the app's kit), and the app's own drawing:
  - `apps/tern/src/client`: `CardView`, `Board`, `NodeView`, `WheelBoard`, `WheelFigure`, `wheel.ts`, `TernLooks.tsx`, `kit.tsx`.
  - `apps/patchwork/src/client`: `QuiltBlock` (one patch), `PatchworkPlayArea` (the table, the quilt, the results figure, the ready screen's quilt), `QuiltWave` (the flick through a finished quilt), `QuiltHistory` (the results record with its stack of neighbouring quilts, and the Quilts tab), `quiltLayout.ts`, `quilting.ts` (the stitch patterns sewn over a finished quilt), `patchwork.css`, `kit.tsx`.
- `tools/local`: the local development server (`server.ts`, `seed.ts`, `session.ts`). `tools/tsconfig.*.json` are the TypeScript projects.

## Commands

Node 24 (see `.nvmrc`). Run from the repository root.

- `npm run test:types`: type-check everything
- `npm run test:unit`: unit tests (`node:test`, files named `*.test.ts` next to the code)
- `npm run lint`: ESLint over `common`, `apps` and `tools/local`
- `npm run build`: build both apps (`build:tern`, `build:patchwork` for one); output goes to `apps/<app>/dist`
- `npm run prettier`: format the whole project

Do not run `npm run dev:tern`, `dev:patchwork`, `deploy:*` or `launch:*` unless asked. They run the Devvit CLI inside the app's folder, which is where its `devvit.json` is.

## Local development

`npm run dev:local` (Tern, port 5173) and `npm run dev:local:patchwork` (Patchwork, port 5174) run the real game logic over the in-memory store, with the client served by Vite (hot reload) in an ordinary browser. They never talk to Reddit and need no Devvit login. The code is in `tools/local` and is not part of the production build. The server takes the app's id and the port as arguments (`server.ts patchwork 5174`); `APP` and `PORT` in the environment work too.

- Resize the browser to the post's size (about 320 to 760 px wide, 512 px tall, down to 320 x 320) to check that nothing scrolls.
- On start it posts four puzzles (the current puzzle and the three days before, so the current one is #4), fills their leaderboards with fake players, and gives the default player "you" a 3-day streak.
- Query parameters, remembered in cookies so the page's API calls follow them:
  - `?user=alice` plays as alice, `?user=anon` is logged out, and the default is `you`.
  - `?date=YYYY-MM-DD` opens one of the seeded puzzles (the server prints them); the default is today.
  - `?reset=1` resets the player's attempt on that puzzle with `resetAttempt` from `core/admin.ts`, so it can be replayed: the leaderboard entry goes and `played` and the streak roll back (the best time and best streak stay).
  - `?flaky=1` makes every third guess fail with a 503 `retry`; `?flaky=0` turns it off.
  - `?slow=1` adds about 800 ms to API calls; `?slow=0` turns it off.
- Tapping a quilt to open its puzzle does nothing locally, since there is no Reddit to navigate; use `?date=` instead.
- Reddit actions are fakes that print to the terminal instead of acting: the share and challenge comments (who, where and the text), the app's replies to challenges, the games-played flair, and Join. The challenged-user lookup accepts any valid name except one starting with `nobody`. The oldest seeded puzzle has no pinned comment, so sharing is unavailable on it.
- The default player `you` is an admin, so the gear button in the corner offers the admin tools (reset, solve, remove a player's data). Removing a player there accepts any name except one starting with `nobody`.
- Today's puzzle is seeded with an incoming challenge: u/quickfox, who finished first, has challenged the default player `you`, so the Ready screen has one to show. Challenge u/pattern_pete (who has finished) to see the app's reply at once, or a new name and then `?user=thatname` and finish to see the reply later.

## Adding or changing an app

- A new app needs an `AppInfo` in `common/shared/apps.ts` (and in `APPS`), a folder under `apps/` with the files listed above, and `build`, `dev`, `deploy` and `launch` scripts in the root `package.json`.
- A new menu item or trigger endpoint needs its mapping in every app's `devvit.json`; `internalRoutes.test.ts` checks each one.
- Tailwind class names are found through the `@source` lines in `common/client/index.css`, which cover `common/client` and `apps`.

## Known gaps

- The sweep for deleted Reddit accounts (`accountSweep.ts`) has not run on Reddit. Its lookup was tried there by hand: accounts that no longer exist came back as gone, by id and by name, without an error. Whether each of those was deleted or suspended was not checked.
- The Patchwork app has not been created on Reddit or playtested there.

## Code style

- Relative imports end in `.ts` (for example `./game.ts`).
- Prefer type aliases over interfaces, and named exports over default exports.
- Never cast types: no `as` (except `as const`), no `!`. ESLint enforces this, along with type aliases and named exports.
- Comments describe what the code does and intends, not its history.
- The client imports `@devvit/web/client` only in `common/client/devvit.ts` (today `promptLogin`, Reddit's login prompt, and `openPost`). Add other effects there: `showToast` or `showForm` instead of `window.alert`, and `navigateTo` instead of `window.location`.
- Anything worth knowing when a player reports a bug gets a log line through `core/log.ts`: the routes log each start, guess, finish, share, challenge, join and every refused request (`api_fail`) or exception (`api_error`), with the player's id and name and the puzzle's number. The client reports crashes to `/api/client-error` (`reportClientError` in `common/client/api.ts`), which logs `client_error`.
- Do not use `@devvit/public-api` or Blocks code; this project is Devvit Web only.

Docs: https://developers.reddit.com/docs/llms.txt
