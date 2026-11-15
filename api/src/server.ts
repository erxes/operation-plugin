import { bearerOf, verifyCoreCall, verifyCoreEvent, verifyPluginSession } from '@erxes/plugin-sdk';
import { onError, ORPCError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/node';
import cors from 'cors';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { z, ZodError } from 'zod';
import { config, PLUGIN } from '#/config.ts';
import { registerOrg } from '#/db/orgs.ts';
import { logger } from '#/logger.ts';
import { isAction, runAction } from '#/modules/automations/actions.ts';
import { applyContactEvent } from '#/modules/contacts/contacts.ts';
import { router } from '#/router.ts';
import type { CoreCaller, InstallCheck } from '#/standalone/installed.ts';

/** The procedures; standalone Operation serves the same ones with its own sign-in. */
export const rpc = new RPCHandler(router, {
  interceptors: [
    onError((error) => {
      if (!(error instanceof ORPCError) || error.status >= 500) logger.error(error);
    }),
  ],
});

/** The member behind a request from the plugin UI, or null without a valid session token. */
const memberOf = async (authorization: string | undefined) => {
  const token = bearerOf(authorization);

  if (!token) return null;

  return verifyPluginSession(token, { coreUrl: config.coreUrl, plugin: PLUGIN }).catch(() => null);
};

/** What the server asks core, passed in so tests can answer for it. */
export interface AppDeps {
  /** Core, called as this plugin: team members, customers and companies. */
  core: CoreCaller;
  /** Whether Operation is installed in an organisation (core, cached a few minutes). */
  installed: InstallCheck;
}

export const createApp = (deps: AppDeps) => {
  const app = express();

  app.disable('x-powered-by');
  app.use(pinoHttp({ logger }));
  // The plugin UI runs inside web and calls this API from web's origin.
  app.use(cors({ origin: config.coreUiOrigin, maxAge: 600 }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // erxes-ui's pluginFetch adds a 5-minute session token core issued for this member and plugin.
  app.use('/api/rpc', async (req, res, next) => {
    const member = await memberOf(req.headers.authorization);

    if (!member) {
      res.status(401).json({ message: 'Open this plugin inside erxes to sign in' });

      return;
    }

    // Standalone Operation finds the organisation by the subdomain kept here.
    await registerOrg(member.orgId, await deps.installed(member.orgId).catch(() => null));

    const { matched } = await rpc.handle(req, res, {
      prefix: '/api/rpc',
      context: { member, core: deps.core },
    });

    if (!matched) next();
  });

  // Core runs automation actions as the plugin, with its own token.
  app.post('/api/automations/actions/:type', express.json({ limit: '1mb' }), automationAction);
  // Core delivers the events the manifest subscribes to; the token signs the raw body.
  app.post('/api/events', express.text({ type: '*/*', limit: '1mb' }), coreEvent);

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
