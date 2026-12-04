// Local development server: the real game logic over an in-memory store, with the client served
// by Vite. Nothing here talks to Reddit. Run it with `npm run dev:local`.
import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { getRequestListener } from '@hono/node-server';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { createServer as createViteServer } from 'vite';
import type { ErrorResponse } from '../../common/shared/api.ts';
import { APPS, findApp } from '../../common/shared/apps.ts';
import { createApi } from '../../common/server/core/apiRoutes.ts';
import type { RequestScope } from '../../common/server/core/apiRoutes.ts';
import { resetAttempt } from '../../common/server/core/admin.ts';
import { createMemoryStore } from '../../common/server/core/memoryStore.ts';
import type {
  AppActions,
  UserActions,
} from '../../common/server/core/redditActions.ts';
import type { Deps, Player } from '../../common/server/core/types.ts';
import { playedFlairText } from '../../common/shared/format.ts';
import { localAvatarUrl } from './avatars.ts';
import { ANONYMOUS_USER, DEFAULT_USER, readSession } from './session.ts';
import type { Session } from './session.ts';
import { playerNamed, seedLocalData } from './seed.ts';
import type { Clock, LocalPuzzle } from './seed.ts';

const PORT = Number(process.argv[3] ?? process.env['PORT'] ?? 5173);
const SLOW_DELAY_MS = 800;
const FLAKY_EVERY = 3;

const ROOT = path.resolve(import.meta.dirname, '..', '..');
/** Which app's client to serve: a folder name under `apps`. */
const APP = process.argv[2] ?? process.env['APP'] ?? 'tern';
const appInfo = findApp(APP);
if (appInfo === undefined) {
  throw new Error(
    `Unknown app "${APP}" in APP. Choose one of: ${APPS.map((known) => known.id).join(', ')}`
  );
}

const clock: Clock = { override: null };
const store = createMemoryStore();
const now = (): number => clock.override ?? Date.now();
/** Reddit actions only print what they would do. Quiet while the seed data is made. */
const log = { enabled: false };
const say = (line: string): void => {
  if (log.enabled) console.log(line);
};

/** Names starting with "nobody" do not exist; every other valid name does. */
const appActions: AppActions = {
  setPlayedFlair: (username, played) => {
    say(
      `[flair] u/${username}: ${played > 0 ? playedFlairText(appInfo, played) : '(cleared)'}`
    );
    return Promise.resolve();
  },
  replyAsApp: ({ parentCommentId, text }) => {
    say(`[comment as the app, reply to ${parentCommentId}] ${text}`);
    return Promise.resolve();
  },
  getAvatarUrl: (username) => Promise.resolve(localAvatarUrl(username)),
  userExists: (username) =>
    Promise.resolve(!username.toLowerCase().startsWith('nobody')),
  getUserId: (username) =>
    Promise.resolve(
      username.toLowerCase().startsWith('nobody')
        ? null
        : `t2_${username.toLowerCase()}`
    ),
  accountExists: () => Promise.resolve(true),
};

