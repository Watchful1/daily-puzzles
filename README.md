# Daily puzzles

Two daily pattern-matching puzzles that run inside Reddit, built from one codebase as two [Devvit Web](https://developers.reddit.com/docs) apps.

- **Tern** (r/DailyTern): twelve cards with symbols, shown in a grid or on a wheel. Three cards that are all the same or all different in every property make a tern.
- **Patchwork** (r/DailyPatchwork): twelve quilt patches on a table. Three patches that are all the same or all different in shape, colour and fabric make a row, and each row you find is sewn into a quilt.

Every day everyone gets the same board with six matches hidden in it, and the fastest times go on that day's leaderboard. Both games have streaks, an animated tutorial, sharing a result as a comment and challenging a friend.

## How the code is divided

The rules, the server and almost all of the client are shared. An app differs only in its name and words, its daily boards, and how the game is drawn.

| Folder                        | What is in it                                                                                                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `common/shared`               | The game rules and the HTTP contract, used by both the client and the server. `apps.ts` holds what differs between the two apps.                                                                                        |
| `common/server`               | The server (Hono). `core/` is the game logic, written against a small storage type so it runs on Redis in production and in memory in tests. `routes/` and `reddit.ts` are the only parts that touch Devvit and Reddit. |
| `common/client`               | The React client: pure logic in `logic/`, hooks that talk to the server in `hooks/`, and the screens in `components/`. `kit.ts` is where an app plugs in its own drawing.                                               |
| `apps/tern`, `apps/patchwork` | One Devvit app each: its `devvit.json`, its entry points, and the components that draw its game.                                                                                                                        |
| `tools/local`                 | A local development server that runs the real game logic without Reddit.                                                                                                                                                |
| `docs`                        | `design.md` has the rules and decisions, `todo.md` what is left, and `sketches/` the look explorations.                                                                                                                 |

[AGENTS.md](AGENTS.md) describes the layout in more detail.

## Running it

Node 24. From the repository root:

```
npm install
npm run dev:local             # Tern at http://localhost:5173
npm run dev:local:patchwork   # Patchwork at http://localhost:5174
```

The local server needs no Reddit account: it seeds four puzzles with fake players, and the Reddit actions (comments, flair, joining) print to the terminal instead of acting.

```
npm run test:types   # type-check
npm run test:unit    # unit tests
npm run lint
npm run build        # build both apps
```

## Licence

MIT; see [LICENSE](LICENSE). The parts that came from Reddit's Devvit React template are BSD-3-Clause; see [LICENSE-template](LICENSE-template).
