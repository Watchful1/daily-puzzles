import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import type { AppInfo } from '../shared/apps.ts';
import { createApiRoutes } from './routes/api.ts';
import { createDeps } from './routes/deps.ts';
import { createInternalRoutes } from './routes/internal.ts';
import { createTelemetryRoutes } from './routes/telemetry.ts';

/** Starts the Devvit server for one app: the /api, /api/telemetry and /internal routes. */
export const startServer = (app: AppInfo): void => {
  const deps = createDeps(app);
  const routes = new Hono();
  routes.route('/api/telemetry', createTelemetryRoutes());
  routes.route('/api', createApiRoutes(deps));
  routes.route('/internal', createInternalRoutes(deps));
  serve({
    fetch: routes.fetch,
    createServer,
    port: getServerPort(),
  });
};