const userActionsFor = (player: Player | null, postId: string): UserActions => {
  const who = player?.name ?? 'nobody';
  return {
    postComment: ({ text, parentCommentId }) => {
      say(`[comment as u/${who}, reply to ${parentCommentId}] ${text}`);
      return Promise.resolve();
    },
    postTopLevelComment: ({ text }) => {
      const id = `t1_local_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      say(`[comment as u/${who}, top level on ${postId}, id ${id}] ${text}`);
      return Promise.resolve(id);
    },
    subscribe: () => {
      say(`[join] u/${who} subscribed to the subreddit`);
      return Promise.resolve();
    },
  };
};

// The default player gets the in-app admin tools.
const deps: Deps = {
  app: appInfo,
  store,
  now,
  reddit: appActions,
  admins: [DEFAULT_USER],
};

const { puzzles, today } = await seedLocalData(deps, clock, DEFAULT_USER);
log.enabled = true;

const puzzleFor = (session: Session): LocalPuzzle => {
  const selected =
    session.date === null ? undefined : puzzles.get(session.date);
  const fallback = puzzles.get(today);
  if (selected) return selected;
  if (fallback) return fallback;
  throw new Error('No puzzle was seeded');
};

const requestSession = (c: Context): Session =>
  readSession(new URL(c.req.url), c.req.header('cookie')).session;

const resolveScope = (c: Context): RequestScope => {
  const session = requestSession(c);
  const puzzle = puzzleFor(session);
  const player =
    session.user === ANONYMOUS_USER ? null : playerNamed(session.user);
  return {
    deps,
    getPlayer: () => Promise.resolve(player),
    postId: puzzle.postId,
    postData: { date: puzzle.date, number: puzzle.number },
    userActions: userActionsFor(player, puzzle.postId),
  };
};

const app = new Hono();
app.route('/api', createApi(resolveScope));
const handleApi = getRequestListener(app.fetch);

/** Resets the session's player on the selected puzzle with the same function the menu item uses. */
const resetSessionAttempt = async (session: Session): Promise<void> => {
  if (session.user === ANONYMOUS_USER) return;
  const player = playerNamed(session.user);
  const puzzle = puzzleFor(session);
  const result = await resetAttempt(deps, puzzle, player.id);
  console.log(
    `Reset ${player.name} on puzzle #${puzzle.number}: ${result.status}`
  );
};

let guessCount = 0;

const sendRetry = (res: ServerResponse): void => {
  const body: ErrorResponse = {
    status: 'error',
    code: 'retry',
    message: 'Injected failure (?flaky=1). Nothing was changed.',
  };
  res.statusCode = 503;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};

const httpServer = createHttpServer();

const vite = await createViteServer({
  root: path.join(ROOT, 'apps', APP, 'src', 'client'),
  configFile: false,
  appType: 'mpa',
  plugins: [react(), tailwind()],
  resolve: {
    alias: {
      '@devvit/analytics/client/reddit': path.join(
        ROOT,
        'tools',
        'local',
        'telemetryStub.ts'
      ),
    },
  },
  server: {
    middlewareMode: true,
    hmr: { server: httpServer },
    fs: { allow: [ROOT] },
  },
});

const handle = async (
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const { session, cookies } = readSession(url, req.headers.cookie);
  if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
  if (session.reset) await resetSessionAttempt(session);

  if (url.pathname.startsWith('/api/')) {
    if (session.slow) await sleep(SLOW_DELAY_MS);
    if (
      session.flaky &&
      req.method === 'POST' &&
      url.pathname === '/api/guess'
    ) {
      guessCount += 1;
      if (guessCount % FLAKY_EVERY === 0) {
        sendRetry(res);
        return;
      }
    }
    await handleApi(req, res);
    return;
  }
  vite.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end('Not found');
  });
};

httpServer.on('request', (req, res) => {
  handle(req, res).catch((error: unknown) => {
    console.error(`Request failed: ${error}`);
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  });
});

httpServer.listen(PORT, () => {
  const base = `http://localhost:${PORT}`;
  const yesterday = [...puzzles.keys()].sort().at(-2);
  console.log(`${appInfo.name} local server (in-memory data, no Reddit)`);
  console.log(`  Game:          ${base}/`);
  console.log(`  Query parameters (remembered in cookies):`);
  console.log(
    `    ?user=alice   play as alice; ?user=anon is logged out; default is "${DEFAULT_USER}"`
  );
  console.log(
    `    ?date=${yesterday ?? 'YYYY-MM-DD'}   open another seeded puzzle (${[...puzzles.keys()].sort().join(', ')})`
  );
  console.log(
    `    ?reset=1      clear the player's attempt on that puzzle (stats roll back)`
  );
  console.log(
    `    ?flaky=1      every ${FLAKY_EVERY}rd guess fails with a 503 retry; ?flaky=0 turns it off`
  );
  console.log(
    `    ?slow=1       adds ${SLOW_DELAY_MS} ms to API calls; ?slow=0 turns it off`
  );
});

const shutdown = (): void => {
  void vite.close().finally(() => {
    httpServer.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
