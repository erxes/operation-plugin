import {
  bearerOf,
  verifyCoreCall,
  verifyCoreEvent,
  verifyCoreJob,
  verifyPluginSession,
} from '@erxes/plugin-sdk';
import { pluginOpenApi } from '@erxes/plugin-sdk/openapi';
import { OpenAPIHandler } from '@orpc/openapi/node';
import { onError, ORPCError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/node';
import cors from 'cors';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { z, ZodError } from 'zod';
import { config, PLUGIN } from '#/config.ts';
import { manifest } from '#/core.ts';
import { runJob } from '#/jobs.ts';
import { logger } from '#/logger.ts';
import { isAction, runAction } from '#/modules/automations/actions.ts';
import { applyContactEvent } from '#/modules/contacts/contacts.ts';
import { publicCall } from '#/modules/github/public.ts';
import { router } from '#/router.ts';

const logFailure = (error: unknown) => {
  if (!(error instanceof ORPCError) || error.status >= 500) logger.error(error);
};

// The same procedures twice: RPC for the plugin UI, REST (documented below) for scripts.
const rpc = new RPCHandler(router, { interceptors: [onError(logFailure)] });
const rest = new OpenAPIHandler(router, { interceptors: [onError(logFailure)] });

/** Settings › Developer › API reference in core shows it (the manifest's `api.docs`). */
const memberDoc = pluginOpenApi(router, {
  plugin: PLUGIN,
  audience: 'member',
  title: manifest.title,
  version: manifest.version,
  description: manifest.description,
  server: `${config.publicUrl}/api`,
  prefix: '/v1',
});

const anyOrigin = cors({ origin: true, credentials: false, maxAge: 600 });

/** The member behind a request from the plugin UI, or null without a valid session token. */
const memberOf = async (authorization: string | undefined) => {
  const token = bearerOf(authorization);

  if (!token) return null;

  return verifyPluginSession(token, { coreUrl: config.coreUrl, plugin: PLUGIN }).catch(() => null);
};

/** Runs `handler`'s procedures at `prefix` for the member a session token signs in. */
const signedIn =
  (prefix: `/${string}`, handler: typeof rpc | typeof rest): express.RequestHandler =>
  async (req, res, next) => {
    const member = await memberOf(req.headers.authorization);

    if (!member) {
      res.status(401).json({ message: 'Send a session token for this plugin from core' });

      return;
    }

    const { matched } = await handler.handle(req, res, { prefix, context: { member } });

    if (!matched) next();
  };

/** The API; requests log to `log` (tests pass their own). */
export const createApp = (log = logger) => {
  const app = express();

  app.disable('x-powered-by');
  app.use(pinoHttp({ logger: log }));
  // Core's API reference fetches the document from web at the organisation's own address.
  // It holds no secrets, so any origin may read it.
  app.get('/api/openapi/member.json', anyOrigin, async (_req, res) => {
    res.json(await memberDoc);
  });
  // The plugin UI calls this API from web, at whatever address the organisation
  // uses (acme.os.erxes.io, its own domain). Any origin may: access is the
  // Bearer session token core issues, never a cookie, so CORS guards nothing here.
  // Routes for websites (an API key, customer tokens) set their own CORS.
  app.use(['/api/rpc', '/api/v1', '/ui'], anyOrigin);

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // A 5-minute session token core issued for this member and plugin: erxes-ui's pluginFetch
  // adds it, and a script gets one from core with an API key.
  app.use('/api/rpc', signedIn('/api/rpc', rpc));
  app.use('/api/v1', signedIn('/api/v1', rest));

  // Core runs automation actions as the plugin, with its own token.
  app.post('/api/automations/actions/:type', express.json({ limit: '1mb' }), automationAction);
  // Core delivers the events the manifest subscribes to; the token signs the raw body.
  app.post('/api/events', express.text({ type: '*/*', limit: '1mb' }), coreEvent);
  // Core's jobs (`api/src/jobs.ts`); the token signs the raw body, so it stays text.
  app.post('/api/jobs/:name', express.text({ type: '*/*' }), coreJob);
  // Callers outside erxes (GitHub), forwarded by core; the token signs the raw body.
  app.all('/api/public/*path', express.text({ type: '*/*', limit: '1mb' }), publicCall);

  if (config.uiDir) app.use('/ui', express.static(config.uiDir));

  return app;
};

const automationAction = async (req: express.Request<{ type: string }>, res: express.Response) => {
  const type = req.params.type;
  const key = req.get('idempotency-key');

  const caller = await verifyCoreCall(bearerOf(req.headers.authorization) ?? '', {
    coreUrl: config.coreUrl,
    plugin: PLUGIN,
  }).catch(() => null);

  if (!caller) {
    res.status(401).json({ message: 'Only core runs automation actions' });

    return;
  }

  if (!isAction(type) || !key) {
    res
      .status(400)
      .json({ message: isAction(type) ? 'Idempotency-Key is missing' : `No action ${type}` });

    return;
  }

  try {
    res.json(await runAction(caller, type, key, req.body));
  } catch (error) {
    const message =
      error instanceof ZodError
        ? z.prettifyError(error)
        : error instanceof ORPCError
          ? error.message
          : null;

    if (!message) logger.error(error);
    res.status(message ? 400 : 500).json({ message: message ?? 'The action failed' });
  }
};

/** Anything but 2xx makes core retry, so a failure answers 500 and the event comes again. */
const coreEvent = async (req: express.Request, res: express.Response) => {
  const body = typeof req.body === 'string' ? req.body : '';

  const event = await verifyCoreEvent(req.headers.authorization, body, {
    coreUrl: config.coreUrl,
    plugin: PLUGIN,
  }).catch(() => null);

  if (!event) {
    res.status(401).json({ message: 'Only core delivers events' });

    return;
  }

  try {
    const changed = await applyContactEvent(event);

    logger.info({ eventId: event.id, type: event.type, changed }, 'core event applied');
    res.sendStatus(204);
  } catch (error) {
    logger.error({ err: error, eventId: event.id, type: event.type }, 'core event failed');
    res.sendStatus(500);
  }
};

const coreJob = async (req: express.Request, res: express.Response) => {
  const body = typeof req.body === 'string' ? req.body : '';

  const job = await verifyCoreJob(req.headers.authorization, body, {
    coreUrl: config.coreUrl,
    plugin: PLUGIN,
  }).catch(() => null);

  if (!job) {
    res.sendStatus(401);

    return;
  }

  // A failure answers 500 and core retries it.
  try {
    await runJob(job);
    res.sendStatus(204);
  } catch (error) {
    logger.error(
      { err: error, jobId: job.jobId, name: job.name, attempt: job.attempt },
      'job failed',
    );
    res.sendStatus(500);
  }
};
