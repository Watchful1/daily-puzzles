# Patchwork

A daily pattern-matching puzzle that runs inside Reddit, built as a [Devvit Web](https://developers.reddit.com/docs) app and posted in r/DailyPatchwork.

Every day everyone gets the same table of twelve quilt patches. Three patches make a row when they are all the same or all different in shape, in colour and in fabric. Six rows are hidden on the table, and each one you find is sewn into a quilt. Find all six as fast as you can: your time goes on that day's leaderboard.

The game also has streaks, an animated tutorial, sharing a result as a comment and challenging a friend. Logged-out visitors can play too, unranked.

## How the code is divided

| Folder           | What is in it                                                                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `common/shared`  | The game rules and the HTTP contract, used by both the client and the server.                                                                                                                                           |
| `common/server`  | The server (Hono). `core/` is the game logic, written against a small storage type so it runs on Redis in production and in memory in tests. `routes/` and `reddit.ts` are the only parts that touch Devvit and Reddit. |
| `common/client`  | The React client: pure logic in `logic/`, hooks that talk to the server in `hooks/`, and the screens in `components/`. `kit.ts` is where the app plugs in its own drawing.                                              |
| `apps/patchwork` | The Devvit app: its `devvit.json`, its entry points, and the components that draw the patches, the table and the quilt.                                                                                                 |
| `tools/local`    | A local development server that runs the real game logic without Reddit.                                                                                                                                                |
| `docs`           | `design.md` has the rules and decisions, `todo.md` what is left, and `sketches/` the look explorations.                                                                                                                 |

[AGENTS.md](AGENTS.md) describes the layout in more detail.

## Running it

Node 24. From the repository root:

```
npm install
npm run dev:local:patchwork   # http://localhost:5174
```

The local server needs no Reddit account: it seeds four puzzles with fake players, and the Reddit actions (comments, flair, joining) print to the terminal instead of acting.

```
npm run test:types   # type-check
npm run test:unit    # unit tests
npm run lint
npm run build
```

## Also in this repository

`apps/tern` is Tern, another version of the same game played with cards of symbols. It shares everything in `common/`, which is why the code there is written for more than one app.

## Licence

MIT; see [LICENSE](LICENSE). The parts that came from Reddit's Devvit React template are BSD-3-Clause; see [LICENSE-template](LICENSE-template).
