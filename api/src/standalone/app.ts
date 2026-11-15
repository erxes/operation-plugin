import { join } from 'node:path';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { StandaloneSettings } from '#/config.ts';
import { logger } from '#/logger.ts';
import { createSealer } from '#/seal.ts';
import { authRoutes } from './auth.ts';
import { refuse, withSite } from './http.ts';
import type { CoreCaller, InstallCheck } from './installed.ts';
import { createErxesOAuth } from './oauth.ts';
import { createPlans } from './plans.ts';
import { procedureRoutes } from './procedures.ts';
import { createSessions } from './sessions.ts';
import { createSites } from './sites.ts';

interface StandaloneOptions {
  settings: StandaloneSettings;
  /** Core's address from this server (CORE_URL): tokens, keys and plans. */
  coreUrl: string;
  /** Core, called as Operation: plans, team members, customers and companies. */
  core: CoreCaller;
  /** Whether Operation is installed in an organisation, with core's facts (cached). */
  installed: InstallCheck;
}

/** The built app, and its shell for every other page (the app's own routes). */
const serveApp = (app: Express, appDir: string) => {
  app.use(express.static(appDir, { index: false, maxAge: '1h' }));
  app.get('/{*path}', (_req, res) => {
    res.set('cache-control', 'no-store').sendFile(join(appDir, 'index.html'));
  });
};

const securityHeaders = (app: Express) => {
  app.use((_req, res, next) => {
    res.set({
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
    });
    next();
  });
};

const failed: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  logger.error({ err: error, path: req.path }, 'standalone request failed');
  refuse(res, 500, 'INTERNAL', 'Something went wrong');
};

/**
 * Standalone Operation, one address per organisation (`{subdomain}` in
 * OPERATION_STANDALONE_URL) or one fixed address. Team members sign in with
 * erxes and get the same procedures as inside erxes (`/api/rpc`). Only
 * Operation's cookie vouches for a person here, never a bearer token; the
 * API web calls (server.ts) takes only bearer tokens.
 */
export const createStandaloneApp = (options: StandaloneOptions) => {
  const { settings } = options;
  const oauth = createErxesOAuth({ coreUrl: options.coreUrl, browserCoreUrl: settings.coreUrl });
  const sealer = createSealer(settings.sessionSecret);
  const sessions = createSessions({ oauth, sealer });
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', settings.trustProxyHops);
  // The path alone: the callback's query carries the sign-in code, headers the cookies.
  app.use(
    pinoHttp({
      logger,
      serializers: {
        req: (req: { method: string; url: string }) => ({
          method: req.method,
          url: req.url.split('?')[0],
        }),
      },
    }),
  );
  securityHeaders(app);

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use(withSite(createSites(settings), options.installed));
  app.use('/auth', authRoutes({ oauth, sealer, sessions }));
  app.use(
    '/api',
    procedureRoutes({
      sessions,
      planOf: createPlans(options.core),
      core: options.core,
      erxesUrl: settings.coreUrl,
    }),
  );

  app.use(['/api', '/auth'], (_req, res) => {
    refuse(res, 404, 'NOT_FOUND', 'Not found');
  });

  if (settings.appDir) serveApp(app, settings.appDir);

  app.use(failed);

  return app;
};
