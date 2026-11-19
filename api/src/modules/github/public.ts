import { verifyPublicCall } from '@erxes/plugin-sdk';
import type express from 'express';
import { config, PLUGIN } from '#/config.ts';
import { logger } from '#/logger.ts';
import { type Answer, appCreated, appInstalled } from './setup.ts';
import { receiveWebhook } from './webhook.ts';

const queryOf = (req: express.Request) => new URL(req.originalUrl, 'http://plugin').searchParams;

/** What GitHub calls at the organisation's address, by method and path under `/github`. */
const ROUTES: Record<
  string,
  (orgId: string, req: express.Request, body: string) => Promise<Answer>
> = {
  'POST webhook': (orgId, req, body) => receiveWebhook(orgId, req.headers, body),
  'GET created': (orgId, req) => appCreated(orgId, queryOf(req)),
  'GET installed': (orgId, req) => appInstalled(orgId, queryOf(req)),
};

const send = (res: express.Response, answer: Answer) => {
  if (answer.location) {
    res.redirect(answer.status, answer.location);

    return;
  }

  res
    .status(answer.status)
    .type('text/plain')
    .send(answer.text ?? '');
};

/**
 * `/api/public/*path`: GitHub, forwarded by core at the organisation's own address. Core's token
 * names the organisation and signs the body; the caller is still anyone, so each route checks
 * what GitHub sends (the webhook's signature, the app's own installations).
 */
export const publicCall = async (
  req: express.Request<{ path: string[] }>,
  res: express.Response,
) => {
  const body = typeof req.body === 'string' ? req.body : '';

  const call = await verifyPublicCall(req.headers.authorization, body, {
    coreUrl: config.coreUrl,
    plugin: PLUGIN,
  }).catch(() => null);

  if (!call) {
    res.status(401).type('text/plain').send('Only core forwards these');

    return;
  }

  const [area, name] = req.params.path;
  const route = area === 'github' ? ROUTES[`${req.method} ${name}`] : undefined;

  if (!route) {
    res.status(404).type('text/plain').send('No such route');

    return;
  }

  try {
    send(res, await route(call.orgId, req, body));
  } catch (error) {
    logger.error({ err: error, orgId: call.orgId, path: req.path }, 'GitHub call failed');
    res.status(500).type('text/plain').send('Operation could not finish this. Try again.');
  }
};
